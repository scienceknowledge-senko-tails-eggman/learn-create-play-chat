"""
Learn Pillar — Notebooks and whiteboards
What it does: Saves shared notebooks and whiteboards, who may open them, and every edit in order.
Branch: pillar/learn (merges to main)
Connects to: sync_data.py, server.py, pillars/learn/study.js
"""
import hashlib
import math
import json
import secrets
import time

from api_validation import ApiError, text
from sync_data import identifier

SCHEMA = """
CREATE TABLE IF NOT EXISTS study_docs (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS study_members (
    doc TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY (doc, user)
);
CREATE INDEX IF NOT EXISTS study_members_user ON study_members (user);
CREATE TABLE IF NOT EXISTS study_items (
    id TEXT PRIMARY KEY, doc TEXT NOT NULL, body TEXT NOT NULL, x REAL NOT NULL,
    y REAL NOT NULL, revision INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS study_items_doc ON study_items (doc);
CREATE TABLE IF NOT EXISTS study_marks (
    id TEXT PRIMARY KEY, doc TEXT NOT NULL, shape TEXT NOT NULL, color TEXT NOT NULL, points TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS study_marks_doc ON study_marks (doc);
CREATE TABLE IF NOT EXISTS study_invites (
    secret TEXT PRIMARY KEY, doc TEXT NOT NULL, expires INTEGER NOT NULL
);
"""


def hash_invite(token):
    return hashlib.sha256(token.encode()).hexdigest()


def access(db, user, data):
    doc = db.execute("""
        SELECT d.* FROM study_docs d JOIN study_members m ON m.doc = d.id
        WHERE d.id = ? AND m.user = ?
    """, (text(data, "doc", 80), user)).fetchone()
    if doc is None:
        raise ApiError(404, "This study space is unavailable.")
    return doc


def list_docs(db, user, data):
    return {"docs": [dict(row) for row in db.execute("""
        SELECT d.id, d.name, d.kind FROM study_docs d JOIN study_members m ON m.doc = d.id
        WHERE m.user = ? ORDER BY d.rowid DESC
    """, (user,))]}


def state(db, user, data):
    doc = access(db, user, data)
    items = db.execute("""
        SELECT id, body, x, y, revision FROM study_items WHERE doc = ? ORDER BY rowid
    """, (doc["id"],))
    people = db.execute("""
        SELECT s.name FROM study_members m JOIN sessions s ON s.id = m.user
        WHERE m.doc = ? ORDER BY m.rowid
    """, (doc["id"],))
    drawings = [{"id": mark["id"], "shape": mark["shape"], "color": mark["color"], "points": json.loads(mark["points"])}
                for mark in db.execute("SELECT id,shape,color,points FROM study_marks WHERE doc=? ORDER BY rowid", (doc["id"],))]
    return {
        "drawings": drawings, "doc": doc["id"], "name": doc["name"], "kind": doc["kind"], "owner": user == doc["owner"],
        "items": [dict(row) for row in items], "people": [row["name"] for row in people],
    }


def create(db, user, data):
    kind = data.get("kind")
    if kind not in ("notebook", "whiteboard"):
        raise ApiError(400, "Choose a notebook or whiteboard.")
    name = text(data, "name", 80)
    doc = identifier(data["newId"]) if "newId" in data else secrets.token_urlsafe(15)
    db.execute("INSERT INTO study_docs VALUES (?, ?, ?, ?)", (doc, user, name, kind))
    db.execute("INSERT INTO study_members VALUES (?, ?)", (doc, user))
    return state(db, user, {"doc": doc})


def invite(db, user, data):
    doc = access(db, user, data)
    if doc["owner"] != user:
        raise ApiError(403, "Only the owner can invite editors.")
    token = secrets.token_urlsafe(24)
    now = int(time.time())
    db.execute("DELETE FROM study_invites WHERE expires <= ?", (now,))
    db.execute("INSERT INTO study_invites VALUES (?, ?, ?)", (hash_invite(token), doc["id"], now + 86400))
    return {"invite": token}


def join(db, user, data):
    secret = hash_invite(text(data, "invite", 100))
    invite_row = db.execute("SELECT doc FROM study_invites WHERE secret = ? AND expires > ?",
                            (secret, int(time.time()))).fetchone()
    if invite_row is None:
        raise ApiError(404, "This invitation has expired or has already been used.")
    doc = invite_row["doc"]
    added = db.execute("INSERT OR IGNORE INTO study_members VALUES (?, ?)", (doc, user)).rowcount
    if added:
        db.execute("DELETE FROM study_invites WHERE secret = ?", (secret,))
    return state(db, user, {"doc": doc})


def entry_body(kind, body):
    if kind == "notebook":
        if not isinstance(body, str) or len(body) > 10000:
            raise ApiError(400, "An entry can hold up to 10,000 characters.")
    elif not isinstance(body, str) or len(body) > 4000:
        raise ApiError(400, "An entry can hold up to 4,000 characters.")
    return body


def new_item(db, user, data):
    doc = access(db, user, data)
    count = db.execute("SELECT COUNT(*) FROM study_items WHERE doc = ?", (doc["id"],)).fetchone()[0]
    if count >= 100:
        raise ApiError(409, "This study space has reached its item limit.")
    item = identifier(data["newId"]) if "newId" in data else secrets.token_urlsafe(12)
    x, y = (count % 3) * .44, ((count // 3) % 4) * .25
    body = entry_body(doc["kind"], data.get("body", ""))
    db.execute("INSERT INTO study_items VALUES (?, ?, ?, ?, ?, 1)", (item, doc["id"], body, x, y))
    result = state(db, user, data)
    result["added"] = item
    return result


def coordinate(value):
    if type(value) not in (float, int) or not 0 <= value <= 1 or not math.isfinite(value):
        raise ApiError(400, "Choose a position inside the whiteboard.")
    return value


def update(db, user, data):
    doc = access(db, user, data)
    item = db.execute("""
        SELECT id, body, x, y, revision FROM study_items WHERE doc = ? AND id = ?
    """, (doc["id"], text(data, "item", 65))).fetchone()
    if item is None:
        raise ApiError(404, "This entry is unavailable.")
    revision = data.get("revision")
    if type(revision) is not int or revision != item["revision"]:
        raise ApiError(409, "Someone changed this entry. Review their version before saving yours.")
    body = entry_body(doc["kind"], data.get("body", item["body"]))
    x, y = item["x"], item["y"]
    if doc["kind"] == "whiteboard":
        x = coordinate(data.get("x", x))
        y = coordinate(data.get("y", y))
    db.execute("UPDATE study_items SET body = ?, x = ?, y = ?, revision = revision + 1 WHERE id = ?",
               (body, x, y, item["id"]))
    return {"item": {"id": item["id"], "body": body, "x": x, "y": y, "revision": revision + 1}}


def rename(db, user, data):
    doc = access(db, user, data)
    if doc["owner"] != user:
        raise ApiError(403, "Only the owner can rename this study space.")
    db.execute("UPDATE study_docs SET name=? WHERE id=?", (text(data, "name", 80), doc["id"]))
    return state(db, user, data)


def delete(db, user, data):
    doc = access(db, user, data)
    if doc["owner"] != user:
        raise ApiError(403, "Only the owner can delete this study space.")
    for table in ("study_members", "study_items", "study_invites", "study_marks"):
        db.execute(f"DELETE FROM {table} WHERE doc=?", (doc["id"],))
    db.execute("DELETE FROM study_docs WHERE id=?", (doc["id"],))
    return {"deleted": doc["id"]}


def remove_item(db, user, data):
    doc = access(db, user, data)
    removed = db.execute("DELETE FROM study_items WHERE doc=? AND id=? AND revision=?",
                         (doc["id"], text(data,"item",65), data.get("revision"))).rowcount
    if not removed:
        raise ApiError(409, "The entry changed. Review the latest version before deleting.")
    return state(db, user, data)


def draw(db, user, data):
    doc = access(db, user, data)
    if doc["kind"] != "whiteboard":
        raise ApiError(400, "Open a whiteboard to draw.")
    action = data.get("shape")
    if action == "erase":
        mark = text(data, "mark", 65)
        db.execute("DELETE FROM study_marks WHERE doc=? AND id=?", (doc["id"], mark))
        return {"removed": mark}
    if action not in ("pen", "box", "ellipse", "arrow"):
        raise ApiError(400, "Choose a drawing tool.")
    color = text(data, "color", 7)
    if len(color) != 7 or color[0] != "#" or not all(letter in "0123456789abcdefABCDEF" for letter in color[1:]):
        raise ApiError(400, "Choose a drawing color.")
    points = data.get("points")
    if not isinstance(points, list) or not 2 <= len(points) <= (220 if action == "pen" else 2):
        raise ApiError(400, "Draw within the whiteboard.")
    if any(not isinstance(point, list) or len(point) != 2 for point in points):
        raise ApiError(400, "Draw within the whiteboard.")
    points = [[round(coordinate(number), 4) for number in point] for point in points]
    count = db.execute("SELECT COUNT(*) FROM study_marks WHERE doc=?", (doc["id"],)).fetchone()[0]
    if count >= 400:
        raise ApiError(409, "This board has reached its drawing limit.")
    mark = identifier(data["newId"]) if "newId" in data else secrets.token_urlsafe(12)
    db.execute("INSERT INTO study_marks VALUES (?,?,?,?,?)", (mark, doc["id"], action, color, json.dumps(points)))
    return {"drawing": {"id": mark, "shape": action, "color": color, "points": points}}


GET_ROUTES = {
    "/api/study/docs": list_docs,
    "/api/study/state": state,
}
POST_ROUTES = {
    "/api/study/create": create,
    "/api/study/invite": invite,
    "/api/study/join": join,
    "/api/study/items": new_item,
    "/api/study/update": update,
    "/api/study/rename": rename,
    "/api/study/delete": delete,
    "/api/study/remove-item": remove_item,
    "/api/study/draw": draw,
}
