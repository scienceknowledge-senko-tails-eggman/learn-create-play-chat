"""Town Square: the community hub on the homepage, built around Votes.

What it does: ideas people can support, comments on each vote, a community roadmap,
volunteer stewards, and the list of community-run versions of the site (realities).
Reading is open to everyone. Writing needs a GitHub sign-in, so one person counts once.
Branch: main (Home pillar)
Connects to: community/governance.py (votes), community/realities.json, pillars/home/town-square.js
"""
import json
from pathlib import Path
import time
from urllib.parse import urlsplit

from api_validation import ApiError, text
from identity import github_linked
import governance
import people

SCHEMA = """
CREATE TABLE IF NOT EXISTS square_ideas (
    id INTEGER PRIMARY KEY, author TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    author_label TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
    proposal_id TEXT, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS square_ideas_recent ON square_ideas (created DESC);
CREATE TABLE IF NOT EXISTS square_idea_supports (
    idea INTEGER NOT NULL REFERENCES square_ideas(id) ON DELETE CASCADE,
    supporter TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    created INTEGER NOT NULL, PRIMARY KEY (idea, supporter)
);
CREATE TABLE IF NOT EXISTS square_comments (
    id INTEGER PRIMARY KEY, proposal TEXT NOT NULL REFERENCES governance_proposals(id) ON DELETE CASCADE,
    author TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, author_label TEXT NOT NULL,
    body TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS square_comments_proposal ON square_comments (proposal, id);
CREATE INDEX IF NOT EXISTS square_comments_author ON square_comments (author, created);
CREATE TABLE IF NOT EXISTS square_stewards (
    user TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE, label TEXT NOT NULL,
    roles TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS square_moderator_approvals (
    steward TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    approver TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    by_owner INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (steward, approver)
);
"""

# An idea with this many supporters becomes a proposal in Votes automatically.
SUPPORTS_TO_PROPOSE = 5
# Moderators can remove other people's posts, and moderators and security stewards can put a vote on hold.
# So the owner or this many people must approve them first.
TRUSTED_ROLES = frozenset({"moderation", "security"})
APPROVALS_TO_MODERATE = governance.VOTE_THRESHOLD
IDEAS_PER_DAY = 5
COMMENTS_PER_MINUTE = 6
PAGE = 30
STEWARD_ROLES = {
    "moderation": "Reads reports and hides posts that break the Code of Conduct",
    "accessibility": "Answers accessibility reports and checks pages with assistive tools",
    "security": "Helps check security reports and safe settings",
    "reviews": "Reviews pull requests and explains them in plain words",
    "welcome": "Greets new people and helps them find their way",
}
REALITIES_FILE = Path(__file__).resolve().parent / "realities.json"


def load_realities():
    """Read the community-run versions of the site. Only https links are kept."""
    try:
        entries = json.loads(REALITIES_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    realities = []
    for entry in entries if isinstance(entries, list) else ():
        if not isinstance(entry, dict):
            continue
        address = str(entry.get("url", ""))
        repository = str(entry.get("repository", ""))
        if urlsplit(address).scheme != "https" or urlsplit(repository).hostname != "github.com":
            continue
        realities.append({
            "name": str(entry.get("name", ""))[:60],
            "url": address,
            "repository": repository,
            "summary": str(entry.get("summary", ""))[:200],
            "host": str(entry.get("host", ""))[:40],
        })
    return realities


def require_github(db, user):
    if not user or not github_linked(db, user):
        raise ApiError(403, "Sign in with GitHub on the Account page to take part. One GitHub account, one voice.")


def author_label(db, user):
    profile = people.profile(db, user)
    return ("@" + profile["handle"]) if profile.get("handle") else (profile.get("name") or "Community member")


def steward_roles(db, user):
    if not user:
        return []
    row = db.execute("SELECT roles FROM square_stewards WHERE user = ?", (user,)).fetchone()
    return row["roles"].split(",") if row else []


def steward_note(db, user):
    row = db.execute("SELECT note FROM square_stewards WHERE user = ?", (user,)).fetchone()
    return row["note"] if row else ""


def is_owner(db, user):
    return governance.Governance(None).is_owner(db, user)


def enough_approvals(approvals, by_owner):
    return bool(by_owner) or approvals >= APPROVALS_TO_MODERATE


def is_approved(db, user):
    row = db.execute("SELECT COUNT(*) AS approvals, MAX(by_owner) AS by_owner FROM square_moderator_approvals "
                     "WHERE steward = ?", (user,)).fetchone()
    return enough_approvals(row["approvals"], row["by_owner"])


def can_moderate(db, user, roles=None):
    return "moderation" in (steward_roles(db, user) if roles is None else roles) and is_approved(db, user)


def can_hold_votes(db, user):
    """Approved moderation and security stewards can put a vote on hold when it looks abused."""
    return bool(TRUSTED_ROLES.intersection(steward_roles(db, user))) and is_approved(db, user)


def vote_counts(db, proposals):
    """Approvals and rejections for visible proposals, counting GitHub-signed-in voters only."""
    identifiers = [row["id"] for row in proposals]
    if not identifiers:
        return {}
    placeholders = ", ".join("?" for identifier in identifiers)
    rows = db.execute("""
        SELECT proposal_id,
            SUM(CASE WHEN vote = 'approve' THEN 1 ELSE 0 END) AS approvals,
            SUM(CASE WHEN vote = 'reject' THEN 1 ELSE 0 END) AS rejections
        FROM governance_votes WHERE proposal_id IN (""" + placeholders + """) AND """ + governance.GITHUB_VOTER + """
        GROUP BY proposal_id
    """, tuple(identifiers)).fetchall()
    return {row["proposal_id"]: (int(row["approvals"] or 0), int(row["rejections"] or 0)) for row in rows}


def roadmap(db, ideas=None):
    """Now, Next, Later, and Done lists, built only from votes and ideas."""
    if ideas is None:
        ideas = list_ideas(db, None)
    proposals = db.execute("""
        SELECT id, title, github_url, github_state, deploy_state, owner_decision,
            pending_outcome, final_outcome, finalized_at, updated
        FROM governance_proposals ORDER BY updated DESC LIMIT 200
    """).fetchall()

    counts = vote_counts(db, proposals)

    def card(row):
        approvals, rejections = counts.get(row["id"], (0, 0))
        link = row["github_url"] if urlsplit(row["github_url"] or "").hostname == "github.com" else None
        return {"id": row["id"], "title": row["title"], "url": link,
                "approvals": approvals, "rejections": rejections}

    now_list, next_list, done_list = [], [], []
    for row in proposals:
        live = row["github_state"] == "merged" and row["deploy_state"] == "live"
        if row["final_outcome"] == "approved" and live:
            done_list.append(card(row))
        elif row["final_outcome"] == "approved" or row["pending_outcome"] == "approved":
            now_list.append(card(row))
        elif row["final_outcome"] is None and row["github_state"] == "open" and row["owner_decision"] != "paused":
            next_list.append(card(row))
    next_list.sort(key=lambda item: (item["rejections"] - item["approvals"], item["title"]))
    later_list = [
        {"id": idea["id"], "title": idea["title"], "supports": idea["supports"]}
        for idea in ideas if not idea["proposalId"]
    ][:6]
    return {"now": now_list[:6], "next": next_list[:6], "later": later_list, "done": done_list[:6]}


def list_ideas(db, user, roles=None):
    moderator = can_moderate(db, user, roles)
    rows = db.execute("""
        SELECT square_ideas.*, COUNT(square_idea_supports.supporter) AS supports,
            MAX(square_idea_supports.supporter = ?) AS mine
        FROM square_ideas LEFT JOIN square_idea_supports ON square_idea_supports.idea = square_ideas.id
        GROUP BY square_ideas.id
        ORDER BY (square_ideas.proposal_id IS NOT NULL), supports DESC, square_ideas.id DESC
        LIMIT ?
    """, (user or "", PAGE)).fetchall()
    return [{
        "id": row["id"], "title": row["title"], "body": row["body"], "authorLabel": row["author_label"],
        "supports": int(row["supports"]), "mySupport": bool(row["mine"]), "proposalId": row["proposal_id"],
        "created": row["created"], "removable": moderator or (user is not None and row["author"] == user),
    } for row in rows]


def list_stewards(db, user, may_approve=None):
    """Everyone who volunteers. Never includes the session id, because that is private."""
    rows = db.execute("""
        SELECT square_stewards.*, accounts.handle, COUNT(approval.approver) AS approvals,
            MAX(approval.by_owner) AS by_owner, MAX(approval.approver = ?) AS mine
        FROM square_stewards LEFT JOIN accounts ON accounts.user = square_stewards.user
            LEFT JOIN square_moderator_approvals approval ON approval.steward = square_stewards.user
        GROUP BY square_stewards.user ORDER BY square_stewards.created
    """, (user or "",)).fetchall()
    if may_approve is None:
        may_approve = github_linked(db, user)
    owner = may_approve and is_owner(db, user)
    stewards = []
    for row in rows:
        roles = row["roles"].split(",")
        steward = {"label": "@" + row["handle"] if row["handle"] else row["label"], "roles": roles,
                   "note": row["note"], "since": row["created"]}
        if TRUSTED_ROLES.intersection(roles):
            steward["moderator"] = {
                "handle": row["handle"], "approved": enough_approvals(row["approvals"], row["by_owner"]),
                "approvals": row["approvals"], "needed": APPROVALS_TO_MODERATE, "mine": bool(row["mine"]),
                "canApprove": may_approve and bool(row["handle"]) and (owner or row["user"] != user),
            }
        stewards.append(steward)
    return stewards


def overview(db, user, data):
    # Each question is a trip to the database, so ask once and share the answers.
    has_github = bool(user) and github_linked(db, user)
    roles = steward_roles(db, user)
    ideas = list_ideas(db, user, roles)
    return {
        "ideas": ideas,
        "roadmap": roadmap(db, ideas),
        "stewards": list_stewards(db, user, has_github),
        "roles": STEWARD_ROLES,
        "realities": load_realities(),
        "supportsToPropose": SUPPORTS_TO_PROPOSE,
        "me": {
            "github": has_github,
            "roles": roles,
            "note": steward_note(db, user) if roles else "",
        },
    }


def add_idea(db, user, data):
    require_github(db, user)
    title = text(data, "title", 120)
    body = text(data, "body", 1000)
    now = int(time.time())
    recent = db.execute("SELECT COUNT(*) FROM square_ideas WHERE author = ? AND created > ?",
                        (user, now - 86400)).fetchone()[0]
    if recent >= IDEAS_PER_DAY:
        raise ApiError(429, f"You can share {IDEAS_PER_DAY} ideas a day. Try again tomorrow.")
    db.execute("INSERT INTO square_ideas (author, author_label, title, body, created) VALUES (?, ?, ?, ?, ?)",
               (user, author_label(db, user), title, body, now))
    return {"ideas": list_ideas(db, user)}


def idea_id(data):
    try:
        value = int(data.get("idea"))
    except (TypeError, ValueError):
        raise ApiError(400, "Choose an idea.") from None
    return value


def support_idea(db, user, data):
    require_github(db, user)
    identifier = idea_id(data)
    idea = db.execute("SELECT * FROM square_ideas WHERE id = ?", (identifier,)).fetchone()
    if not idea:
        raise ApiError(404, "That idea was not found.")
    if data.get("support") is False:
        db.execute("DELETE FROM square_idea_supports WHERE idea = ? AND supporter = ?", (identifier, user))
        return {"ideas": list_ideas(db, user)}
    db.execute("INSERT OR IGNORE INTO square_idea_supports VALUES (?, ?, ?)", (identifier, user, int(time.time())))
    supports = db.execute("SELECT COUNT(*) FROM square_idea_supports WHERE idea = ?", (identifier,)).fetchone()[0]
    if supports >= SUPPORTS_TO_PROPOSE and not idea["proposal_id"]:
        proposal_id = f"idea-{identifier}"
        governance.insert_local_proposal(
            db, proposal_id, title=idea["title"], summary=idea["body"], kind="feature",
            requester=idea["author_label"].removeprefix("@"), ai_name=None, privacy="user",
            detail=f"Idea reached {SUPPORTS_TO_PROPOSE} supporters in the Town Square",
        )
        db.execute("UPDATE square_ideas SET proposal_id = ? WHERE id = ?", (proposal_id, identifier))
    return {"ideas": list_ideas(db, user)}


def remove_idea(db, user, data):
    require_github(db, user)
    identifier = idea_id(data)
    removed = db.execute("DELETE FROM square_ideas WHERE id = ? AND (author = ? OR ?)",
                         (identifier, user, can_moderate(db, user))).rowcount
    if not removed:
        raise ApiError(404, "That idea was not found or is not yours.")
    return {"ideas": list_ideas(db, user)}


def proposal_id(db, data):
    identifier = text(data, "proposal", 80)
    if not db.execute("SELECT 1 FROM governance_proposals WHERE id = ?", (identifier,)).fetchone():
        raise ApiError(404, "That vote was not found.")
    return identifier


def read_comments(db, user, data):
    identifier = proposal_id(db, data)
    moderator = can_moderate(db, user)
    rows = db.execute("""
        SELECT * FROM (SELECT * FROM square_comments WHERE proposal = ? ORDER BY id DESC LIMIT ?)
        ORDER BY id
    """, (identifier, PAGE)).fetchall()
    return {"comments": [{
        "id": row["id"], "authorLabel": row["author_label"], "body": row["body"], "created": row["created"],
        "removable": moderator or (user is not None and row["author"] == user),
    } for row in rows]}


def add_comment(db, user, data):
    require_github(db, user)
    identifier = proposal_id(db, data)
    body = text(data, "body", 1000)
    now = int(time.time())
    recent = db.execute("SELECT COUNT(*) FROM square_comments WHERE author = ? AND created > ?",
                        (user, now - 60)).fetchone()[0]
    if recent >= COMMENTS_PER_MINUTE:
        raise ApiError(429, "Please wait a minute before commenting again.")
    db.execute("INSERT INTO square_comments (proposal, author, author_label, body, created) VALUES (?, ?, ?, ?, ?)",
               (identifier, user, author_label(db, user), body, now))
    return read_comments(db, user, {"proposal": identifier})


def remove_comment(db, user, data):
    require_github(db, user)
    try:
        identifier = int(data.get("comment"))
    except (TypeError, ValueError):
        raise ApiError(400, "Choose a comment.") from None
    row = db.execute("SELECT proposal FROM square_comments WHERE id = ? AND (author = ? OR ?)",
                     (identifier, user, can_moderate(db, user))).fetchone()
    if not row:
        raise ApiError(404, "That comment was not found or is not yours.")
    db.execute("DELETE FROM square_comments WHERE id = ?", (identifier,))
    return read_comments(db, user, {"proposal": row["proposal"]})


def join_stewards(db, user, data):
    require_github(db, user)
    roles = data.get("roles")
    if not isinstance(roles, list) or not roles or any(role not in STEWARD_ROLES for role in roles):
        raise ApiError(400, "Choose at least one steward role.")
    trusted_before = TRUSTED_ROLES.intersection(steward_roles(db, user))
    # Changing only the roles keeps the note that was saved before.
    note = str(data.get("note") or "").strip()[:200] if "note" in data else steward_note(db, user)
    db.execute("""
        INSERT INTO square_stewards (user, label, roles, note, created) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user) DO UPDATE SET label = excluded.label, roles = excluded.roles, note = excluded.note
    """, (user, author_label(db, user), ",".join(sorted(set(roles))), note, int(time.time())))
    trusted_now = TRUSTED_ROLES.intersection(roles)
    if not trusted_now or trusted_now - trusted_before:
        # People approved the roles they saw. A new trusted role needs a new approval.
        forget_approvals(db, user)
    return {"stewards": list_stewards(db, user), "roles": steward_roles(db, user)}


def leave_stewards(db, user, data):
    db.execute("DELETE FROM square_stewards WHERE user = ?", (user,))
    forget_approvals(db, user)
    return {"stewards": list_stewards(db, user), "roles": []}


def forget_approvals(db, steward):
    """Someone who stops, or asks for another trusted role, needs new approvals."""
    db.execute("DELETE FROM square_moderator_approvals WHERE steward = ?", (steward,))


def approve_moderator(db, user, data):
    require_github(db, user)
    account = db.execute("SELECT user FROM accounts WHERE handle = ?", (text(data, "handle", 80),)).fetchone()
    if not account or not TRUSTED_ROLES.intersection(steward_roles(db, account["user"])):
        raise ApiError(404, "That person is not asking to be a moderator.")
    steward = account["user"]
    if data.get("approve") is False:
        db.execute("DELETE FROM square_moderator_approvals WHERE steward = ? AND approver = ?", (steward, user))
        return {"stewards": list_stewards(db, user)}
    owner = is_owner(db, user)
    if steward == user and not owner:
        raise ApiError(403, "You cannot approve yourself.")
    governance.Governance(None).require_voter(db, user, int(time.time()))
    db.execute("INSERT OR IGNORE INTO square_moderator_approvals VALUES (?, ?, ?, ?)",
               (steward, user, int(owner), int(time.time())))
    return {"stewards": list_stewards(db, user)}


PUBLIC_ROUTES = frozenset({"/api/square", "/api/square/comments"})
GET_ROUTES = {
    "/api/square": overview,
    "/api/square/comments": read_comments,
}
POST_ROUTES = {
    "/api/square/ideas": add_idea,
    "/api/square/ideas/support": support_idea,
    "/api/square/ideas/remove": remove_idea,
    "/api/square/comments": add_comment,
    "/api/square/comments/remove": remove_comment,
    "/api/square/stewards": join_stewards,
    "/api/square/stewards/leave": leave_stewards,
    "/api/square/stewards/approve": approve_moderator,
}
