"""
Home Pillar — Feedback
What it does: Uses GitHub Issues as the one public list of feedback for the site.
Branch: main
Connects to: server.py, pillars/home/feedback.js
"""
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
from urllib.request import Request

from api_validation import ApiError, text
import github_requests
import governance

SCHEMA = """
CREATE TABLE IF NOT EXISTS feedback_submissions (
    id TEXT PRIMARY KEY, visitor TEXT NOT NULL, created INTEGER NOT NULL,
    issue TEXT
);
CREATE INDEX IF NOT EXISTS feedback_submission_time ON feedback_submissions (created);
"""
MARKER = re.compile(r"^<!-- one-step-feedback:([0-9a-f-]{36}) -->\n\n")
KINDS = {"bug": ["bug"], "feature": ["enhancement"], "other": []}
PAGE_SIZE = 20
CACHE_SECONDS = 20


class Feedback:
    def __init__(self, database, connection=None):
        self.database = database
        self.connection = connection
        self.repo = os.getenv("ONE_STEP_GITHUB_REPOSITORY", github_requests.DEFAULT_REPOSITORY).strip()
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", self.repo, re.ASCII):
            raise ValueError("ONE_STEP_GITHUB_REPOSITORY must be owner/repository.")
        self.token = os.getenv("ONE_STEP_GITHUB_ISSUES_TOKEN", "").strip()
        self.github = "https://github.com/" + self.repo
        self.api = "https://api.github.com/repos/" + self.repo + "/issues"
        self.cache = {}
        self.cache_revision = 0
        self.cache_lock = Lock()
        self.submit_lock = Lock()

    def connect(self):
        if self.connection is not None:
            return self.connection()
        db = sqlite3.connect(self.database, timeout=8)
        db.row_factory = sqlite3.Row
        return db

    def call_github(self, parameters=None, issue=None):
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "One-Step-Feedback",
        }
        url = self.api + ("?" + urlencode(parameters) if parameters else "")
        data = None
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        if issue is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(issue).encode()
        with github_requests.open_github(Request(url, data=data, headers=headers), timeout=8) as response:
            return json.load(response), response.headers.get("Link", "")

    def public_issue(self, raw):
        labels = {label["name"].casefold() for label in raw.get("labels", [])}
        body = MARKER.sub("", raw.get("body") or "", count=1)
        meta, body = governance.parse_proposal_marker(body)
        number = int(raw["number"])
        kind = meta.get("kind") if meta.get("kind") in KINDS else (
            "bug" if "bug" in labels else "feature" if "enhancement" in labels else "issue"
        )
        return {
            "number": number,
            "title": raw["title"],
            "body": body[:4000],
            "state": raw["state"],
            "kind": kind,
            "url": self.github + "/issues/" + str(number),
        }

    def list_issues(self, data):
        page = data.get("page", "1")
        if not isinstance(page, str) or not re.fullmatch(r"[1-9][0-9]{0,4}", page):
            raise ApiError(400, "Choose a valid feedback page.")
        with self.cache_lock:
            revision = self.cache_revision
            cached = self.cache.get(page)
            if cached and cached[0] > time.monotonic():
                return cached[1]
        result = {"github": self.github + "/issues", "canSubmit": bool(self.token), "ready": True,
                  "issues": [], "hasMore": False}
        try:
            raw, links = self.call_github({"state": "open", "sort": "created", "direction": "desc",
                                           "per_page": PAGE_SIZE, "page": page})
            result["issues"] = [self.public_issue(issue) for issue in raw
                                if issue["state"] == "open" and "pull_request" not in issue]
            result["hasMore"] = 'rel="next"' in links
        except HTTPError as error:
            if error.code != 404:
                raise ApiError(503, "GitHub feedback is temporarily unavailable. Try again.") from None
            result.update(ready=False, canSubmit=False)
        except (URLError, TimeoutError, ValueError):
            raise ApiError(503, "GitHub feedback is temporarily unavailable. Try again.") from None
        with self.cache_lock:
            if len(self.cache) >= 32:
                self.cache.clear()
            if self.cache_revision == revision:
                self.cache[page] = (time.monotonic() + CACHE_SECONDS, result)
        return result

    def reserve(self, visitor, submission):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute("SELECT * FROM feedback_submissions WHERE id = ?", (submission,)).fetchone()
            if previous:
                if previous["visitor"] != visitor:
                    raise ApiError(409, "This submission belongs to another browser session.")
                return False, previous["created"], previous["issue"]
            now = int(time.time())
            counts = db.execute("""
                SELECT COUNT(*) AS total, COUNT(CASE WHEN visitor = ? THEN 1 END) AS own
                FROM feedback_submissions WHERE created >= ?
            """, (visitor, now - 3600)).fetchone()
            if counts["own"] >= 8 or counts["total"] >= 45:
                raise ApiError(429, "The feedback submission limit has been reached. Try again later.")
            db.execute("INSERT INTO feedback_submissions VALUES (?, ?, ?, NULL)", (submission, visitor, now))
            return True, now, None

    def save_issue(self, submission, raw):
        issue = self.public_issue(raw)
        with closing(self.connect()) as db, db:
            db.execute("UPDATE feedback_submissions SET issue = ? WHERE id = ?", (json.dumps(issue), submission))
        with self.cache_lock:
            self.cache_revision += 1
            self.cache.clear()
        return {"issue": issue}

    def reconcile(self, submission, created):
        since = datetime.fromtimestamp(created - 1, tz=timezone.utc).isoformat()
        for page in range(1, 6):
            raw, links = self.call_github({"state": "all", "sort": "updated", "direction": "asc",
                                           "since": since, "per_page": 100, "page": page})
            marker = "<!-- one-step-feedback:" + submission + " -->"
            for issue in raw:
                if "pull_request" not in issue and (issue.get("body") or "").startswith(marker):
                    return self.save_issue(submission, issue)
            if 'rel="next"' not in links:
                break
        raise ApiError(503, "GitHub has not confirmed this submission. Try again to check its status.")

    def submit(self, visitor, data, *, requester_name="", governance_service=None):
        if not self.token:
            raise ApiError(503, "Direct submission is unavailable until GitHub feedback is configured.")
        if not self.list_issues({"page": "1"})["ready"]:
            raise ApiError(503, "Direct submission is unavailable until GitHub feedback is configured.")
        kind = data.get("kind")
        if not isinstance(kind, str) or kind not in KINDS:
            raise ApiError(400, "Choose a bug report, feature request, or other change.")
        privacy = data.get("privacy", "both")
        if not isinstance(privacy, str) or privacy not in governance.PRIVACY_OPTIONS:
            raise ApiError(400, "Choose a valid privacy display option.")
        ai_name = (data.get("aiName") or "").strip()[:60] if isinstance(data.get("aiName"), str) else ""
        title = text(data, "title", 120)
        body = text(data, "details", 4000)
        submission = text(data, "submission", 36).lower()
        if not re.fullmatch(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", submission):
            raise ApiError(400, "The submission identifier is invalid.")

        if not self.submit_lock.acquire(timeout=2):
            raise ApiError(429, "Another report is being submitted. Try again in a moment.")
        try:
            fresh, created, existing = self.reserve(visitor, submission)
            if existing:
                return {"issue": json.loads(existing)}
            if not fresh:
                try:
                    return self.reconcile(submission, created)
                except (URLError, TimeoutError, ValueError):
                    raise ApiError(503, "GitHub has not confirmed this submission. Try again to check its status.") from None
            try:
                proposal_marker = governance.format_proposal_marker(
                    privacy,
                    requester_name=requester_name,
                    ai_name=ai_name,
                    kind=kind,
                )
                issue_payload = {
                    "title": title,
                    "body": "<!-- one-step-feedback:" + submission + " -->\n\n" + proposal_marker + "\n\n" + body,
                }
                if KINDS[kind]:
                    issue_payload["labels"] = KINDS[kind]
                raw, _ = self.call_github(issue=issue_payload)
                saved = self.save_issue(submission, raw)
                if governance_service is not None:
                    try:
                        with closing(self.connect()) as db:
                            governance_service.register_feedback_proposal(
                                db,
                                issue_number=saved["issue"]["number"],
                                title=saved["issue"]["title"],
                                summary=saved["issue"]["body"],
                                kind=kind,
                                requester_name=requester_name,
                                ai_name=ai_name,
                                privacy=privacy,
                                github_url=saved["issue"]["url"],
                            )
                    except sqlite3.Error:
                        pass
                return saved
            except HTTPError as error:
                if 400 <= error.code < 500:
                    with closing(self.connect()) as db, db:
                        db.execute("DELETE FROM feedback_submissions WHERE id = ?", (submission,))
                    if error.code in (401, 403, 404):
                        raise ApiError(503, "The site cannot submit to GitHub yet. Try again later.") from None
                    if error.code == 422:
                        raise ApiError(400, "GitHub did not accept those details. Revise your report and try again.") from None
                raise ApiError(503, "GitHub could not confirm the submission. Try again to check its status.") from None
            except (URLError, TimeoutError, ValueError):
                raise ApiError(503, "GitHub could not confirm the submission. Try again to check its status.") from None
        finally:
            self.submit_lock.release()
