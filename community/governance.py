"""Community governance, live voting (10 approve / 10 reject), confirmation countdown, history logs, and GitHub/Vercel sync."""
from contextlib import closing
from datetime import datetime, timezone
import json
import logging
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
DEFAULT_CONFIRMATION_SECONDS = 300
# How long Votes reuses its last GitHub sync. Refresh in Votes asks for a sync after
# REFRESH_SYNC_SECONDS instead, so new PRs and merges show up right away.
SYNC_CACHE_SECONDS = 60
REFRESH_SYNC_SECONDS = 15
# GitHub account ID of the repository owner (scienceknowledge-senko-tails-eggman).
DEFAULT_OWNER_GITHUB_IDS = "114259095"
PRIVACY_OPTIONS = ("both", "user", "ai", "anonymous")
PROPOSAL_KINDS = ("feature", "bug", "other")
AI_PATTERNS = (
    ("Google Antigravity", ("google-antigravity", "antigravity", "gemini")),
    ("OpenAI Codex (ChatGPT)", ("openai codex", "chatgpt codex", "codex", "chatgpt", "openai")),
    ("Claude (Claude Code)", ("claude code", "claude", "anthropic")),
    ("GitHub Copilot", ("github copilot", "copilot")),
    ("Cursor AI", ("cursor",)),
    ("Windsurf", ("windsurf", "codeium")),
    ("Cline / Roo Code", ("roo code", "roocode", "cline")),
    ("Aider", ("aider",)),
    ("Continue", ("continue.dev",)),
    ("Amazon Q", ("amazon q", "amazonq")),
    ("JetBrains Junie", ("junie",)),
    ("DeepSeek", ("deepseek",)),
    ("Qwen", ("qwen",)),
    ("Grok", ("grok", "xai")),
    ("Mistral", ("mistral",)),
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
    confirm_until INTEGER,
    pending_outcome TEXT,
    final_outcome TEXT,
    finalized_at INTEGER,
    pr_head_sha TEXT,
    approved_head_sha TEXT,
    created INTEGER NOT NULL,
    updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS governance_proposals_updated ON governance_proposals (updated DESC);
CREATE TABLE IF NOT EXISTS governance_votes (
    proposal_id TEXT NOT NULL,
    voter TEXT NOT NULL,
    vote TEXT NOT NULL,
    voter_label TEXT NOT NULL DEFAULT 'Community member',
    confirmed INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL,
    PRIMARY KEY (proposal_id, voter),
    FOREIGN KEY (proposal_id) REFERENCES governance_proposals(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS governance_votes_lookup ON governance_votes (proposal_id, vote);
CREATE TABLE IF NOT EXISTS governance_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proposal_id TEXT NOT NULL,
    event TEXT NOT NULL,
    actor_label TEXT NOT NULL,
    previous_vote TEXT,
    new_vote TEXT,
    approvals INTEGER NOT NULL,
    rejections INTEGER NOT NULL,
    detail TEXT,
    created INTEGER NOT NULL,
    FOREIGN KEY (proposal_id) REFERENCES governance_proposals(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS governance_logs_proposal ON governance_logs (proposal_id, id DESC);
CREATE INDEX IF NOT EXISTS governance_logs_recent ON governance_logs (id DESC);
"""


def migrate(db):
    # Production (community/vercel_db.py) only runs this when SCHEMA_VERSION goes up.
    # Bump SCHEMA_VERSION there whenever a column is added here.
    proposal_cols = {row["name"] for row in db.execute("PRAGMA table_info(governance_proposals)").fetchall()}
    for column, definition in (
        ("confirm_until", "INTEGER"),
        ("pending_outcome", "TEXT"),
        ("final_outcome", "TEXT"),
        ("finalized_at", "INTEGER"),
        # The PR's own head commit, and the head commit that was approved. The approval
        # check uses them to keep an approval when only main was brought into the PR.
        ("pr_head_sha", "TEXT"),
        ("approved_head_sha", "TEXT"),
    ):
        if proposal_cols and column not in proposal_cols:
            db.execute(f"ALTER TABLE governance_proposals ADD COLUMN {column} {definition}")

    vote_cols = {row["name"] for row in db.execute("PRAGMA table_info(governance_votes)").fetchall()}
    for column, definition in (
        ("voter_label", "TEXT NOT NULL DEFAULT 'Community member'"),
        ("confirmed", "INTEGER NOT NULL DEFAULT 0"),
    ):
        if vote_cols and column not in vote_cols:
            db.execute(f"ALTER TABLE governance_votes ADD COLUMN {column} {definition}")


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


def _state_payload(status, status_label, progress_pct, approve_pct, reject_pct, stage, *,
                   overrode_owner=False, can_vote=True, confirming=False, seconds_remaining=0):
    return {
        "status": status,
        "statusLabel": status_label,
        "progressPct": progress_pct,
        "approvalPct": approve_pct,
        "rejectionPct": reject_pct,
        "stage": stage,
        "overrodeOwner": overrode_owner,
        "canVote": can_vote,
        "confirming": confirming,
        "secondsRemaining": max(0, int(seconds_remaining)),
    }


def compute_proposal_state(proposal, approvals, rejections, *, now=None):
    current_time = int(time.time()) if now is None else int(now)
    approve_pct = min(100, round(approvals * 100 / VOTE_THRESHOLD))
    reject_pct = min(100, round(rejections * 100 / VOTE_THRESHOLD))
    owner_decision = proposal["owner_decision"]
    github_state = proposal["github_state"] or "open"
    deploy_state = proposal["deploy_state"] or "idle"
    pending_outcome = proposal["pending_outcome"]
    confirm_until = proposal["confirm_until"]
    final_outcome = proposal["final_outcome"]

    if final_outcome == "denied":
        overrode = owner_decision == "approved" or github_state == "merged"
        stage = (
            "Denied by community (overrode owner decision)"
            if overrode
            else "Denied by community (10/10 rejections confirmed)"
        )
        return _state_payload("denied", "Denied", 100, approve_pct, reject_pct, stage,
                              overrode_owner=overrode, can_vote=False)

    if final_outcome == "approved":
        overrode = owner_decision == "denied"
        if github_state == "merged":
            if deploy_state == "live":
                return _state_payload("approved", "Approved · Live", 100, approve_pct, reject_pct,
                                      "Live on site for everyone (synced with GitHub & Vercel)",
                                      overrode_owner=overrode, can_vote=False)
            if deploy_state in ("queued", "in_progress"):
                return _state_payload("in_progress", "In Progress · Deploying", 85, approve_pct, reject_pct,
                                      "Merged on GitHub · Deploying live update to site",
                                      overrode_owner=overrode, can_vote=False)
            return _state_payload("approved", "Approved · Syncing", 95, approve_pct, reject_pct,
                                  "Merged on GitHub · Finalizing live site sync",
                                  overrode_owner=overrode, can_vote=False)
        stage = (
            "Approved by community (overrode owner) · Applying to GitHub & site"
            if overrode
            else "Approved by community (10/10 confirmed) · Applying to GitHub & site"
        )
        return _state_payload("approved", "Approved", 70, approve_pct, reject_pct, stage,
                              overrode_owner=overrode, can_vote=False)

    if pending_outcome in ("approved", "denied") and confirm_until:
        remaining = max(0, int(confirm_until) - current_time)
        action_word = "apply" if pending_outcome == "approved" else "decline"
        label = "Confirming Approval" if pending_outcome == "approved" else "Confirming Rejection"
        stage = f"Threshold reached! Confirm or switch vote before timer ends to {action_word}."
        return _state_payload("in_progress", label, 55, approve_pct, reject_pct, stage,
                              can_vote=True, confirming=True, seconds_remaining=remaining)

    vote_progress = round((max(approvals, rejections) / VOTE_THRESHOLD) * 50)
    if github_state == "merged":
        if deploy_state == "live":
            return _state_payload("approved", "Live · Applied", 100, approve_pct, reject_pct,
                                  "Applied on GitHub & live on site · Community can still override with 10 rejections",
                                  can_vote=True)
        return _state_payload("in_progress", "In Progress · Deploying", 80, approve_pct, reject_pct,
                              "Deploying change · Community voting remains open",
                              can_vote=True)

    if owner_decision == "denied" or github_state == "closed":
        return _state_payload("denied", "Owner Denied · Override Open", max(10, vote_progress), approve_pct, reject_pct,
                              "Declined · Reach 10 approvals to override and apply",
                              can_vote=True)

    if owner_decision == "approved":
        return _state_payload("in_progress", "In Progress · Owner Approved", max(60, vote_progress), approve_pct, reject_pct,
                              "Owner approved · Community can confirm or override with 10 rejections",
                              can_vote=True)

    return _state_payload(
        "in_progress",
        "In Progress · Voting",
        vote_progress,
        approve_pct,
        reject_pct,
        f"Open for community vote ({approvals}/{VOTE_THRESHOLD} approve · {rejections}/{VOTE_THRESHOLD} reject)",
        can_vote=True,
    )


def _parse_iso_timestamp(raw):
    if not raw:
        return int(time.time())
    try:
        return int(datetime.fromisoformat(raw.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return int(time.time())


class Governance:
    def __init__(self, database, connection=None, confirmation_seconds=None):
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
        if confirmation_seconds is None:
            try:
                confirmation_seconds = max(0, int(os.getenv("LCPC_CONFIRMATION_SECONDS", str(DEFAULT_CONFIRMATION_SECONDS))))
            except ValueError:
                confirmation_seconds = DEFAULT_CONFIRMATION_SECONDS
        self.confirmation_seconds = confirmation_seconds
        self.github = "https://github.com/" + self.repo
        self.api_base = "https://api.github.com/repos/" + self.repo
        # The owner is found by linked GitHub account ID, which nobody else can claim.
        # Handles are only trusted when a deployment lists them on purpose.
        self.owner_handles = {
            handle.strip().casefold()
            for handle in os.getenv("LCPC_OWNER_HANDLES", "").split(",")
            if handle.strip()
        }
        self.owner_github_ids = {
            subject.strip()
            for subject in os.getenv("LCPC_OWNER_GITHUB_IDS", DEFAULT_OWNER_GITHUB_IDS).split(",")
            if subject.strip()
        }
        self.sync_lock = Lock()
        self.last_sync = float("-inf")  # never synced; time.monotonic() can be near 0 after a restart

    def connect(self):
        if self.connection is not None:
            return self.connection()
        db = sqlite3.connect(self.database, timeout=8)
        db.row_factory = sqlite3.Row
        return db

    def call_github(self, path, *, method="GET", params=None, payload=None, use_auth=True):
        url = self.api_base + path + ("?" + urlencode(params) if params else "")
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "LearnCreatePlayChat-Governance",
        }
        if use_auth and self.token:
            headers["Authorization"] = "Bearer " + self.token
        data = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(payload).encode()
        request = Request(url, data=data, headers=headers, method=method)
        try:
            with urlopen(request, timeout=8) as response:
                raw = response.read()
                return json.loads(raw.decode("utf-8")) if raw else {}
        except HTTPError as error:
            if method == "GET" and use_auth and self.token and error.code in (401, 403):
                return self.call_github(path, method=method, params=params, payload=payload, use_auth=False)
            raise

    def request_approval_check(self, proposal):
        """Ask GitHub to refresh a PR's "Community approval" check right away.

        GitHub's 15-minute schedule can lag by hours, so a vote or owner decision
        would otherwise leave the check stuck on pending. The check itself still runs
        from main and reads the live votes, so this only changes when it runs.
        Needs Actions: Read and write on the site's GitHub token. Failures are logged
        and the schedule remains the fallback.
        """
        number = proposal["github_number"]
        if proposal["github_kind"] != "pr" or not number or not self.token:
            return False
        try:
            self.call_github("/actions/workflows/community-approval.yml/dispatches", method="POST",
                             payload={"ref": "main", "inputs": {"pull": str(int(number))}})
            return True
        except HTTPError as error:
            logging.warning("Could not start the Community approval check for PR #%s (GitHub %s)", number, error.code)
        except (URLError, TimeoutError, ValueError):
            logging.warning("Could not reach GitHub to start the Community approval check for PR #%s", number)
        return False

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

    def _voter_label(self, db, user):
        profile = people.profile(db, user)
        handle = profile.get("handle")
        if handle:
            return "@" + handle
        return profile.get("name") or "Community member"

    def _record_log(self, db, proposal_id, event, actor_label, approvals, rejections, *,
                    previous_vote=None, new_vote=None, detail=None, now=None):
        timestamp = int(time.time()) if now is None else int(now)
        db.execute("""
            INSERT INTO governance_logs (
                proposal_id, event, actor_label, previous_vote, new_vote,
                approvals, rejections, detail, created
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (proposal_id, event, actor_label[:60], previous_vote, new_vote, approvals, rejections, detail, timestamp))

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

    def _upsert_github_item(self, db, raw, *, is_pr, check_deploy=True):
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
            pr_head_sha = (raw.get("head") or {}).get("sha") or ""
        else:
            github_state = raw.get("state", "open")
            head_sha = ""
            pr_head_sha = ""

        if is_pr and github_state == "merged":
            deploy_state = self._fetch_deploy_state(head_sha, github_state) if check_deploy else "live"
        else:
            deploy_state = "idle"
        created = _parse_iso_timestamp(raw.get("created_at"))
        updated = _parse_iso_timestamp(raw.get("updated_at"))
        summary = cleaned_body[:400]
        github_url = f"{self.github}/{'pull' if is_pr else 'issues'}/{number}"

        existing = db.execute("SELECT id FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if existing:
            db.execute("""
                UPDATE governance_proposals
                SET title = ?, summary = ?, kind = ?, github_state = ?, deploy_state = ?,
                    head_sha = ?, pr_head_sha = ?, github_url = ?, updated = ?
                WHERE id = ?
            """, (
                raw.get("title", "")[:140], summary, kind, github_state, deploy_state,
                head_sha, pr_head_sha, github_url, updated, proposal_id,
            ))
            return

        db.execute("""
            INSERT INTO governance_proposals (
                id, source, github_number, github_kind, github_url, title, summary, kind,
                requester_name, ai_name, privacy, owner_decision, owner_decided_at,
                github_state, deploy_state, head_sha, sync_note,
                confirm_until, pending_outcome, final_outcome, finalized_at, created, updated
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?)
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
        if pr_head_sha:
            db.execute("UPDATE governance_proposals SET pr_head_sha = ? WHERE id = ?", (pr_head_sha, proposal_id))
        attribution = format_attribution(requester[:60], ai_name[:60] if ai_name else None, privacy)
        event_detail = f"Synced from GitHub {'PR' if is_pr else 'Issue'} #{number} ({github_state})"
        self._record_log(db, proposal_id, "proposal_created", attribution["label"], 0, 0, detail=event_detail, now=created)

    def sync_from_github(self, db, *, force=False, max_age=SYNC_CACHE_SECONDS):
        now = time.monotonic()
        if not force and now - self.last_sync < max_age:
            return
        if not self.sync_lock.acquire(blocking=False):
            return
        try:
            if not force and time.monotonic() - self.last_sync < max_age:
                return
            pulls = self.call_github("/pulls", params={"state": "all", "sort": "updated", "direction": "desc", "per_page": 12})
            issues = self.call_github("/issues", params={"state": "open", "sort": "updated", "direction": "desc", "per_page": 15})
            with db:
                db.execute("BEGIN IMMEDIATE")
                for position, pr in enumerate(pulls if isinstance(pulls, list) else ()):
                    self._upsert_github_item(db, pr, is_pr=True, check_deploy=position < 3)
                for issue in issues if isinstance(issues, list) else ():
                    if "pull_request" not in issue:
                        self._upsert_github_item(db, issue, is_pr=False, check_deploy=False)
            self.last_sync = time.monotonic()
        except (HTTPError, URLError, TimeoutError, ValueError, sqlite3.Error) as error:
            # Votes still works from saved data, but new PRs will not show until a sync succeeds.
            logging.warning("Votes could not sync from GitHub: %s", error)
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
                    github_state, deploy_state, head_sha, sync_note,
                    confirm_until, pending_outcome, final_outcome, finalized_at, created, updated
                ) VALUES (?, 'feedback', ?, 'issue', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'open', 'idle', '', NULL, NULL, NULL, NULL, NULL, ?, ?)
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
            attribution = format_attribution(requester_name, ai_name, clean_privacy)
            self._record_log(db, proposal_id, "proposal_created", attribution["label"], 0, 0,
                             detail=f"Submitted via site Feedback (#{int(issue_number)})", now=now)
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
                    github_state, deploy_state, head_sha, sync_note,
                    confirm_until, pending_outcome, final_outcome, finalized_at, created, updated
                ) VALUES (?, 'feedback', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, 'open', 'idle', '', NULL, NULL, NULL, NULL, NULL, ?, ?)
            """, (proposal_id, title, summary, kind, requester, ai_name or None, privacy, now, now))
            attribution = format_attribution(requester, ai_name or None, privacy)
            self._record_log(db, proposal_id, "proposal_created", attribution["label"], 0, 0,
                             detail="Submitted via site proposal form", now=now)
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
                return "Approved by community (10/10 confirmed); waiting for GitHub checks before auto-merge."

        if proposal["github_state"] == "merged":
            try:
                self.call_github(
                    "/actions/workflows/community-governance.yml/dispatches",
                    method="POST",
                    payload={"ref": "main", "inputs": {"action": "revert-pr", "pr_number": str(number)}},
                )
                return "Community overrode owner approval; revert workflow dispatched on GitHub."
            except (HTTPError, URLError, TimeoutError, ValueError):
                return "Community overrode owner approval (10/10 rejections confirmed); marked for revert."

        try:
            self.call_github(f"/pulls/{int(number)}", method="PATCH", payload={"state": "closed"})
            note = "Closed automatically on GitHub after 10 confirmed community rejections."
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""
                    UPDATE governance_proposals
                    SET github_state = 'closed', sync_note = ?, updated = ?
                    WHERE id = ?
                """, (note, int(time.time()), proposal["id"]))
            return note
        except (HTTPError, URLError, TimeoutError, ValueError):
            return "Denied by community (10/10 rejections confirmed)."

    def _apply_issue_outcome(self, db, proposal, outcome, number):
        if outcome != "denied":
            return "Approved by community (10/10 confirmed) and labeled ready on GitHub."
        try:
            self.call_github(f"/issues/{int(number)}", method="PATCH", payload={"state": "closed"})
            note = "Closed on GitHub after 10 confirmed community rejections."
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""
                    UPDATE governance_proposals
                    SET github_state = 'closed', sync_note = ?, updated = ?
                    WHERE id = ?
                """, (note, int(time.time()), proposal["id"]))
            return note
        except (HTTPError, URLError, TimeoutError, ValueError):
            return "Denied by community (10/10 rejections confirmed)."

    def _sync_outcome_to_github(self, db, proposal, outcome, approvals, rejections, overrode_owner):
        number = proposal["github_number"]
        kind = proposal["github_kind"]
        if not number or not self.token:
            return None
        label = "community-approved" if outcome == "approved" else "community-denied"
        override_text = " (overrode owner decision)" if overrode_owner else ""
        comment_body = (
            f"### Community Vote Confirmed: **{outcome.upper()}**{override_text}\n\n"
            f"- Approvals: **{approvals}/{VOTE_THRESHOLD}**\n"
            f"- Rejections: **{rejections}/{VOTE_THRESHOLD}**\n"
            f"- Confirmation countdown completed; synced automatically from Learn Create Play Chat.\n"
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

    def _finalize_one(self, db, proposal, approvals, rejections, now):
        outcome = proposal["pending_outcome"]
        if outcome == "approved" and approvals < VOTE_THRESHOLD:
            return False
        if outcome == "denied" and rejections < VOTE_THRESHOLD:
            return False
        overrode = (
            (outcome == "approved" and proposal["owner_decision"] == "denied")
            or (outcome == "denied" and (proposal["owner_decision"] == "approved" or proposal["github_state"] == "merged"))
        )
        event = "finalized_approved" if outcome == "approved" else "finalized_denied"
        detail = (
            f"Countdown completed — community {outcome} ({approvals} approve / {rejections} reject)"
            + (" · Overrode owner decision" if overrode else "")
        )
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                UPDATE governance_proposals
                SET final_outcome = ?, finalized_at = ?, confirm_until = NULL, pending_outcome = NULL, updated = ?,
                    approved_head_sha = CASE WHEN ? = 'approved' THEN pr_head_sha ELSE approved_head_sha END
                WHERE id = ? AND final_outcome IS NULL
            """, (outcome, now, now, outcome, proposal["id"]))
            self._record_log(db, proposal["id"], event, "Community vote", approvals, rejections, detail=detail, now=now)
        self._sync_outcome_to_github(db, proposal, outcome, approvals, rejections, overrode)
        self.request_approval_check(proposal)
        return True

    def finalize_due(self, db, *, now=None):
        current_time = int(time.time()) if now is None else int(now)
        due_rows = db.execute("""
            SELECT * FROM governance_proposals
            WHERE final_outcome IS NULL AND pending_outcome IS NOT NULL AND confirm_until IS NOT NULL AND confirm_until <= ?
        """, (current_time,)).fetchall()
        finalized = 0
        for proposal in due_rows:
            approvals, rejections = self._vote_counts(db, proposal["id"])
            if self._finalize_one(db, proposal, approvals, rejections, current_time):
                finalized += 1
        return finalized

    def _serialize_logs(self, rows):
        return [
            {
                "id": int(row["id"]),
                "proposalId": row["proposal_id"],
                "proposalTitle": row["proposal_title"] if "proposal_title" in row.keys() else None,
                "event": row["event"],
                "actor": row["actor_label"],
                "previousVote": row["previous_vote"],
                "newVote": row["new_vote"],
                "approvals": int(row["approvals"]),
                "rejections": int(row["rejections"]),
                "detail": row["detail"],
                "created": int(row["created"]),
            }
            for row in rows
        ]

    def _serialize_one(self, db, proposal_id, user, *, now=None):
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        vote_rows = db.execute("""
            SELECT voter, vote, voter_label, confirmed, created
            FROM governance_votes
            WHERE proposal_id = ?
            ORDER BY created DESC
        """, (proposal_id,)).fetchall()

        approvers = []
        rejectors = []
        my_vote = None
        my_confirmed = False
        confirmed_count = 0
        for row in vote_rows:
            entry = {
                "label": row["voter_label"] or "Community member",
                "confirmed": bool(row["confirmed"]),
                "created": int(row["created"]),
            }
            if row["confirmed"]:
                confirmed_count += 1
            if row["vote"] == "approve":
                approvers.append(entry)
            elif row["vote"] == "reject":
                rejectors.append(entry)
            if user and row["voter"] == user:
                my_vote = row["vote"]
                my_confirmed = bool(row["confirmed"])

        approvals = len(approvers)
        rejections = len(rejectors)
        state = compute_proposal_state(proposal, approvals, rejections, now=now)
        attribution = format_attribution(proposal["requester_name"], proposal["ai_name"], proposal["privacy"])
        log_rows = db.execute("""
            SELECT * FROM governance_logs
            WHERE proposal_id = ?
            ORDER BY id DESC
            LIMIT 30
        """, (proposal_id,)).fetchall()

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
            "approvers": approvers,
            "rejectors": rejectors,
            "confirmedCount": confirmed_count,
            "threshold": VOTE_THRESHOLD,
            "myVote": my_vote,
            "myConfirmed": my_confirmed,
            "ownerDecision": proposal["owner_decision"],
            "ownerDecidedAt": proposal["owner_decided_at"],
            "githubState": proposal["github_state"],
            "deployState": proposal["deploy_state"],
            "syncNote": proposal["sync_note"],
            "confirmUntil": proposal["confirm_until"],
            "pendingOutcome": proposal["pending_outcome"],
            "finalOutcome": proposal["final_outcome"],
            "finalizedAt": proposal["finalized_at"],
            "approvedHeadSha": proposal["approved_head_sha"],
            "logs": self._serialize_logs(log_rows),
            "created": proposal["created"],
            "updated": proposal["updated"],
            **state,
        }

    def list_proposals(self, db, user, *, sync=True, fresh=False, now=None):
        if sync:
            self.sync_from_github(db, max_age=REFRESH_SYNC_SECONDS if fresh else SYNC_CACHE_SECONDS)
        self.finalize_due(db, now=now)
        rows = db.execute("""
            SELECT id FROM governance_proposals
            ORDER BY
                CASE WHEN final_outcome IS NULL AND pending_outcome IS NOT NULL THEN 0
                     WHEN github_state = 'open' AND final_outcome IS NULL THEN 1
                     ELSE 2 END,
                updated DESC
            LIMIT 25
        """).fetchall()
        proposals = [self._serialize_one(db, row["id"], user, now=now) for row in rows]
        history_rows = db.execute("""
            SELECT l.*, p.title AS proposal_title
            FROM governance_logs l
            JOIN governance_proposals p ON p.id = l.proposal_id
            ORDER BY l.id DESC
            LIMIT 50
        """).fetchall()
        return {
            "threshold": VOTE_THRESHOLD,
            "confirmationSeconds": self.confirmation_seconds,
            "isOwner": self.is_owner(db, user),
            "github": self.github,
            "canAutoSyncGithub": bool(self.token),
            "proposals": proposals,
            "historyLogs": self._serialize_logs(history_rows),
        }

    def _update_countdown_after_vote(self, db, proposal, approvals, rejections, now):
        pending = proposal["pending_outcome"]
        desired = "approved" if approvals >= VOTE_THRESHOLD else "denied" if rejections >= VOTE_THRESHOLD else None

        if pending and desired != pending:
            db.execute("""
                UPDATE governance_proposals
                SET confirm_until = NULL, pending_outcome = NULL, updated = ?
                WHERE id = ?
            """, (now, proposal["id"]))
            self._record_log(
                db, proposal["id"], "countdown_cancelled", "Community vote", approvals, rejections,
                detail=f"Confirmation countdown cancelled because {pending} votes dropped below {VOTE_THRESHOLD}.",
                now=now,
            )
            pending = None

        if desired and not pending:
            confirm_until = now + self.confirmation_seconds
            db.execute("""
                UPDATE governance_proposals
                SET confirm_until = ?, pending_outcome = ?, updated = ?
                WHERE id = ?
            """, (confirm_until, desired, now, proposal["id"]))
            self._record_log(
                db, proposal["id"], "countdown_started", "Community vote", approvals, rejections,
                detail=f"Reached {VOTE_THRESHOLD}/{VOTE_THRESHOLD} for {desired}; {self.confirmation_seconds}s confirmation countdown started.",
                now=now,
            )

    def cast_vote(self, db, user, data, *, now=None):
        current_time = int(time.time()) if now is None else int(now)
        proposal_id = text(data, "proposalId", 80)
        choice = data.get("vote")
        if choice not in ("approve", "reject", "clear", "confirm"):
            raise ApiError(400, "Choose approve, reject, confirm, or clear.")

        self.finalize_due(db, now=current_time)
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        if proposal["final_outcome"]:
            raise ApiError(409, "Community voting has already finalized after the confirmation countdown.")

        actor_label = self._voter_label(db, user)
        existing_vote = db.execute(
            "SELECT vote, confirmed FROM governance_votes WHERE proposal_id = ? AND voter = ?",
            (proposal_id, user),
        ).fetchone()
        previous_vote = existing_vote["vote"] if existing_vote else None

        if choice == "confirm":
            if not existing_vote:
                raise ApiError(400, "Cast an approve or reject vote before confirming your selection.")
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute(
                    "UPDATE governance_votes SET confirmed = 1, voter_label = ?, created = ? WHERE proposal_id = ? AND voter = ?",
                    (actor_label, current_time, proposal_id, user),
                )
                approvals, rejections = self._vote_counts(db, proposal_id)
                self._record_log(
                    db, proposal_id, "vote_confirmed", actor_label, approvals, rejections,
                    previous_vote=previous_vote, new_vote=previous_vote,
                    detail=f"{actor_label} confirmed their {previous_vote} vote.",
                    now=current_time,
                )
            return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}

        with db:
            db.execute("BEGIN IMMEDIATE")
            if choice == "clear":
                db.execute("DELETE FROM governance_votes WHERE proposal_id = ? AND voter = ?", (proposal_id, user))
                event = "vote_cleared"
                detail = f"{actor_label} cleared their previous {previous_vote} vote." if previous_vote else f"{actor_label} cleared their vote."
                new_vote = None
            else:
                db.execute("""
                    INSERT INTO governance_votes (proposal_id, voter, vote, voter_label, confirmed, created)
                    VALUES (?, ?, ?, ?, 0, ?)
                    ON CONFLICT(proposal_id, voter) DO UPDATE SET
                        vote = excluded.vote,
                        voter_label = excluded.voter_label,
                        confirmed = 0,
                        created = excluded.created
                """, (proposal_id, user, choice, actor_label, current_time))
                if previous_vote and previous_vote != choice:
                    event = "vote_changed"
                    detail = f"{actor_label} switched vote from {previous_vote} to {choice}."
                else:
                    event = "vote_cast"
                    detail = f"{actor_label} voted to {choice}."
                new_vote = choice
            db.execute("UPDATE governance_proposals SET updated = ? WHERE id = ?", (current_time, proposal_id))
            approvals, rejections = self._vote_counts(db, proposal_id)
            self._record_log(
                db, proposal_id, event, actor_label, approvals, rejections,
                previous_vote=previous_vote, new_vote=new_vote, detail=detail, now=current_time,
            )
            self._update_countdown_after_vote(db, proposal, approvals, rejections, current_time)

        self.finalize_due(db, now=current_time)
        return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}

    def owner_action(self, db, user, data, *, now=None):
        current_time = int(time.time()) if now is None else int(now)
        if not self.is_owner(db, user):
            raise ApiError(403, "Only the site owner can record an owner decision. Community voting is open to everyone.")
        proposal_id = text(data, "proposalId", 80)
        decision = data.get("decision")
        if decision not in ("approved", "denied", "clear"):
            raise ApiError(400, "Choose approved, denied, or clear.")
        self.finalize_due(db, now=current_time)
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        if proposal["final_outcome"]:
            raise ApiError(409, "The community has already finalized this vote and cannot be overridden.")

        value = None if decision == "clear" else decision
        actor_label = self._voter_label(db, user)
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                UPDATE governance_proposals
                SET owner_decision = ?, owner_decided_at = ?, updated = ?,
                    approved_head_sha = CASE WHEN ? = 'approved' THEN pr_head_sha ELSE NULL END
                WHERE id = ?
            """, (value, current_time if value else None, current_time, value, proposal_id))
            approvals, rejections = self._vote_counts(db, proposal_id)
            detail = f"Owner recorded decision: {value or 'cleared'} (community can still override with 10 votes)."
            self._record_log(db, proposal_id, "owner_action", actor_label, approvals, rejections, detail=detail, now=current_time)

        self.request_approval_check(proposal)
        return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}
