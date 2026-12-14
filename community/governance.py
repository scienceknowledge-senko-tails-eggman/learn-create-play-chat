"""Community governance, live voting (10 approve / 10 reject), and GitHub/Vercel sync."""
from contextlib import closing
from datetime import datetime, timezone
import json
import os
import re
import sqlite3
from threading import Lock
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from api_validation import ApiError, text
import people

VOTE_THRESHOLD = 10
SYNC_CACHE_SECONDS = 20
PRIVACY_OPTIONS = ("both", "user", "ai", "anonymous")
PROPOSAL_KINDS = ("feature", "bug", "other")
AI_PATTERNS = (
    ("Google Antigravity (Gemini)", ("google-antigravity", "antigravity", "gemini")),
    ("OpenAI Codex", ("openai codex", "codex", "chatgpt", "openai")),
    ("Claude", ("claude", "anthropic")),
    ("GitHub Copilot", ("copilot",)),
    ("Cursor AI", ("cursor",)),
)
PROPOSAL_MARKER_PREFIX = "<!-- lcpc-proposal:"
PROPOSAL_MARKER_SUFFIX = "-->"

SCHEMA = """
CREATE TABLE IF NOT EXISTS governance_proposals (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    github_number INTEGER,
    github_kind TEXT,
    github_url TEXT,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    kind TEXT NOT NULL,
    requester_name TEXT,
    ai_name TEXT,
    privacy TEXT NOT NULL DEFAULT 'both',
    owner_decision TEXT,
    owner_decided_at INTEGER,
    github_state TEXT NOT NULL DEFAULT 'open',
    deploy_state TEXT NOT NULL DEFAULT 'idle',
    head_sha TEXT,
    sync_note TEXT,
    created INTEGER NOT NULL,
    updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS governance_proposals_updated ON governance_proposals (updated DESC);
CREATE TABLE IF NOT EXISTS governance_votes (
    proposal_id TEXT NOT NULL,
    voter TEXT NOT NULL,
    vote TEXT NOT NULL,
    created INTEGER NOT NULL,
    PRIMARY KEY (proposal_id, voter),
    FOREIGN KEY (proposal_id) REFERENCES governance_proposals(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS governance_votes_lookup ON governance_votes (proposal_id, vote);
"""


def parse_proposal_marker(body):
    if not isinstance(body, str):
        return {}, body or ""
    start = body.find(PROPOSAL_MARKER_PREFIX)
    if start == -1:
        return {}, body
    end = body.find(PROPOSAL_MARKER_SUFFIX, start + len(PROPOSAL_MARKER_PREFIX))
    if end == -1:
        return {}, body
    raw_json = body[start + len(PROPOSAL_MARKER_PREFIX):end].strip()
    cleaned = (body[:start] + body[end + len(PROPOSAL_MARKER_SUFFIX):]).strip()
    try:
        meta = json.loads(raw_json)
        if isinstance(meta, dict):
            return meta, cleaned
    except ValueError:
        pass
    return {}, body


def format_proposal_marker(privacy, requester_name=None, ai_name=None, kind="other"):
    payload = {
        "privacy": privacy if privacy in PRIVACY_OPTIONS else "both",
        "kind": kind if kind in PROPOSAL_KINDS else "other",
    }
    if privacy in ("both", "user") and requester_name:
        payload["requester"] = requester_name[:60]
    if privacy in ("both", "ai") and ai_name:
        payload["ai"] = ai_name[:60]
    return f"{PROPOSAL_MARKER_PREFIX} {json.dumps(payload, ensure_ascii=True)} {PROPOSAL_MARKER_SUFFIX}"


def detect_ai_from_text(title, body, author_login="", labels=()):
    combined = "\n".join(filter(None, (title, body, author_login, " ".join(labels)))).casefold()
    for display, needles in AI_PATTERNS:
        if any(needle in combined for needle in needles):
            return display
    return ""


def format_attribution(requester_name, ai_name, privacy):
    mode = privacy if privacy in PRIVACY_OPTIONS else "both"
    user = (requester_name or "").strip()
    ai = (ai_name or "").strip()
    if mode == "anonymous":
        return {
            "privacy": "anonymous",
            "requester": None,
            "ai": None,
            "label": "Community member (identity private)",
        }
    if mode == "ai":
        return {
            "privacy": "ai",
            "requester": None,
            "ai": ai or "AI assistant",
            "label": f"AI: {ai or 'AI assistant'} (requester private)",
        }
    if mode == "user":
        shown_user = user or "Community member"
        return {
            "privacy": "user",
            "requester": shown_user,
            "ai": None,
            "label": f"Requested by {shown_user}",
        }
    shown_user = user or "Community member"
    if ai:
        return {
            "privacy": "both",
            "requester": shown_user,
            "ai": ai,
            "label": f"Requested by {shown_user} · AI: {ai}",
        }
    return {
        "privacy": "both",
        "requester": shown_user,
        "ai": None,
        "label": f"Requested by {shown_user} · Human contribution",
    }


def compute_proposal_state(proposal, approvals, rejections):
    approve_pct = min(100, round(approvals * 100 / VOTE_THRESHOLD))
    reject_pct = min(100, round(rejections * 100 / VOTE_THRESHOLD))
    owner_decision = proposal["owner_decision"]
    github_state = proposal["github_state"] or "open"
    deploy_state = proposal["deploy_state"] or "idle"

    overrode_owner = False
    if rejections >= VOTE_THRESHOLD:
        overrode_owner = owner_decision == "approved" or github_state == "merged"
        stage = (
            "Denied by community (overrode owner decision)"
            if overrode_owner
            else "Denied by community (10/10 rejections)"
        )
        return {
            "status": "denied",
            "statusLabel": "Denied",
            "progressPct": 100,
            "approvalPct": approve_pct,
            "rejectionPct": reject_pct,
            "stage": stage,
            "overrodeOwner": overrode_owner,
            "canVote": False,
        }

    if approvals >= VOTE_THRESHOLD:
        overrode_owner = owner_decision == "denied"
        if github_state == "merged":
            if deploy_state == "live":
                return {
                    "status": "approved",
                    "statusLabel": "Approved · Live",
                    "progressPct": 100,
                    "approvalPct": approve_pct,
                    "rejectionPct": reject_pct,
                    "stage": "Live on site for everyone (synced with GitHub & Vercel)",
                    "overrodeOwner": overrode_owner,
                    "canVote": False,
                }
            if deploy_state in ("queued", "in_progress"):
                return {
                    "status": "in_progress",
                    "statusLabel": "In Progress · Deploying",
                    "progressPct": 85,
                    "approvalPct": approve_pct,
                    "rejectionPct": reject_pct,
                    "stage": "Merged on GitHub · Deploying live update to site",
                    "overrodeOwner": overrode_owner,
                    "canVote": False,
                }
            return {
                "status": "approved",
                "statusLabel": "Approved · Syncing",
                "progressPct": 95,
                "approvalPct": approve_pct,
                "rejectionPct": reject_pct,
                "stage": "Merged on GitHub · Finalizing live site sync",
                "overrodeOwner": overrode_owner,
                "canVote": False,
            }
        stage = (
            "Approved by community (overrode owner) · Applying to GitHub & site"
            if overrode_owner
            else "Approved by community (10/10) · Applying to GitHub & site"
        )
        return {
            "status": "approved",
            "statusLabel": "Approved",
            "progressPct": 65,
            "approvalPct": approve_pct,
            "rejectionPct": reject_pct,
            "stage": stage,
            "overrodeOwner": overrode_owner,
            "canVote": False,
        }

    vote_progress = round((max(approvals, rejections) / VOTE_THRESHOLD) * 50)
    if github_state == "merged":
        if deploy_state == "live":
            return {
                "status": "approved",
                "statusLabel": "Live · Owner Applied",
                "progressPct": 100,
                "approvalPct": approve_pct,
                "rejectionPct": reject_pct,
                "stage": "Applied by owner · Community can still override with 10 rejections",
                "overrodeOwner": False,
                "canVote": True,
            }
        return {
            "status": "in_progress",
            "statusLabel": "In Progress · Deploying",
            "progressPct": 80,
            "approvalPct": approve_pct,
            "rejectionPct": reject_pct,
            "stage": "Deploying owner change · Community voting remains open",
            "overrodeOwner": False,
            "canVote": True,
        }

    if owner_decision == "denied" or github_state == "closed":
        return {
            "status": "denied",
            "statusLabel": "Owner Denied · Override Open",
            "progressPct": max(10, vote_progress),
            "approvalPct": approve_pct,
            "rejectionPct": reject_pct,
            "stage": "Owner declined · Reach 10 approvals to override and apply",
            "overrodeOwner": False,
            "canVote": True,
        }

    if owner_decision == "approved":
        return {
            "status": "in_progress",
            "statusLabel": "In Progress · Owner Approved",
            "progressPct": max(60, vote_progress),
            "approvalPct": approve_pct,
            "rejectionPct": reject_pct,
            "stage": "Owner approved · Community can confirm or override with 10 rejections",
            "overrodeOwner": False,
            "canVote": True,
        }

    return {
        "status": "in_progress",
        "statusLabel": "In Progress · Voting",
        "progressPct": vote_progress,
        "approvalPct": approve_pct,
        "rejectionPct": reject_pct,
        "stage": f"Open for community vote ({approvals}/{VOTE_THRESHOLD} approve · {rejections}/{VOTE_THRESHOLD} reject)",
        "overrodeOwner": False,
        "canVote": True,
    }


def _parse_iso_timestamp(raw):
    if not raw:
        return int(time.time())
    try:
        return int(datetime.fromisoformat(raw.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return int(time.time())


class Governance:
    def __init__(self, database, connection=None):
        self.database = database
        self.connection = connection
        self.repo = os.getenv(
            "ONE_STEP_GITHUB_REPOSITORY",
            "scienceknowledge-senko-tails-eggman/learn-create-play-chat",
        ).strip()
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", self.repo, re.ASCII):
            raise ValueError("ONE_STEP_GITHUB_REPOSITORY must be owner/repository.")
        self.token = (
            os.getenv("LCPC_GOVERNANCE_TOKEN", "").strip()
            or os.getenv("ONE_STEP_GITHUB_ISSUES_TOKEN", "").strip()
        )
        self.github = "https://github.com/" + self.repo
        self.api_base = "https://api.github.com/repos/" + self.repo
        self.owner_handles = {
            handle.strip().casefold()
            for handle in os.getenv(
                "LCPC_OWNER_HANDLES",
                "scienceknowledge-senko-tails-eggman,sayedon,owner",
            ).split(",")
            if handle.strip()
        }
        self.owner_github_ids = {
            subject.strip()
            for subject in os.getenv("LCPC_OWNER_GITHUB_IDS", "").split(",")
            if subject.strip()
        }
        self.sync_lock = Lock()
        self.last_sync = 0.0

    def connect(self):
        if self.connection is not None:
            return self.connection()
        db = sqlite3.connect(self.database, timeout=8)
        db.row_factory = sqlite3.Row
        return db

    def call_github(self, path, *, method="GET", params=None, payload=None):
        url = self.api_base + path + ("?" + urlencode(params) if params else "")
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "LearnCreatePlayChat-Governance",
        }
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        data = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(payload).encode()
        req = Request(url, data=data, headers=headers, method=method)
        with urlopen(req, timeout=8) as response:
            raw = response.read()
            return json.loads(raw.decode("utf-8")) if raw else {}

    def is_owner(self, db, user):
        if not user:
            return False
        account = db.execute("SELECT handle FROM accounts WHERE user = ?", (user,)).fetchone()
        if account and account["handle"].casefold() in self.owner_handles:
            return True
        if self.owner_github_ids:
            linked = db.execute(
                "SELECT subject FROM connected_accounts WHERE user = ? AND provider = 'github'",
                (user,),
            ).fetchone()
            if linked and linked["subject"] in self.owner_github_ids:
                return True
        return False

    def _fetch_deploy_state(self, sha, github_state):
        if not sha:
            return "live" if github_state == "merged" else "idle"
        try:
            deployments = self.call_github("/deployments", params={"sha": sha, "per_page": 3})
            for deployment in deployments if isinstance(deployments, list) else ():
                statuses = self.call_github(f"/deployments/{int(deployment['id'])}/statuses", params={"per_page": 1})
                if isinstance(statuses, list) and statuses:
                    state = statuses[0].get("state", "")
                    if state == "success":
                        return "live"
                    if state in ("queued", "pending", "in_progress"):
                        return "in_progress"
                    if state in ("error", "failure"):
                        return "failed"
        except (HTTPError, URLError, TimeoutError, ValueError, KeyError):
            pass
        return "live" if github_state == "merged" else "idle"

    def _upsert_github_item(self, db, raw, *, is_pr):
        number = int(raw["number"])
        proposal_id = f"gh-pr-{number}" if is_pr else f"gh-issue-{number}"
        labels = [label.get("name", "") for label in raw.get("labels", []) if isinstance(label, dict)]
        label_set = {name.casefold() for name in labels}
        meta, cleaned_body = parse_proposal_marker(raw.get("body") or "")
        kind = meta.get("kind") if meta.get("kind") in PROPOSAL_KINDS else (
            "bug" if "bug" in label_set else "feature" if "enhancement" in label_set else "other"
        )
        privacy = meta.get("privacy") if meta.get("privacy") in PRIVACY_OPTIONS else "both"
        author_login = (raw.get("user") or {}).get("login") or ""
        requester = meta.get("requester") or author_login or "Community member"
        ai_name = meta.get("ai") or detect_ai_from_text(raw.get("title", ""), cleaned_body, author_login, labels)

        if is_pr:
            github_state = "merged" if raw.get("merged_at") else raw.get("state", "open")
            head_sha = raw.get("merge_commit_sha") or (raw.get("head") or {}).get("sha") or ""
        else:
            github_state = raw.get("state", "open")
            head_sha = ""

        deploy_state = self._fetch_deploy_state(head_sha, github_state) if is_pr and github_state == "merged" else "idle"
        created = _parse_iso_timestamp(raw.get("created_at"))
        updated = _parse_iso_timestamp(raw.get("updated_at"))
        summary = cleaned_body[:400]
        github_url = f"{self.github}/{'pull' if is_pr else 'issues'}/{number}"

        existing = db.execute("SELECT id, privacy, requester_name, ai_name, source FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if existing:
            db.execute("""
                UPDATE governance_proposals
                SET title = ?, summary = ?, kind = ?, github_state = ?, deploy_state = ?,
                    head_sha = ?, github_url = ?, updated = ?
                WHERE id = ?
            """, (
                raw.get("title", "")[:140], summary, kind, github_state, deploy_state,
                head_sha, github_url, updated, proposal_id,
            ))
            return

        db.execute("""
            INSERT INTO governance_proposals (
                id, source, github_number, github_kind, github_url, title, summary, kind,
                requester_name, ai_name, privacy, owner_decision, owner_decided_at,
                github_state, deploy_state, head_sha, sync_note, created, updated
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, ?, ?)
        """, (
            proposal_id,
            "github_pr" if is_pr else "github_issue",
            number,
            "pr" if is_pr else "issue",
            github_url,
            raw.get("title", "")[:140],
            summary,
            kind,
            requester[:60],
            ai_name[:60] if ai_name else None,
            privacy,
            github_state,
            deploy_state,
            head_sha,
            created,
            updated,
        ))

    def sync_from_github(self, db, *, force=False):
        now = time.monotonic()
        if not force and now - self.last_sync < SYNC_CACHE_SECONDS:
            return
        if not self.sync_lock.acquire(blocking=False):
            return
        try:
            if not force and time.monotonic() - self.last_sync < SYNC_CACHE_SECONDS:
                return
            pulls = self.call_github("/pulls", params={"state": "all", "sort": "updated", "direction": "desc", "per_page": 10})
            issues = self.call_github("/issues", params={"state": "open", "sort": "updated", "direction": "desc", "per_page": 15})
            with db:
                db.execute("BEGIN IMMEDIATE")
                for pr in pulls if isinstance(pulls, list) else ():
                    self._upsert_github_item(db, pr, is_pr=True)
                for issue in issues if isinstance(issues, list) else ():
                    if "pull_request" not in issue:
                        self._upsert_github_item(db, issue, is_pr=False)
            self.last_sync = time.monotonic()
        except (HTTPError, URLError, TimeoutError, ValueError, sqlite3.Error):
            pass
        finally:
            self.sync_lock.release()

    def register_feedback_proposal(self, db, *, issue_number, title, summary, kind, requester_name, ai_name, privacy, github_url):
        proposal_id = f"gh-issue-{int(issue_number)}"
        now = int(time.time())
        clean_privacy = privacy if privacy in PRIVACY_OPTIONS else "both"
        clean_kind = kind if kind in PROPOSAL_KINDS else "other"
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                INSERT INTO governance_proposals (
                    id, source, github_number, github_kind, github_url, title, summary, kind,
                    requester_name, ai_name, privacy, owner_decision, owner_decided_at,
                    github_state, deploy_state, head_sha, sync_note, created, updated
                ) VALUES (?, 'feedback', ?, 'issue', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'open', 'idle', '', NULL, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    summary = excluded.summary,
                    kind = excluded.kind,
                    requester_name = excluded.requester_name,
                    ai_name = excluded.ai_name,
                    privacy = excluded.privacy,
                    updated = excluded.updated
            """, (
                proposal_id,
                int(issue_number),
                github_url,
                title[:140],
                summary[:400],
                clean_kind,
                (requester_name or "")[:60] or None,
                (ai_name or "")[:60] or None,
                clean_privacy,
                now,
                now,
            ))
        return proposal_id

    def create_local_proposal(self, db, user, data):
        kind = data.get("kind", "feature")
        if kind not in PROPOSAL_KINDS:
            raise ApiError(400, "Choose a feature request, bug report, or other change.")
        privacy = data.get("privacy", "both")
        if privacy not in PRIVACY_OPTIONS:
            raise ApiError(400, "Choose a valid privacy display option.")
        title = text(data, "title", 140)
        summary = text(data, "summary", 600)
        ai_name = (data.get("aiName") or "").strip()[:60]
        profile = people.profile(db, user)
        requester = profile.get("handle") or profile.get("name") or "Community member"
        proposal_id = f"site-{int(time.time())}-{user[:8]}"
        now = int(time.time())
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                INSERT INTO governance_proposals (
                    id, source, github_number, github_kind, github_url, title, summary, kind,
                    requester_name, ai_name, privacy, owner_decision, owner_decided_at,
                    github_state, deploy_state, head_sha, sync_note, created, updated
                ) VALUES (?, 'feedback', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, 'open', 'idle', '', NULL, ?, ?)
            """, (proposal_id, title, summary, kind, requester, ai_name or None, privacy, now, now))
        return self._serialize_one(db, proposal_id, user)

    def _apply_pr_outcome(self, db, proposal, outcome, number):
        if outcome == "approved":
            try:
                if proposal["github_state"] == "closed":
                    self.call_github(f"/pulls/{int(number)}", method="PATCH", payload={"state": "open"})
                self.call_github(
                    f"/pulls/{int(number)}/merge",
                    method="PUT",
                    payload={
                        "merge_method": "squash",
                        "commit_title": f"{proposal['title']} (#{number}) [community approved]",
                    },
                )
                note = "Merged to GitHub automatically; deploying live to site."
                with db:
                    db.execute("BEGIN IMMEDIATE")
                    db.execute("""
                        UPDATE governance_proposals
                        SET github_state = 'merged', deploy_state = 'in_progress', sync_note = ?, updated = ?
                        WHERE id = ?
                    """, (note, int(time.time()), proposal["id"]))
                return note
            except (HTTPError, URLError, TimeoutError, ValueError):
                return "Approved by community (10/10); waiting for GitHub checks before auto-merge."

        if proposal["github_state"] == "merged":
            try:
                self.call_github(
                    "/actions/workflows/community-governance.yml/dispatches",
                    method="POST",
                    payload={"ref": "main", "inputs": {"action": "revert-pr", "pr_number": str(number)}},
                )
                return "Community overrode owner approval; revert workflow dispatched on GitHub."
            except (HTTPError, URLError, TimeoutError, ValueError):
                return "Community overrode owner approval (10/10 rejections); marked for revert."

        try:
            self.call_github(f"/pulls/{int(number)}", method="PATCH", payload={"state": "closed"})
            note = "Closed automatically on GitHub after 10 community rejections."
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""
                    UPDATE governance_proposals
                    SET github_state = 'closed', sync_note = ?, updated = ?
                    WHERE id = ?
                """, (note, int(time.time()), proposal["id"]))
            return note
        except (HTTPError, URLError, TimeoutError, ValueError):
            return "Denied by community (10/10 rejections)."

    def _apply_issue_outcome(self, db, proposal, outcome, number):
        if outcome != "denied":
            return "Approved by community (10/10) and labeled ready on GitHub."
        try:
            self.call_github(f"/issues/{int(number)}", method="PATCH", payload={"state": "closed"})
            note = "Closed on GitHub after 10 community rejections."
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""
                    UPDATE governance_proposals
                    SET github_state = 'closed', sync_note = ?, updated = ?
                    WHERE id = ?
                """, (note, int(time.time()), proposal["id"]))
            return note
        except (HTTPError, URLError, TimeoutError, ValueError):
            return "Denied by community (10/10 rejections)."

    def _sync_outcome_to_github(self, db, proposal, outcome, approvals, rejections, overrode_owner):
        number = proposal["github_number"]
        kind = proposal["github_kind"]
        if not number or not self.token:
            return None
        label = "community-approved" if outcome == "approved" else "community-denied"
        override_text = " (overrode owner decision)" if overrode_owner else ""
        comment_body = (
            f"### Community Vote Result: **{outcome.upper()}**{override_text}\n\n"
            f"- Approvals: **{approvals}/{VOTE_THRESHOLD}**\n"
            f"- Rejections: **{rejections}/{VOTE_THRESHOLD}**\n"
            f"- Synced automatically from Learn Create Play Chat.\n"
        )
        try:
            self.call_github(f"/issues/{int(number)}/comments", method="POST", payload={"body": comment_body})
            labels = [label] + (["community-override"] if overrode_owner else [])
            self.call_github(f"/issues/{int(number)}/labels", method="POST", payload={"labels": labels})
        except (HTTPError, URLError, TimeoutError, ValueError):
            pass

        note = None
        if kind == "pr":
            note = self._apply_pr_outcome(db, proposal, outcome, number)
        elif kind == "issue":
            note = self._apply_issue_outcome(db, proposal, outcome, number)
        if note:
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("UPDATE governance_proposals SET sync_note = ?, updated = ? WHERE id = ?", (note, int(time.time()), proposal["id"]))
        return note

    def _vote_counts(self, db, proposal_id):
        row = db.execute("""
            SELECT
                SUM(CASE WHEN vote = 'approve' THEN 1 ELSE 0 END) AS approvals,
                SUM(CASE WHEN vote = 'reject' THEN 1 ELSE 0 END) AS rejections
            FROM governance_votes
            WHERE proposal_id = ?
        """, (proposal_id,)).fetchone()
        return int(row["approvals"] or 0), int(row["rejections"] or 0)

    def _serialize_one(self, db, proposal_id, user):
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        approvals, rejections = self._vote_counts(db, proposal_id)
        my_vote_row = db.execute(
            "SELECT vote FROM governance_votes WHERE proposal_id = ? AND voter = ?",
            (proposal_id, user),
        ).fetchone() if user else None
        state = compute_proposal_state(proposal, approvals, rejections)
        attribution = format_attribution(proposal["requester_name"], proposal["ai_name"], proposal["privacy"])
        return {
            "id": proposal["id"],
            "source": proposal["source"],
            "githubNumber": proposal["github_number"],
            "githubKind": proposal["github_kind"],
            "githubUrl": proposal["github_url"],
            "title": proposal["title"],
            "summary": proposal["summary"],
            "kind": proposal["kind"],
            "attribution": attribution,
            "approvals": approvals,
            "rejections": rejections,
            "threshold": VOTE_THRESHOLD,
            "myVote": my_vote_row["vote"] if my_vote_row else None,
            "ownerDecision": proposal["owner_decision"],
            "githubState": proposal["github_state"],
            "deployState": proposal["deploy_state"],
            "syncNote": proposal["sync_note"],
            "created": proposal["created"],
            "updated": proposal["updated"],
            **state,
        }

    def list_proposals(self, db, user, *, sync=True):
        if sync:
            self.sync_from_github(db)
        rows = db.execute("""
            SELECT id FROM governance_proposals
            ORDER BY
                CASE WHEN github_state = 'open' THEN 0 ELSE 1 END,
                updated DESC
            LIMIT 25
        """).fetchall()
        proposals = [self._serialize_one(db, row["id"], user) for row in rows]
        return {
            "threshold": VOTE_THRESHOLD,
            "isOwner": self.is_owner(db, user),
            "github": self.github,
            "canAutoSyncGithub": bool(self.token),
            "proposals": proposals,
        }

    def cast_vote(self, db, user, data):
        proposal_id = text(data, "proposalId", 80)
        choice = data.get("vote")
        if choice not in ("approve", "reject", "clear"):
            raise ApiError(400, "Choose approve, reject, or clear.")
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        before_approvals, before_rejections = self._vote_counts(db, proposal_id)
        if before_approvals >= VOTE_THRESHOLD or before_rejections >= VOTE_THRESHOLD:
            raise ApiError(409, "Community voting has already reached the 10-vote threshold.")

        now = int(time.time())
        with db:
            db.execute("BEGIN IMMEDIATE")
            if choice == "clear":
                db.execute("DELETE FROM governance_votes WHERE proposal_id = ? AND voter = ?", (proposal_id, user))
            else:
                db.execute("""
                    INSERT INTO governance_votes (proposal_id, voter, vote, created)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(proposal_id, voter) DO UPDATE SET vote = excluded.vote, created = excluded.created
                """, (proposal_id, user, choice, now))
            db.execute("UPDATE governance_proposals SET updated = ? WHERE id = ?", (now, proposal_id))

        approvals, rejections = self._vote_counts(db, proposal_id)
        if approvals >= VOTE_THRESHOLD and before_approvals < VOTE_THRESHOLD:
            overrode = proposal["owner_decision"] == "denied"
            self._sync_outcome_to_github(db, proposal, "approved", approvals, rejections, overrode)
        elif rejections >= VOTE_THRESHOLD and before_rejections < VOTE_THRESHOLD:
            overrode = proposal["owner_decision"] == "approved" or proposal["github_state"] == "merged"
            self._sync_outcome_to_github(db, proposal, "denied", approvals, rejections, overrode)

        return {"proposal": self._serialize_one(db, proposal_id, user)}

    def owner_action(self, db, user, data):
        if not self.is_owner(db, user):
            raise ApiError(403, "Only the site owner can record an owner decision. Community voting is open to everyone.")
        proposal_id = text(data, "proposalId", 80)
        decision = data.get("decision")
        if decision not in ("approved", "denied", "clear"):
            raise ApiError(400, "Choose approved, denied, or clear.")
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        approvals, rejections = self._vote_counts(db, proposal_id)
        if approvals >= VOTE_THRESHOLD or rejections >= VOTE_THRESHOLD:
            raise ApiError(409, "The community has already reached 10 votes on this change and cannot be overridden.")

        now = int(time.time())
        value = None if decision == "clear" else decision
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                UPDATE governance_proposals
                SET owner_decision = ?, owner_decided_at = ?, updated = ?
                WHERE id = ?
            """, (value, now if value else None, now, proposal_id))

        return {"proposal": self._serialize_one(db, proposal_id, user)}
