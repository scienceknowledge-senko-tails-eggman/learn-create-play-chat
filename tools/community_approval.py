"""Community approval check for AI-made pull requests.

What it does: Sets a "Community approval" commit status on each open PR. A PR made with
an AI agent passes only after the community approves it in the Town Square: 10 approvals,
or, after 7 days, most of at least 3 voters (one GitHub account, one vote). The community
comes first. The owner is a backup: a backup approval passes only while nobody in the
community has rejected the change, and the owner can pause a change for safety. Other PRs
pass right away.
Branch: main (runs from .github/workflows/community-approval.yml)
Connects to: community/governance.py (AI names), /api/governance (live votes)

Safety: it only reads PR data through the GitHub API. It never runs code from a PR.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "community"))
from governance import AI_PATTERNS, parse_proposal_marker, without_comments  # noqa: E402

API = "https://api.github.com"
STATUS_CONTEXT = "Community approval"
VOTES_URL = "https://learn-create-play-chat.vercel.app/#votes"
WAITING_RULE = "needs 10 community approvals in Votes, or most of 3+ voters after 7 days."
# Lines that name the tool that wrote a change. Only these are searched, so a normal
# word like "cursor" in a title never marks a PR as AI-made. The line may start with a bullet
# or an emoji, like "- Made by: Claude Code" or "🤖 Generated with Claude Code".
AI_CREDIT_LINE = re.compile(r"^[^\w\n]*(co-authored-by:|generated (?:with|by)|made (?:with|by)|assisted-by:|written by|ai:)(.*)$",
                            re.IGNORECASE | re.MULTILINE)
AI_BOT_LOGINS = ("copilot", "devin-ai", "gemini-code-assist", "codex", "claude", "cursor", "jules", "sweep-ai")
AI_EMAIL_PARTS = ("noreply@anthropic.com", "+claude@users.noreply.github.com", "copilot", "openai.com", "cursor")


def find_ai_name(text):
    """Return the AI tool named in `text`, or an empty string."""
    folded = text.casefold()
    for display, needles in AI_PATTERNS:
        if any(needle in folded for needle in needles):
            return display
    return ""


def detect_ai(pull, commits):
    """Return the AI tool that helped make this PR, or an empty string."""
    body = pull.get("body") or ""
    marker, _ = parse_proposal_marker(body)
    if marker.get("ai"):
        return str(marker["ai"])[:60]
    if any(label.get("name", "").casefold() in ("ai", "ai-made", "ai-generated") for label in pull.get("labels", [])):
        return "AI assistant"
    author = (pull.get("user") or {}).get("login", "").casefold()
    if any(part in author for part in AI_BOT_LOGINS):
        return find_ai_name(author) or "AI assistant"

    # The hint in the PR template names AI tools too, so comments do not count.
    credits = [match.group(2) for match in AI_CREDIT_LINE.finditer(without_comments(body))]
    for commit in commits:
        details = commit.get("commit", {})
        credits.extend(match.group(2) for match in AI_CREDIT_LINE.finditer(details.get("message", "")))
        for person in (details.get("author") or {}, details.get("committer") or {}):
            email = (person.get("email") or "").casefold()
            if any(part in email for part in AI_EMAIL_PARTS):
                credits.append(f"{person.get('name', '')} {email}")
        for account in (commit.get("author") or {}, commit.get("committer") or {}):
            login = (account.get("login") or "").casefold()
            if any(part in login for part in AI_BOT_LOGINS):
                credits.append(login)
    for credit in credits:
        name = find_ai_name(credit)
        if name:
            return name
    return ""


def parse_time(value):
    """Turn a GitHub time string or a Unix timestamp into seconds."""
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()


def changed_since_approval(proposal, approved_at, last_commit_time, current_commit):
    """True when the PR is no longer at the version that was approved."""
    approved_commit = proposal.get("approvedHeadSha")
    if approved_commit and current_commit:
        return approved_commit != current_commit
    # Votes did not save the version, so only the time is left. The author of a commit can choose its time.
    return approved_at is not None and last_commit_time is not None and last_commit_time > approved_at


def decide(ai_name, proposal, last_commit_time, same_changes=False, current_commit=None):
    """Return (state, description) for the commit status. States: success, pending, failure.

    same_changes is True when the PR changes exactly the same files in exactly the same way
    as the approved version, so newer commits only brought in main. The approval then stays.
    """
    if not ai_name:
        return "success", "Not an AI-made change."
    if proposal is None:
        return "pending", f"{ai_name} change: waiting for it to appear in Votes."
    if proposal.get("ownerDecision") == "paused":
        reason = proposal.get("pauseReason") or "no reason given"
        return "failure", f"Paused for safety: {reason}"
    final = proposal.get("finalOutcome")
    if final == "denied":
        return "failure", "The community voted no."
    if final == "approved":
        if changed_since_approval(proposal, parse_time(proposal.get("finalizedAt")), last_commit_time, current_commit):
            if same_changes:
                return "success", "Approved by the community vote. Only main was brought in since."
            return "pending", "New commits came after the community vote. A new approval is needed."
        return "success", "Approved by the community vote."
    if proposal.get("ownerDecision") == "backup":
        if int(proposal.get("rejections") or 0) > 0:
            return "pending", f"A community rejection cancelled the owner backup approval. {ai_name} change: {WAITING_RULE}"
        if changed_since_approval(proposal, parse_time(proposal.get("ownerDecidedAt")), last_commit_time, current_commit):
            if same_changes:
                return "success", "Owner backup approval, no community objections. Only main was brought in since."
            return "pending", "New commits came after the owner backup approval. A new approval is needed."
        return "success", "Owner backup approval, no community objections."
    return "pending", f"{ai_name} change: {WAITING_RULE}"


def call(method, url, token=None, payload=None):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "learn-create-play-chat-community-approval"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if payload is not None:
        data = json.dumps(payload).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read() or b"null")


PAGE_SIZE = 100


def call_every_page(url, token):
    """Read a whole GitHub list, 100 items at a time."""
    items = []
    page = 1
    while True:
        found = call("GET", f"{url}{'&' if '?' in url else '?'}per_page={PAGE_SIZE}&page={page}", token)
        items.extend(found)
        if len(found) < PAGE_SIZE:
            return items
        page += 1


def load_proposals(site):
    """Return {pr number: proposal}. Returns None when the live votes cannot be read."""
    try:
        feed = call("GET", f"{site.rstrip('/')}/api/governance?sync=1")
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    return {
        int(item["githubNumber"]): item
        for item in feed.get("proposals", [])
        if item.get("githubKind") == "pr" and item.get("githubNumber")
    }


# GitHub lists at most 300 files in a compare. A bigger change is never treated as the same.
COMPARE_FILE_LIMIT = 300


def change_fingerprint(repository, token, base, head):
    """Describe what a PR version changes compared with base, or None when it cannot be told.

    Each changed file is listed with its name, its old name, how it changed, and the exact
    content it ends with. Two versions match only if every file ends up identical.
    """
    try:
        compare = call("GET", f"{API}/repos/{repository}/compare/{base}...{head}", token)
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    files = (compare or {}).get("files")
    if not isinstance(files, list) or len(files) >= COMPARE_FILE_LIMIT:
        return None
    return sorted(
        (item.get("filename"), item.get("previous_filename"), item.get("status"), item.get("sha"))
        for item in files
    )


def has_same_changes(repository, token, pull, proposal):
    """True when the PR now changes exactly what the approved version changed."""
    approved = (proposal or {}).get("approvedHeadSha")
    current = pull["head"]["sha"]
    if not approved or approved == current:
        return False
    base = pull["base"]["ref"]
    before = change_fingerprint(repository, token, base, approved)
    return before is not None and before == change_fingerprint(repository, token, base, current)


def check_pull(repository, token, pull, proposals, dry_run):
    commits = call_every_page(f"{API}/repos/{repository}/pulls/{pull['number']}/commits", token)
    ai_name = detect_ai(pull, commits)
    commit_times = [parse_time((commit.get("commit", {}).get("committer") or {}).get("date")) for commit in commits]
    last_commit_time = max((time for time in commit_times if time is not None), default=None)
    if ai_name and proposals is None:
        state, description = "pending", "Could not read the live votes. Will check again soon."
    else:
        proposal = (proposals or {}).get(pull["number"])
        current_commit = pull["head"]["sha"]
        state, description = decide(ai_name, proposal, last_commit_time, current_commit=current_commit)
        if state == "pending" and description.startswith("New commits came after"):
            same = has_same_changes(repository, token, pull, proposal)
            state, description = decide(ai_name, proposal, last_commit_time, same_changes=same, current_commit=current_commit)
    print(f"PR #{pull['number']}: {state} - {description}")
    if not dry_run:
        call("POST", f"{API}/repos/{repository}/statuses/{pull['head']['sha']}", token, {
            "state": state,
            "context": STATUS_CONTEXT,
            "description": description[:140],
            "target_url": VOTES_URL,
        })


def main():
    parser = argparse.ArgumentParser(description="Set the Community approval status on open PRs.")
    parser.add_argument("--pull", type=int, help="only check this PR number")
    parser.add_argument("--dry-run", action="store_true", help="print results without setting statuses")
    options = parser.parse_args()
    token = os.environ["GITHUB_TOKEN"]
    repository = os.environ["GITHUB_REPOSITORY"]
    # A fork sets the SITE_URL Actions variable so its check reads its own Town Square.
    site = os.environ.get("SITE_URL") or "https://learn-create-play-chat.vercel.app"

    if options.pull:
        pulls = [call("GET", f"{API}/repos/{repository}/pulls/{options.pull}", token)]
    else:
        pulls = call_every_page(f"{API}/repos/{repository}/pulls?state=open", token)
    proposals = load_proposals(site)
    failed = False
    for pull in pulls:
        # A PR named with --pull is checked even after it merges, so an approval given in
        # Votes after the merge still clears a status that was left pending.
        if pull.get("state") == "open" or options.pull:
            try:
                check_pull(repository, token, pull, proposals, options.dry_run)
            except (urllib.error.URLError, TimeoutError, ValueError) as error:
                # One PR that cannot be checked must not stop the others. Without a status it cannot merge.
                failed = True
                print(f"PR #{pull['number']}: could not be checked - {error}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
