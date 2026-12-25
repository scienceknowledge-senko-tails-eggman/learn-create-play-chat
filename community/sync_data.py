"""
Learn Pillar — Offline work
What it does: Saves edits made offline exactly once, and remembers finished lessons.
Branch: pillar/learn (merges to main)
Connects to: practice.py, study.py, pillars/shared/offline-sync.js
"""

import hashlib
import json
import re
from functools import lru_cache

from api_validation import ApiError
from practice import LIBRARY

SCHEMA = """
CREATE TABLE IF NOT EXISTS offline_receipts (
    user TEXT NOT NULL, operation TEXT NOT NULL, route TEXT NOT NULL, result TEXT NOT NULL,
    PRIMARY KEY (user, operation)
);
CREATE TABLE IF NOT EXISTS lesson_progress (
    user TEXT NOT NULL, lesson TEXT NOT NULL, format TEXT NOT NULL,
    PRIMARY KEY (user, lesson, format)
);
"""

WRITES = frozenset({
    "/api/study/create", "/api/study/items", "/api/study/update", "/api/study/draw",
    "/api/themes/save", "/api/uploads/save",
})

# How many answered edits we remember for each person.
KEPT_RECEIPTS = 200

UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def identifier(value):
    if not isinstance(value, str) or not UUID.fullmatch(value):
        raise ApiError(400, "The offline edit has an invalid identifier.")
    return value


def session_scope(user):
    return hashlib.sha256(("offline:" + user).encode()).hexdigest()


def run(db, user, route, action, data, operation, scope):
    if not operation or route not in WRITES:
        return action(db, user, data)
    if scope and scope != session_scope(user):
        raise ApiError(409, "This edit belongs to a different browser profile.")
    operation = identifier(operation)
    previous = db.execute("SELECT route, result FROM offline_receipts WHERE user = ? AND operation = ?",
                          (user, operation)).fetchone()
    if previous:
        if previous["route"] != route:
            raise ApiError(409, "This offline edit was already used.")
        return json.loads(previous["result"])
    result = action(db, user, data)
    db.execute("INSERT INTO offline_receipts VALUES (?, ?, ?, ?)", (user, operation, route, json.dumps(result)))
    # A browser only sends an edit again when it missed the last answers, so old receipts can go.
    db.execute("""
        DELETE FROM offline_receipts WHERE user = ? AND rowid <= (
            SELECT rowid FROM offline_receipts WHERE user = ? ORDER BY rowid DESC LIMIT 1 OFFSET ?)
    """, (user, user, KEPT_RECEIPTS))
    return result


@lru_cache(maxsize=1)
def lesson_ids():
    identifiers = set()
    for lesson in json.loads(LIBRARY.read_text(encoding="utf-8")):
        identifiers.add(lesson["id"])
        identifiers.update(f"{lesson['id']}:{level}" for level in lesson.get("levels", {}))
    return frozenset(identifiers)


def progress(db, user, data):
    completed = data.get("completed")
    formats = ("picture", "video", "activity")
    if (not isinstance(completed, list) or len(completed) > len(lesson_ids()) * len(formats)
            or any(not isinstance(pair, list) or len(pair) != 2 or not isinstance(pair[0], str)
                   or pair[0] not in lesson_ids() or pair[1] not in formats for pair in completed)):
        raise ApiError(400, "Invalid lesson progress.")
    db.executemany("INSERT OR IGNORE INTO lesson_progress VALUES (?, ?, ?)",
                   ((user, lesson, format_name) for lesson, format_name in completed))
    return {"completed": [[row["lesson"], row["format"]] for row in db.execute(
        "SELECT lesson, format FROM lesson_progress WHERE user = ?", (user,))]}
