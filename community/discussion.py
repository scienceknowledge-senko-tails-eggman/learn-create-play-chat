"""
Learn Pillar — Comments
What it does: Saves and shows public comments on shared posts and built-in lessons.
Branch: pillar/learn (merges to main)
Connects to: uploads.py, pillars/learn/discussion.js
"""
import json
from pathlib import Path
import time

from api_validation import ApiError
from uploads import checked_text, get_entry

SCHEMA = """
CREATE TABLE IF NOT EXISTS learning_comments (
    id INTEGER PRIMARY KEY, entry TEXT REFERENCES learning_entries(id) ON DELETE CASCADE,
    lesson TEXT, author TEXT NOT NULL REFERENCES sessions(id), body TEXT NOT NULL,
    created INTEGER NOT NULL, CHECK ((entry IS NULL) != (lesson IS NULL))
);
CREATE INDEX IF NOT EXISTS comment_entry ON learning_comments (entry, id);
CREATE INDEX IF NOT EXISTS comment_lesson ON learning_comments (lesson, id);
CREATE INDEX IF NOT EXISTS comment_author ON learning_comments (author, created);
"""
LESSONS = frozenset(item["id"] for item in json.loads(
    (Path(__file__).resolve().parents[1] / "pillars" / "learn" / "lessons.json").read_text()
))
PAGE = 25


def target(db, user, data):
    if "entry" in data:
        identifier = checked_text(data, "entry", 80)
        entry = get_entry(db, user, identifier)
        if not entry["public"]:
            raise ApiError(404, "Comments are available on public entries.")
        return "entry", identifier, entry["owner"] == user
    identifier = checked_text(data, "lesson", 80)
    if identifier not in LESSONS:
        raise ApiError(404, "This lesson is unavailable.")
    return "lesson", identifier, False


def read_comments(db, user, data):
    field, identifier, owner = target(db, user, data)
    try:
        before = int(data.get("before", 2**63 - 1))
        if not 0 < before < 2**63:
            raise ValueError
    except (ValueError, TypeError, OverflowError):
        raise ApiError(400, "This comment page is unavailable.") from None
    rows = db.execute(f"""
        SELECT c.id, c.body, c.created, s.name, (c.author = ? OR ?) AS removable
        FROM learning_comments c JOIN sessions s ON c.author = s.id
        WHERE c.{field} = ? AND c.id < ? ORDER BY c.id DESC LIMIT ?
    """, (user, owner, identifier, before, PAGE + 1)).fetchall()
    return {"comments": [dict(row) for row in rows[:PAGE]],
            "nextBefore": rows[PAGE - 1]["id"] if len(rows) > PAGE else None}


def add_comment(db, user, data):
    field, identifier, _ = target(db, user, data)
    body = checked_text(data, "body", 1500)
    now = int(time.time() * 1000)
    recent = db.execute(
        "SELECT COUNT(*) FROM learning_comments WHERE author = ? AND created > ?", (user, now - 60000)
    ).fetchone()[0]
    if recent >= 12:
        raise ApiError(429, "Give others a moment before adding another comment.")
    db.execute(f"INSERT INTO learning_comments ({field}, author, body, created) VALUES (?, ?, ?, ?)",
               (identifier, user, body, now))
    return read_comments(db, user, data)


def remove_comment(db, user, data):
    field, identifier, owner = target(db, user, data)
    comment = data.get("comment")
    if type(comment) is not int or not 0 < comment < 2**63:
        raise ApiError(400, "This comment is unavailable.")
    removed = db.execute(
        f"DELETE FROM learning_comments WHERE id = ? AND {field} = ? AND (author = ? OR ?)",
        (comment, identifier, user, owner)
    ).rowcount
    if not removed:
        raise ApiError(404, "This comment is unavailable.")
    return {"removed": True}


GET_ROUTES = {"/api/comments": read_comments}
POST_ROUTES = {"/api/comments/add": add_comment, "/api/comments/remove": remove_comment}
