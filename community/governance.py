"""
Home — Community votes
What it does: Runs the votes on every change: live counts, the waiting time, the history, and updates to GitHub and Vercel.
Branch: main
Connects to: town_square.py, github_requests.py, plain_words.py, speed_limits.py, tools/community_approval.py, governance.js

The community decides every change. 10 approvals apply a change and 10 rejections stop it.
After 7 days, a change with at least 3 voters goes the way most of them voted (the 7-day rule).
One GitHub account gives one vote. The community comes first.
When an open pull request changes, approvals start again on the same pull request and rejections stay.
The owner is only a backup: they can pause a change for safety, with a public reason, and they can
approve a change while the community is quiet (a backup approval). Any community rejection cancels a
backup approval, and 10 rejections still undo a change after it merges.

Against trolls and bots:
- A GitHub account must be 30 days old to vote, and one person can only change their vote a few times.
- After 3 edits in a day that cost people their approvals, approving that change rests for 24 hours.
- An approved moderation or security steward can put a vote on hold for 24 hours, with a public reason.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import logging
import math
import os
import re
import sqlite3
from threading import Lock
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request

from api_validation import ApiError, text
import github_requests
import people
from plain_words import read_plain_words
from speed_limits import DAY, MINUTE, Limit, count_action

VOTE_THRESHOLD = 10
DEFAULT_CONFIRMATION_SECONDS = 300
# The 7-day rule: when fewer than 10 people vote, an open change that has waited this long
# goes the way most voters chose, as long as at least FALLBACK_MIN_VOTERS people voted.
FALLBACK_SECONDS = 7 * 24 * 60 * 60
FALLBACK_MIN_VOTERS = 3
PAUSE_REASON_LIMIT = 200
# New GitHub accounts wait this long before they can vote, so nobody can make ten accounts and vote ten times today.
ACCOUNT_AGE_TO_VOTE = 30 * DAY
# How often one person can change their vote: on one change, and on all changes together.
VOTES_ON_ONE_CHANGE = (Limit(4, 10 * MINUTE), Limit(12, DAY))
VOTES_ON_ALL_CHANGES = (Limit(40, 10 * MINUTE),)
PROPOSALS_BY_ONE_PERSON = (Limit(3, DAY),)
# After this many edits in EDIT_WINDOW that made approvals start again, approving rests for REST_AFTER_EDITS.
EDITS_BEFORE_REST = 3
EDIT_WINDOW = DAY
REST_AFTER_EDITS = DAY
# A steward's hold ends by itself, and the same steward cannot hold the same change again and again.
STEWARD_HOLD = DAY
HOLDS_ON_ONE_CHANGE = (Limit(1, 7 * DAY),)
HOLDS_BY_ONE_STEWARD = (Limit(3, DAY),)
# Only votes from people who signed in with GitHub count, so one person cannot vote many times.
GITHUB_VOTER = ("EXISTS (SELECT 1 FROM connected_accounts linked "
                "WHERE linked.user = governance_votes.voter AND linked.provider = 'github')")
# How long Votes reuses its last GitHub sync. Refresh in Votes asks for a sync after
# REFRESH_SYNC_SECONDS instead, so new PRs and merges show up right away.
SYNC_CACHE_SECONDS = 60
LOGS_PER_PROPOSAL = 30
# Only the newest pull requests ask GitHub whether their website update is live.
DEPLOY_CHECKS = 3
REFRESH_SYNC_SECONDS = 15
# When GitHub cannot answer, show the saved votes and wait this long before asking again.
RETRY_SYNC_SECONDS = 60
# Items GitHub no longer lists as open are looked up one by one, a few at a time.
MISSING_ITEM_CHECKS = 5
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
    plain_words TEXT,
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
    pause_reason TEXT,
    round_started INTEGER,
    voted_head_sha TEXT,
    rest_until INTEGER,
    hold_until INTEGER,
    hold_reason TEXT,
    hold_by TEXT,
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
CREATE TABLE IF NOT EXISTS github_account_dates (subject TEXT PRIMARY KEY, created INTEGER NOT NULL);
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
        # Why the owner paused a change for safety. Shown to everyone.
        ("pause_reason", "TEXT"),
        # When approvals last started again, because the PR changed. Empty until that happens.
        ("round_started", "INTEGER"),
        # The head commit that the current votes are about.
        ("voted_head_sha", "TEXT"),
        # Approving waits until this time, because the PR was edited too often.
        ("rest_until", "INTEGER"),
        # A steward put the vote on hold until this time. The reason and name are shown to everyone.
        ("hold_until", "INTEGER"),
        ("hold_reason", "TEXT"),
        ("hold_by", "TEXT"),
        # The easy title and text in every language, as JSON.
        ("plain_words", "TEXT"),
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


# The "## Summary ..." section of a pull request, up to the next "## " heading.
SUMMARY_SECTION = re.compile(r"^##\s*Summary[^\n]*\n(.*?)(?=(?:^##\s)|(?:\Z))", re.MULTILINE | re.DOTALL | re.IGNORECASE)


def without_comments(body):
    """Remove HTML comments, like the hints in the pull request template."""
    kept = []
    position = 0
    while (start := body.find("<!--", position)) != -1:
        end = body.find("-->", start)
        if end == -1:
            break  # This comment never ends, so the rest stays as it is.
        kept.append(body[position:start])
        position = end + len("-->")
    kept.append(body[position:])
    return "".join(kept)


def plain_summary(body):
    """The readable part of an issue or pull request body for a Votes card."""
    cleaned = without_comments(body or "")
    section = SUMMARY_SECTION.search(cleaned)
    if section:
        cleaned = section.group(1)
    lines = [line.strip().removeprefix("- ").strip() for line in cleaned.splitlines()]
    return " ".join(line for line in lines if line and not line.startswith("#"))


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


# GitHub lists at most 300 files in a compare. A bigger change is never treated as the same.
COMPARE_FILE_LIMIT = 300


def changed_files(compare):
    """Describe what a PR version changes from GitHub's compare answer, or None when it cannot be told.

    Each changed file is listed with its name, its old name, how it changed, and the exact
    content it ends with. Two versions match only if every file ends up identical.
    """
    files = (compare or {}).get("files")
    if not isinstance(files, list) or len(files) >= COMPARE_FILE_LIMIT:
        return None
    return sorted((item.get("filename"), item.get("previous_filename") or "", item.get("status"), item.get("sha") or "")
                  for item in files)


def vote_started(proposal):
    """When the vote that counts now started, in seconds."""
    return proposal["round_started"] or proposal["created"]


def is_resting(proposal, now):
    """True while approving waits, because the pull request was edited too often."""
    return (proposal["rest_until"] or 0) > now


def is_on_hold(proposal, now):
    """True while a steward's hold stops the result from being applied."""
    return (proposal["hold_until"] or 0) > now


def time_left(until, now):
    hours = math.ceil((until - now) / 3600)
    return f"about {hours} hours" if hours > 1 else "less than an hour"


def fallback_outcome(proposal, approvals, rejections, *, now):
    """The 7-day rule: the majority outcome of an open change that waited 7 days, or None."""
    if (proposal["github_state"] or "open") != "open" or approvals == rejections:
        return None
    if approvals + rejections < FALLBACK_MIN_VOTERS:
        return None
    if int(now) - int(vote_started(proposal) or now) < FALLBACK_SECONDS:
        return None
    return "approved" if approvals > rejections else "denied"


def desired_outcome(proposal, approvals, rejections, *, now):
    """The outcome the votes ask for right now: 10 votes first, then the 7-day rule."""
    if approvals >= VOTE_THRESHOLD:
        return "approved"
    if rejections >= VOTE_THRESHOLD:
        return "denied"
    return fallback_outcome(proposal, approvals, rejections, now=now)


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

    if owner_decision == "paused" and github_state != "merged":
        return _state_payload("paused", "Paused for safety", max(5, round(max(approvals, rejections) * 50 / VOTE_THRESHOLD)),
                              approve_pct, reject_pct,
                              "Paused for safety · Votes still count and apply when the pause ends",
                              can_vote=not final_outcome)

    if is_on_hold(proposal, current_time) and not final_outcome:
        return _state_payload("paused", "Paused for safety", max(5, round(max(approvals, rejections) * 50 / VOTE_THRESHOLD)),
                              approve_pct, reject_pct,
                              f"On hold by a steward for {time_left(proposal['hold_until'], current_time)} · "
                              "Votes still count and apply when the hold ends")

    if final_outcome == "denied":
        overrode = owner_decision == "approved" or github_state == "merged"
        stage = (
            "Denied by community (undid a merged change)"
            if overrode
            else "Denied by community vote"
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
            "Approved by community (reopened a declined change) · Applying to GitHub & site"
            if overrode
            else "Approved by community vote · Applying to GitHub & site"
        )
        return _state_payload("approved", "Approved", 70, approve_pct, reject_pct, stage,
                              overrode_owner=overrode, can_vote=False)

    if pending_outcome in ("approved", "denied") and confirm_until:
        remaining = max(0, int(confirm_until) - current_time)
        action_word = "apply" if pending_outcome == "approved" else "decline"
        label = "Confirming Approval" if pending_outcome == "approved" else "Confirming Rejection"
        stage = f"Votes reached a decision! Confirm or switch vote before timer ends to {action_word}."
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

    if owner_decision == "backup" and github_state == "open":
        if rejections == 0:
            return _state_payload("in_progress", "Owner Backup Approval", max(60, vote_progress), approve_pct, reject_pct,
                                  "Approved by the owner as a backup while the community is quiet · "
                                  "Any rejection cancels it · 10 rejections undo it after merge",
                                  can_vote=True)
        rule_note = "Owner backup approval cancelled by a community rejection · The community vote decides"
        return _state_payload("in_progress", "In Progress · Voting", vote_progress, approve_pct, reject_pct,
                              rule_note, can_vote=True)

    if github_state == "closed":
        return _state_payload("denied", "Closed · Vote Open", max(10, vote_progress), approve_pct, reject_pct,
                              "Closed on GitHub · 10 approvals reopen and apply it",
                              can_vote=True)

    if is_resting(proposal, current_time):
        return _state_payload("in_progress", "In Progress · Voting", vote_progress, approve_pct, reject_pct,
                              "This was edited too often, so approving rests for "
                              f"{time_left(proposal['rest_until'], current_time)} · You can still reject it")

    waited = current_time - int(vote_started(proposal) or current_time)
    rule = (
        f" · 7-day rule active: most of {FALLBACK_MIN_VOTERS}+ voters decides"
        if waited >= FALLBACK_SECONDS
        else ""
    )
    return _state_payload(
        "in_progress",
        "In Progress · Voting",
        vote_progress,
        approve_pct,
        reject_pct,
        ("This changed, so approvals started again · " if proposal["round_started"] else "")
        + f"Open for community vote ({approvals}/{VOTE_THRESHOLD} approve · {rejections}/{VOTE_THRESHOLD} reject){rule}",
        can_vote=True,
    )


def insert_local_proposal(db, proposal_id, *, title, summary, kind, requester, ai_name, privacy, detail, now=None):
    """Add a site-only proposal to Votes. The caller already holds a write transaction."""
    timestamp = int(time.time()) if now is None else int(now)
    db.execute("""
        INSERT INTO governance_proposals (
            id, source, github_number, github_kind, github_url, title, summary, kind,
            requester_name, ai_name, privacy, owner_decision, owner_decided_at,
            github_state, deploy_state, head_sha, sync_note,
            confirm_until, pending_outcome, final_outcome, finalized_at, created, updated
        ) VALUES (?, 'feedback', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, 'open', 'idle', '', NULL, NULL, NULL, NULL, NULL, ?, ?)
    """, (proposal_id, title[:140], summary[:600], kind, requester[:60], ai_name, privacy, timestamp, timestamp))
    attribution = format_attribution(requester, ai_name, privacy)
    db.execute("""
        INSERT INTO governance_logs (proposal_id, event, actor_label, approvals, rejections, detail, created)
        VALUES (?, 'proposal_created', ?, 0, 0, ?, ?)
    """, (proposal_id, attribution["label"][:60], detail, timestamp))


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
            github_requests.DEFAULT_REPOSITORY,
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
        self.next_try = float("-inf")  # after a failed sync, do not ask GitHub before this time
        # (approved commit, newer commit) pairs that change the same files in the same way.
        self.same_versions = set()

    def connect(self):
        if self.connection is not None:
            return self.connection()
        db = sqlite3.connect(self.database, timeout=8)
        db.row_factory = sqlite3.Row
        return db

    def call_github(self, path, *, method="GET", params=None, payload=None, use_auth=True, base=None):
        url = (base or self.api_base) + path + ("?" + urlencode(params) if params else "")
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
            with github_requests.open_github(request, timeout=8) as response:
                raw = response.read()
                return json.loads(raw.decode("utf-8")) if raw else {}
        except HTTPError as error:
            if method == "GET" and use_auth and self.token and error.code in (401, 403):
                return self.call_github(path, method=method, params=params, payload=payload, use_auth=False, base=base)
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

    def has_github(self, db, user):
        """True when this person signed in with GitHub. One GitHub account gives one vote."""
        if not user:
            return False
        return db.execute(
            "SELECT 1 FROM connected_accounts WHERE user = ? AND provider = 'github'", (user,)
        ).fetchone() is not None

    def account_created(self, db, user):
        """When this person's GitHub account was made, or None when GitHub cannot say. The answer is saved."""
        account = db.execute("""
            SELECT linked.subject, saved.created FROM connected_accounts linked
            LEFT JOIN github_account_dates saved ON saved.subject = linked.subject
            WHERE linked.user = ? AND linked.provider = 'github'
        """, (user,)).fetchone()
        if not account or account["created"]:
            return account and account["created"]
        try:
            answer = self.call_github(f"/user/{int(account['subject'])}", base="https://api.github.com")
            created = int(datetime.fromisoformat(answer["created_at"].replace("Z", "+00:00")).timestamp())
        except (HTTPError, URLError, TimeoutError, ValueError, KeyError, TypeError, AttributeError) as error:
            logging.warning("GitHub did not say when an account was made: %s", type(error).__name__)
            return None
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("INSERT OR IGNORE INTO github_account_dates VALUES (?, ?)", (account["subject"], created))
        return created

    def waiting_note(self, created, now):
        """Tell someone with a new GitHub account when they can vote, or None when they already can."""
        opens = created + ACCOUNT_AGE_TO_VOTE
        if opens <= now:
            return None
        day = datetime.fromtimestamp(opens, timezone.utc)
        return (f"Your GitHub account is new, so you can vote after {day.day} {day:%B %Y}. "
                "This stops people from making many accounts to vote many times.")

    def require_voter(self, db, user, now, *, created=None):
        """Only people with a GitHub account that is old enough can vote.

        Inside a transaction, ask account_created first and leave out `created`: then only the saved date is read,
        because nobody else can write while GitHub answers.
        """
        if not self.has_github(db, user):
            raise ApiError(403, "Sign in with GitHub on the Account page to vote. One GitHub account, one vote.")
        if self.is_owner(db, user):
            return
        created = created or self.saved_account_date(db, user)
        if not created:
            raise ApiError(503, "GitHub could not tell us how old your account is. Try again in a few minutes.")
        if note := self.waiting_note(created, now):
            raise ApiError(403, note)

    def saved_account_date(self, db, user):
        row = db.execute("""
            SELECT created FROM github_account_dates WHERE subject IN
                (SELECT subject FROM connected_accounts WHERE user = ? AND provider = 'github')
        """, (user,)).fetchone()
        return row["created"] if row else None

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

    def _deploy_states(self, pulls):
        """Look up the website updates of the newest merged pull requests, all at the same time."""
        merged = [pull for pull in pulls[:DEPLOY_CHECKS] if pull.get("merged_at")]
        if not merged:
            return {}
        commits = [pull.get("merge_commit_sha") or (pull.get("head") or {}).get("sha") or "" for pull in merged]
        with ThreadPoolExecutor(max_workers=DEPLOY_CHECKS) as pool:
            states = pool.map(lambda commit: self._fetch_deploy_state(commit, "merged"), commits)
            return {int(pull["number"]): state for pull, state in zip(merged, states)}

    def _missing_items(self, db, pulls, issues):
        """Look up items that Votes still shows as open but GitHub left out of its lists, because they closed."""
        listed = {int(item["number"]) for item in pulls + issues}
        saved = db.execute("""
            SELECT id, github_number, github_kind FROM governance_proposals
            WHERE github_state = 'open' AND github_number IS NOT NULL ORDER BY updated
        """).fetchall()
        missing = [row for row in saved if row["github_number"] not in listed][:MISSING_ITEM_CHECKS]
        found_pulls, found_issues, deleted = [], [], []
        for row in missing:
            is_pr = row["github_kind"] == "pr"
            try:
                item = self.call_github(f"/{'pulls' if is_pr else 'issues'}/{int(row['github_number'])}")
            except HTTPError as error:
                if error.code not in (404, 410):
                    raise
                item = {}
            # A deleted item is not found. One that moved to another project answers with a different number.
            if not isinstance(item, dict) or item.get("number") != row["github_number"]:
                deleted.append((row["id"],))
            elif is_pr:
                found_pulls.append(item)
            else:
                found_issues.append(item)
        return found_pulls, found_issues, deleted

    def _changes_in(self, base, commit):
        """What this version of a pull request changes, or None when GitHub no longer has it."""
        try:
            return changed_files(self.call_github(f"/compare/{base}...{commit}"))
        except HTTPError as error:
            if error.code in (404, 422):
                return None
            raise

    def _pulls_changed_since_votes(self, db, pulls):
        """Return {number: (judged commit, new commit)} for open pull requests whose own files changed since people judged them."""
        saved = {row["github_number"]: row["judged"] for row in db.execute("""
            SELECT github_number, COALESCE(voted_head_sha, approved_head_sha) AS judged FROM governance_proposals
            WHERE github_kind = 'pr' AND github_state = 'open' AND COALESCE(final_outcome, '') != 'denied'
                AND (voted_head_sha IS NOT NULL OR final_outcome = 'approved' OR owner_decision = 'backup')
        """).fetchall()}
        changed = {}
        for pull in pulls:
            number = int(pull["number"])
            judged, current = saved.get(number), (pull.get("head") or {}).get("sha")
            if pull.get("state") != "open" or not judged or not current or judged == current:
                continue
            if (judged, current) in self.same_versions:
                continue
            base = (pull.get("base") or {}).get("ref") or "main"
            try:
                before, after = self._changes_in(base, judged), self._changes_in(base, current)
            except (HTTPError, URLError, TimeoutError, ValueError):
                continue  # The next sync asks again. An approval stays tied to the version people judged.
            if before is not None and before == after:
                self.same_versions.add((judged, current))  # Only main was brought in.
            else:
                changed[number] = (judged, current)
        return changed

    def _restart_approvals(self, db, number, judged_commit, new_commit, now):
        """The pull request changed, so approvals and the 7 days start again. Rejections stay, so an edit never hides a "no"."""
        proposal_id = f"gh-pr-{number}"
        proposal = db.execute("""
            SELECT final_outcome, owner_decision, pending_outcome, rest_until FROM governance_proposals
            WHERE id = ? AND COALESCE(voted_head_sha, approved_head_sha) = ? AND github_state = 'open'
        """, (proposal_id, judged_commit)).fetchone()
        if not proposal:
            return False  # Another server did this a moment ago.
        approvals, rejections = self._vote_counts(db, proposal_id)
        if is_resting(proposal, now):
            # Each edit during the rest makes the rest start again.
            db.execute("UPDATE governance_proposals SET rest_until = ? WHERE id = ?", (now + REST_AFTER_EDITS, proposal_id))
        db.execute("DELETE FROM governance_votes WHERE proposal_id = ? AND vote = 'approve'", (proposal_id,))
        # Ten rejections still stop the change, so their countdown keeps running.
        stopping = int(proposal["pending_outcome"] == "denied" and rejections >= VOTE_THRESHOLD)
        db.execute("""
            UPDATE governance_proposals
            SET final_outcome = NULL, finalized_at = NULL, approved_head_sha = NULL, voted_head_sha = ?, updated = ?,
                pending_outcome = CASE WHEN ? THEN pending_outcome END,
                confirm_until = CASE WHEN ? THEN confirm_until END,
                owner_decided_at = CASE WHEN owner_decision = 'paused' THEN owner_decided_at END,
                owner_decision = CASE WHEN owner_decision = 'paused' THEN owner_decision END
            WHERE id = ?
        """, (new_commit, now, stopping, stopping, proposal_id))
        if not (approvals or rejections or proposal["final_outcome"] or proposal["owner_decision"] == "backup"):
            return False  # Nobody had judged it, so there is nothing to tell people.
        db.execute("UPDATE governance_proposals SET round_started = ? WHERE id = ?", (now, proposal_id))
        self._record_log(db, proposal_id, "approvals_restarted", "Community vote", approvals, rejections, now=now,
                         detail="This changed, so approvals start again and rejections stay. Please look again and vote.")
        self._rest_after_many_edits(db, proposal_id, approvals, rejections, now)
        return True

    def _rest_after_many_edits(self, db, proposal_id, approvals, rejections, now):
        """Someone who keeps editing cannot make everyone vote again and again. Only this change rests."""
        edits = db.execute("""
            SELECT COUNT(*) FROM governance_logs
            WHERE proposal_id = ? AND event = 'approvals_restarted' AND created > ?
        """, (proposal_id, now - EDIT_WINDOW)).fetchone()[0]
        if edits < EDITS_BEFORE_REST:
            return
        db.execute("UPDATE governance_proposals SET rest_until = ? WHERE id = ?", (now + REST_AFTER_EDITS, proposal_id))
        self._record_log(db, proposal_id, "approvals_rest", "Community vote", approvals, rejections, now=now,
                         detail=f"Edited {edits} times in one day, so approving rests until 24 hours pass without edits. "
                                "Rejecting still works.")

    def _upsert_github_item(self, db, raw, saved, *, is_pr, deploy_state="idle"):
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

        created = _parse_iso_timestamp(raw.get("created_at"))
        updated = _parse_iso_timestamp(raw.get("updated_at"))
        summary = plain_summary(cleaned_body)[:400]
        plain_words = json.dumps(read_plain_words(cleaned_body), ensure_ascii=False)
        github_url = f"{self.github}/{'pull' if is_pr else 'issues'}/{number}"

        existing = saved.get(proposal_id)
        if existing:
            values = {
                "title": raw.get("title", "")[:140], "summary": summary, "plain_words": plain_words, "kind": kind,
                "github_state": github_state, "deploy_state": deploy_state, "head_sha": head_sha,
                "pr_head_sha": pr_head_sha, "github_url": github_url, "updated": updated,
            }
            # Most items are the same as last time, so they need no trip to the database.
            if any(existing[name] != value for name, value in values.items()):
                db.execute("""
                    UPDATE governance_proposals
                    SET title = ?, summary = ?, plain_words = ?, kind = ?, github_state = ?, deploy_state = ?,
                        head_sha = ?, pr_head_sha = ?, github_url = ?, updated = ?
                    WHERE id = ?
                """, (*values.values(), proposal_id))
            return

        db.execute("""
            INSERT INTO governance_proposals (
                id, source, github_number, github_kind, github_url, title, summary, plain_words, kind,
                requester_name, ai_name, privacy, owner_decision, owner_decided_at,
                github_state, deploy_state, head_sha, sync_note,
                confirm_until, pending_outcome, final_outcome, finalized_at, created, updated
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?)
        """, (
            proposal_id,
            "github_pr" if is_pr else "github_issue",
            number,
            "pr" if is_pr else "issue",
            github_url,
            raw.get("title", "")[:140],
            summary,
            plain_words,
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
        if not force and (now - self.last_sync < max_age or now < self.next_try):
            return
        if not self.sync_lock.acquire(blocking=False):
            return
        try:
            if not force and time.monotonic() - self.last_sync < max_age:
                return
            # Ask GitHub everything first. Nobody else can vote while the database is locked for writing.
            newest = {"sort": "updated", "direction": "desc"}
            with ThreadPoolExecutor(max_workers=2) as pool:
                pulls_answer = pool.submit(self.call_github, "/pulls", params={"state": "all", **newest, "per_page": 12})
                issues_answer = pool.submit(self.call_github, "/issues", params={"state": "open", **newest, "per_page": 100})
                pulls, issues = pulls_answer.result(), issues_answer.result()
            pulls = pulls if isinstance(pulls, list) else []
            issues = [issue for issue in issues if "pull_request" not in issue] if isinstance(issues, list) else []
            deploy_states = self._deploy_states(pulls)
            missing_pulls, missing_issues, deleted = self._missing_items(db, pulls, issues)
            pulls, issues = pulls + missing_pulls, issues + missing_issues
            changed_pulls = self._pulls_changed_since_votes(db, pulls)
            ids = [f"gh-pr-{int(pull['number'])}" for pull in pulls] + [f"gh-issue-{int(issue['number'])}" for issue in issues]
            with db:
                db.execute("BEGIN IMMEDIATE")
                saved = {row["id"]: row for row in db.execute(
                    f"SELECT * FROM governance_proposals WHERE id IN ({', '.join('?' for _ in ids)})", ids).fetchall()}
                for pull in pulls:
                    finished = "live" if pull.get("merged_at") else "idle"
                    self._upsert_github_item(db, pull, saved, is_pr=True,
                                             deploy_state=deploy_states.get(int(pull["number"]), finished))
                for issue in issues:
                    self._upsert_github_item(db, issue, saved, is_pr=False)
                restarted = [number for number, (judged, current) in changed_pulls.items()
                             if self._restart_approvals(db, number, judged, current, int(time.time()))]
                if deleted:
                    db.executemany("UPDATE governance_proposals SET github_state = 'closed' WHERE id = ?", deleted)
            self.last_sync = time.monotonic()
            self.next_try = float("-inf")
            for number in restarted:
                self.request_approval_check({"github_kind": "pr", "github_number": number})
        except (HTTPError, URLError, TimeoutError, ValueError, sqlite3.Error) as error:
            # Votes still works from saved data, but new PRs will not show until a sync succeeds.
            self.next_try = time.monotonic() + RETRY_SYNC_SECONDS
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
        if not self.has_github(db, user):
            raise ApiError(403, "Sign in with GitHub on the Account page to suggest a change.")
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
        with db:
            db.execute("BEGIN IMMEDIATE")
            count_action(db, f"propose:{user}", PROPOSALS_BY_ONE_PERSON,
                         "You can suggest 3 changes a day. Try again tomorrow.", int(time.time()))
            insert_local_proposal(db, proposal_id, title=title, summary=summary, kind=kind, requester=requester,
                                  ai_name=ai_name or None, privacy=privacy, detail="Submitted via site proposal form")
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
                return "Approved by community vote; waiting for GitHub checks before auto-merge."

        if proposal["github_state"] == "merged":
            try:
                self.call_github(
                    "/actions/workflows/community-governance.yml/dispatches",
                    method="POST",
                    payload={"ref": "main", "inputs": {"action": "revert-pr", "pr_number": str(number)}},
                )
                return "Community voted to undo this merged change; revert workflow dispatched on GitHub."
            except (HTTPError, URLError, TimeoutError, ValueError):
                return "Community voted to undo this merged change; marked for revert."

        try:
            self.call_github(f"/pulls/{int(number)}", method="PATCH", payload={"state": "closed"})
            note = "Closed automatically on GitHub after the community voted no."
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""
                    UPDATE governance_proposals
                    SET github_state = 'closed', sync_note = ?, updated = ?
                    WHERE id = ?
                """, (note, int(time.time()), proposal["id"]))
            return note
        except (HTTPError, URLError, TimeoutError, ValueError):
            return "Denied by community vote."

    def _apply_issue_outcome(self, db, proposal, outcome, number):
        if outcome != "denied":
            return "Approved by community vote and labeled ready on GitHub."
        try:
            self.call_github(f"/issues/{int(number)}", method="PATCH", payload={"state": "closed"})
            note = "Closed on GitHub after the community voted no."
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""
                    UPDATE governance_proposals
                    SET github_state = 'closed', sync_note = ?, updated = ?
                    WHERE id = ?
                """, (note, int(time.time()), proposal["id"]))
            return note
        except (HTTPError, URLError, TimeoutError, ValueError):
            return "Denied by community vote."

    def _sync_outcome_to_github(self, db, proposal, outcome, approvals, rejections, overrode_owner):
        number = proposal["github_number"]
        kind = proposal["github_kind"]
        if not number or not self.token:
            return None
        label = "community-approved" if outcome == "approved" else "community-denied"
        override_text = " (changed an earlier GitHub decision)" if overrode_owner else ""
        comment_body = (
            f"### Community Vote Confirmed: **{outcome.upper()}**{override_text}\n\n"
            f"- Approvals: **{approvals}/{VOTE_THRESHOLD}**\n"
            f"- Rejections: **{rejections}/{VOTE_THRESHOLD}**\n"
            f"- Confirmation countdown completed; synced automatically from the Town Square in Learn Create Play Chat.\n"
            f"- One GitHub account, one vote. After 7 days, most of {FALLBACK_MIN_VOTERS} or more voters decides.\n"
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
            WHERE proposal_id = ? AND """ + GITHUB_VOTER, (proposal_id,)).fetchone()
        return int(row["approvals"] or 0), int(row["rejections"] or 0)

    def _finalize_one(self, db, proposal, approvals, rejections, now):
        outcome = proposal["pending_outcome"]
        if proposal["owner_decision"] == "paused":
            # A safety pause holds the result. It applies as soon as the pause ends.
            return False
        if is_on_hold(proposal, now):
            return False
        reached = (
            (outcome == "approved" and approvals >= VOTE_THRESHOLD)
            or (outcome == "denied" and rejections >= VOTE_THRESHOLD)
            or fallback_outcome(proposal, approvals, rejections, now=now) == outcome
        )
        if not reached:
            return False
        overrode = (
            (outcome == "approved" and proposal["owner_decision"] == "denied")
            or (outcome == "denied" and (proposal["owner_decision"] == "approved" or proposal["github_state"] == "merged"))
        )
        event = "finalized_approved" if outcome == "approved" else "finalized_denied"
        detail = (
            f"Countdown completed — community {outcome} ({approvals} approve / {rejections} reject)"
            + (" · Changed an earlier GitHub decision" if overrode else "")
        )
        with db:
            db.execute("BEGIN IMMEDIATE")
            saved = db.execute("""
                UPDATE governance_proposals
                SET final_outcome = ?, finalized_at = ?, confirm_until = NULL, pending_outcome = NULL, updated = ?,
                    approved_head_sha = CASE WHEN ? = 'approved' THEN COALESCE(voted_head_sha, pr_head_sha) ELSE approved_head_sha END
                WHERE id = ? AND final_outcome IS NULL
            """, (outcome, now, now, outcome, proposal["id"])).rowcount
            if not saved:
                # Another server finished this vote a moment ago and tells GitHub about it.
                return False
            self._record_log(db, proposal["id"], event, "Community vote", approvals, rejections, detail=detail, now=now)
        self._sync_outcome_to_github(db, proposal, outcome, approvals, rejections, overrode)
        self.request_approval_check(proposal)
        return True

    def start_due_fallbacks(self, db, now):
        """Start the confirmation countdown for open changes that reached the 7-day rule."""
        rows = db.execute("""
            SELECT governance_proposals.* FROM governance_proposals
            JOIN governance_votes ON governance_votes.proposal_id = governance_proposals.id
            WHERE final_outcome IS NULL AND pending_outcome IS NULL AND github_state = 'open'
                AND COALESCE(governance_proposals.round_started, governance_proposals.created) <= ? AND """ + GITHUB_VOTER + """
            GROUP BY governance_proposals.id
            HAVING COUNT(*) >= ?
        """, (now - FALLBACK_SECONDS, FALLBACK_MIN_VOTERS)).fetchall()
        for proposal in rows:
            approvals, rejections = self._vote_counts(db, proposal["id"])
            if fallback_outcome(proposal, approvals, rejections, now=now):
                with db:
                    db.execute("BEGIN IMMEDIATE")
                    self._update_countdown_after_vote(db, proposal, approvals, rejections, now)

    def finalize_due(self, db, *, now=None):
        current_time = int(time.time()) if now is None else int(now)
        self.start_due_fallbacks(db, current_time)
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
        return self._serialize_many(db, [proposal], user, now=now)[0]

    def _serialize_many(self, db, proposals, user, *, now=None):
        """Read the votes and logs of every proposal together. Each trip to the live database takes time."""
        if not proposals:
            return []
        ids = [proposal["id"] for proposal in proposals]
        placeholders = ", ".join("?" for _ in ids)
        votes = {proposal_id: [] for proposal_id in ids}
        logs = {proposal_id: [] for proposal_id in ids}
        for row in db.execute(f"""
            SELECT proposal_id, voter, vote, voter_label, confirmed, created
            FROM governance_votes
            WHERE proposal_id IN ({placeholders}) AND {GITHUB_VOTER}
            ORDER BY created DESC
        """, ids).fetchall():
            votes[row["proposal_id"]].append(row)
        for row in db.execute(f"""
            SELECT * FROM (
                SELECT *, ROW_NUMBER() OVER (PARTITION BY proposal_id ORDER BY id DESC) AS newest_first
                FROM governance_logs
                WHERE proposal_id IN ({placeholders})
            )
            WHERE newest_first <= ?
            ORDER BY id DESC
        """, (*ids, LOGS_PER_PROPOSAL)).fetchall():
            logs[row["proposal_id"]].append(row)
        return [self._describe(proposal, votes[proposal["id"]], logs[proposal["id"]], user, now)
                for proposal in proposals]

    def _describe(self, proposal, vote_rows, log_rows, user, now):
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
        current_time = int(time.time()) if now is None else int(now)
        state = compute_proposal_state(proposal, approvals, rejections, now=current_time)
        hold = None
        if is_on_hold(proposal, current_time):
            hold = {"by": proposal["hold_by"], "reason": proposal["hold_reason"], "until": proposal["hold_until"]}
        attribution = format_attribution(proposal["requester_name"], proposal["ai_name"], proposal["privacy"])
        return {
            "id": proposal["id"],
            "source": proposal["source"],
            "githubNumber": proposal["github_number"],
            "githubKind": proposal["github_kind"],
            "githubUrl": proposal["github_url"],
            "title": proposal["title"],
            "summary": proposal["summary"],
            "plainWords": json.loads(proposal["plain_words"] or "{}"),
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
            "pauseReason": self._pause_reason(proposal, hold),
            "stewardHold": hold,
            "canApprove": state["canVote"] and not is_resting(proposal, current_time),
            "fallbackAt": int(vote_started(proposal) or 0) + FALLBACK_SECONDS,
            "logs": self._serialize_logs(log_rows),
            "created": proposal["created"],
            "updated": proposal["updated"],
            **state,
        }

    def _pause_reason(self, proposal, hold):
        if proposal["owner_decision"] == "paused":
            return proposal["pause_reason"]
        return f"{hold['reason']} ({hold['by']})" if hold else None

    def list_proposals(self, db, user, *, sync=True, fresh=False, now=None):
        if sync:
            self.sync_from_github(db, max_age=REFRESH_SYNC_SECONDS if fresh else SYNC_CACHE_SECONDS)
        self.finalize_due(db, now=now)
        rows = db.execute("""
            SELECT * FROM governance_proposals
            ORDER BY
                CASE WHEN final_outcome IS NULL AND pending_outcome IS NOT NULL THEN 0
                     WHEN github_state = 'open' AND final_outcome IS NULL THEN 1
                     ELSE 2 END,
                updated DESC
            LIMIT 25
        """).fetchall()
        proposals = self._serialize_many(db, rows, user, now=now)
        history_rows = db.execute("""
            SELECT l.*, p.title AS proposal_title
            FROM governance_logs l
            JOIN governance_proposals p ON p.id = l.proposal_id
            ORDER BY l.id DESC
            LIMIT 50
        """).fetchall()
        owner = self.is_owner(db, user)
        created = None if owner else self.saved_account_date(db, user)
        return {
            "threshold": VOTE_THRESHOLD,
            "confirmationSeconds": self.confirmation_seconds,
            "isOwner": owner,
            "canVote": self.has_github(db, user),
            "waitingNote": self.waiting_note(created, int(time.time()) if now is None else int(now)) if created else None,
            "fallbackDays": FALLBACK_SECONDS // 86400,
            "fallbackMinVoters": FALLBACK_MIN_VOTERS,
            "github": self.github,
            "canAutoSyncGithub": bool(self.token),
            "proposals": proposals,
            "historyLogs": self._serialize_logs(history_rows),
        }

    def _update_countdown_after_vote(self, db, proposal, approvals, rejections, now):
        pending = proposal["pending_outcome"]
        desired = desired_outcome(proposal, approvals, rejections, now=now)

        if pending and desired != pending:
            db.execute("""
                UPDATE governance_proposals
                SET confirm_until = NULL, pending_outcome = NULL, updated = ?
                WHERE id = ?
            """, (now, proposal["id"]))
            self._record_log(
                db, proposal["id"], "countdown_cancelled", "Community vote", approvals, rejections,
                detail=f"Confirmation countdown cancelled because the votes no longer say {pending}.",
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
            reason = (
                f"Reached {VOTE_THRESHOLD}/{VOTE_THRESHOLD} for {desired}"
                if max(approvals, rejections) >= VOTE_THRESHOLD
                else f"7-day rule: most of {approvals + rejections} voters chose {desired}"
            )
            self._record_log(
                db, proposal["id"], "countdown_started", "Community vote", approvals, rejections,
                detail=f"{reason}; {self.confirmation_seconds}s confirmation countdown started.",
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

        if choice != "clear":
            self.require_voter(db, user, current_time, created=self.account_created(db, user))
        actor_label = self._voter_label(db, user)
        existing_vote = db.execute(
            "SELECT vote, confirmed FROM governance_votes WHERE proposal_id = ? AND voter = ?",
            (proposal_id, user),
        ).fetchone()
        previous_vote = existing_vote["vote"] if existing_vote else None

        already_confirmed = choice == "confirm" and existing_vote and existing_vote["confirmed"]
        if already_confirmed or choice == (previous_vote or "clear"):
            # Nothing changes, so clicking again and again never fills the public history.
            return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}
        if choice == "approve" and is_resting(proposal, current_time):
            raise ApiError(409, "This was edited too often, so approving rests for "
                                f"{time_left(proposal['rest_until'], current_time)}. You can still reject it.")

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
            too_fast = "You are changing your vote very often. Your last vote stays. Try again later."
            count_action(db, f"vote:{proposal_id}:{user}", VOTES_ON_ONE_CHANGE, too_fast, current_time)
            count_action(db, f"votes:{user}", VOTES_ON_ALL_CHANGES, too_fast, current_time)
            approvals_before, rejections_before = self._vote_counts(db, proposal_id)
            if not approvals_before and not rejections_before:
                # The first vote decides which version the votes are about.
                db.execute("UPDATE governance_proposals SET voted_head_sha = pr_head_sha WHERE id = ?", (proposal_id,))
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

        # The first rejection cancels an owner backup approval, and clearing the last one brings it back.
        if proposal["owner_decision"] == "backup" and bool(rejections) != bool(rejections_before):
            self.request_approval_check(proposal)
        self.finalize_due(db, now=current_time)
        return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}

    def owner_action(self, db, user, data, *, now=None):
        """The owner's backup powers. The community always comes first.

        - "paused": hold a change for safety or legal problems, with a public reason. Votes keep
          counting, and the result applies when the pause ends.
        - "backup": approve a change while the community is quiet, so the owner is never locked out.
          It only works while nobody has rejected the change. Any rejection cancels it, and
          10 rejections still undo the change after it merges.
        - "clear": remove the pause or the backup approval.
        """
        current_time = int(time.time()) if now is None else int(now)
        if not self.is_owner(db, user):
            raise ApiError(403, "Only the site owner can use the backup controls. Voting is open to everyone signed in with GitHub.")
        proposal_id = text(data, "proposalId", 80)
        decision = data.get("decision")
        if decision not in ("paused", "backup", "clear"):
            raise ApiError(400, "Choose paused, backup, or clear.")
        reason = text(data, "reason", PAUSE_REASON_LIMIT) if decision == "paused" else None
        self.finalize_due(db, now=current_time)
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        if decision != "clear" and proposal["github_state"] == "merged":
            raise ApiError(409, "This change is already merged. The community can vote to undo it.")
        if decision != "clear" and proposal["final_outcome"]:
            raise ApiError(409, "The community has already decided this change.")
        approvals, rejections = self._vote_counts(db, proposal_id)
        if decision == "backup" and rejections:
            raise ApiError(409, "Someone in the community rejected this change, so the community vote decides.")

        value = None if decision == "clear" else decision
        actor_label = self._voter_label(db, user)
        if value == "paused":
            event, detail = "safety_pause", f"Safety pause: {reason}"
        elif value == "backup":
            event, detail = "owner_backup", "Owner backup approval while the community is quiet. Any rejection cancels it."
        elif proposal["owner_decision"] == "backup":
            event, detail = "owner_backup_cleared", "Owner backup approval removed. The community vote decides."
        else:
            event, detail = "safety_pause_lifted", "Safety pause lifted. The community vote decides again."
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                UPDATE governance_proposals
                SET owner_decision = ?, owner_decided_at = ?, pause_reason = ?, updated = ?,
                    approved_head_sha = CASE WHEN ? = 'backup' THEN pr_head_sha ELSE approved_head_sha END
                WHERE id = ?
            """, (value, current_time if value else None, reason, current_time, value, proposal_id))
            self._record_log(db, proposal_id, event, actor_label, approvals, rejections, detail=detail, now=current_time)

        if not value:
            self.finalize_due(db, now=current_time)
        self.request_approval_check(proposal)
        return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}

    def steward_hold(self, db, user, data, *, is_steward, now=None):
        """Let an approved moderation or security steward stop a result for 24 hours, so people can look at strange votes.

        Votes are kept and still count. The hold ends by itself, or a steward or the owner lifts it earlier.
        """
        current_time = int(time.time()) if now is None else int(now)
        starting = data.get("hold") is True
        if not is_steward and (starting or not self.is_owner(db, user)):
            raise ApiError(403, "Only approved moderation and security stewards can put a vote on hold.")
        proposal_id = text(data, "proposalId", 80)
        reason = text(data, "reason", PAUSE_REASON_LIMIT) if starting else None
        self.finalize_due(db, now=current_time)
        proposal = db.execute("SELECT * FROM governance_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if not proposal:
            raise ApiError(404, "That proposed change was not found.")
        if starting and proposal["final_outcome"]:
            raise ApiError(409, "The community has already decided this change.")
        if is_on_hold(proposal, current_time) == starting:
            raise ApiError(409, "This vote is already on hold." if starting else "This vote is not on hold.")
        approvals, rejections = self._vote_counts(db, proposal_id)
        actor_label = self._voter_label(db, user)
        with db:
            db.execute("BEGIN IMMEDIATE")
            if starting:
                count_action(db, f"hold:{proposal_id}:{user}", HOLDS_ON_ONE_CHANGE,
                             "You can put the same vote on hold once a week.", current_time)
                count_action(db, f"holds:{user}", HOLDS_BY_ONE_STEWARD,
                             "You can put 3 votes on hold a day. Ask another steward to help.", current_time)
            db.execute("UPDATE governance_proposals SET hold_until = ?, hold_reason = ?, hold_by = ?, updated = ? WHERE id = ?",
                       (current_time + STEWARD_HOLD if starting else None, reason, actor_label if starting else None,
                        current_time, proposal_id))
            self._record_log(db, proposal_id, "steward_hold" if starting else "steward_hold_lifted", actor_label,
                             approvals, rejections, now=current_time,
                             detail=f"On hold for 24 hours: {reason}" if starting else "The hold was lifted. The community vote decides.")
        if not starting:
            self.finalize_due(db, now=current_time)
        self.request_approval_check(proposal)
        return {"proposal": self._serialize_one(db, proposal_id, user, now=current_time)}
