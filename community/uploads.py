"""
Learn Pillar — Shared posts
What it does: Saves the posts people share, and checks who may see each one every time.
Branch: pillar/learn (merges to main)
Connects to: discussion.py, server.py, pillars/create/media.js
"""
import base64
import binascii
import secrets
from pathlib import PurePath
import time
import unicodedata

from api_validation import ApiError, text
from identity import github_linked
from sync_data import identifier as sync_identifier

MIB = 1024 * 1024
MAX_FILE = 10 * MIB
MAX_TOTAL = 12 * MIB
MAX_REQUEST = 4 * ((MAX_TOTAL + 2) // 3) + 65536
MAX_FILES = 12
MAX_CONTENT = 200_000
COVER_NAME = "cover.webp"
DELETE_VOTES = 10
PAGE_SIZE = 24
# These match POST_KINDS in pillars/learn/post-format.js.
KINDS = ("topic", "game", "animation", "video", "picture", "music", "book", "board", "article", "post")

SCHEMA = """
CREATE TABLE IF NOT EXISTS learning_entries (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, subject TEXT NOT NULL,
    topic TEXT NOT NULL, content TEXT NOT NULL, public INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'topic',
    views INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0,
    downloads INTEGER NOT NULL DEFAULT 0, votes INTEGER NOT NULL DEFAULT 0,
    updated INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
    subject_fold TEXT NOT NULL DEFAULT '', topic_fold TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS learning_owner ON learning_entries (owner, updated);
CREATE INDEX IF NOT EXISTS learning_public ON learning_entries (public, updated);
CREATE TABLE IF NOT EXISTS learning_files (
    id TEXT PRIMARY KEY, entry TEXT NOT NULL REFERENCES learning_entries(id) ON DELETE CASCADE,
    name TEXT NOT NULL, size INTEGER NOT NULL, content BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS learning_entry_files ON learning_files (entry);
CREATE TABLE IF NOT EXISTS learning_reactions (
    entry TEXT NOT NULL REFERENCES learning_entries(id) ON DELETE CASCADE,
    visitor TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (entry, visitor, kind)
);
"""

NOT_FOUND = "This learning entry is unavailable."
INVALID = "Check the learning entry and try again."


def migrate(db):
    columns = {column["name"] for column in db.execute("PRAGMA table_info(learning_entries)")}
    if "kind" not in columns:
        db.execute("ALTER TABLE learning_entries ADD COLUMN kind TEXT NOT NULL DEFAULT 'topic'")
    missing = {"subject_fold", "topic_fold"} - columns
    for column in sorted(missing):
        db.execute(f"ALTER TABLE learning_entries ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
    if missing:
        rows = db.execute("SELECT id, subject, topic FROM learning_entries").fetchall()
        db.executemany("UPDATE learning_entries SET subject_fold = ?, topic_fold = ? WHERE id = ?",
                       ((row["subject"].casefold(), row["topic"].casefold(), row["id"]) for row in rows))


def media_type(name, prefix):
    ext = PurePath(name).suffix.lower()
    if ext == ".png" and prefix.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if ext in (".jpg", ".jpeg") and prefix.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if ext == ".webp" and prefix[:4] == b"RIFF" and prefix[8:12] == b"WEBP":
        return "image/webp"
    if ext == ".wav" and prefix[:4] == b"RIFF" and prefix[8:12] == b"WAVE":
        return "audio/wav"
    if ext == ".mp3" and (prefix.startswith(b"ID3") or
            (len(prefix) > 1 and prefix[0] == 255 and prefix[1] & 0xe0 == 0xe0)):
        return "audio/mpeg"
    if ext in (".ogg", ".opus") and prefix.startswith(b"OggS"):
        return "audio/ogg"
    if ext in (".mp4", ".m4a") and prefix[4:8] == b"ftyp":
        return "audio/mp4" if ext == ".m4a" else "video/mp4"
    if ext == ".webm" and prefix.startswith(b"\x1aE\xdf\xa3"):
        return "video/webm"
    return None


def checked_text(data, name, length, *, optional=False):
    value = data.get(name, "")
    if not isinstance(value, str):
        raise ApiError(400, INVALID)
    value = value.strip()
    if len(value) > length or (not optional and not value):
        raise ApiError(400, INVALID)
    if "\0" in value or any(0xD800 <= ord(char) <= 0xDFFF for char in value):
        raise ApiError(400, INVALID)
    return value


def prepare(data):
    """Decode and check new files before opening a SQLite write transaction."""
    files = data.get("files", [])
    if not isinstance(files, list) or len(files) > MAX_FILES:
        raise ApiError(400, f"You can attach up to {MAX_FILES} files.")
    decoded = []
    size = 0
    for file in files:
        if not isinstance(file, dict):
            raise ApiError(400, INVALID)
        name = checked_text(file, "name", 200)
        if any(char in "/\\" or unicodedata.category(char).startswith("C") for char in name):
            raise ApiError(400, "Choose a file with a valid filename.")
        encoded = file.get("content")
        if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_FILE + 2) // 3):
            raise ApiError(400, "Each file must be 10 MB or smaller.")
        try:
            content = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error):
            raise ApiError(400, "A file could not be read.") from None
        if len(content) > MAX_FILE:
            raise ApiError(400, "Each file must be 10 MB or smaller.")
        size += len(content)
        decoded.append((name, content))
    if size > MAX_TOTAL:
        raise ApiError(400, "Attachments can total up to 12 MiB per entry.")
    return {**data, "files": decoded}


def get_entry(db, user, entry_id, *, owner_only=False):
    entry = db.execute("SELECT * FROM learning_entries WHERE id = ?", (entry_id,)).fetchone()
    if entry is None or (entry["owner"] != user and (owner_only or not entry["public"])):
        raise ApiError(404, NOT_FOUND)
    return entry


def entry_id(data):
    return text(data, "id", 80)


def list_entries(db, user, data):
    scope = data.get("scope", "public")
    if scope not in ("public", "mine"):
        raise ApiError(400, INVALID)
    order = {"newest": "updated", "views": "views", "likes": "likes", "downloads": "downloads"}
    sort = order.get(data.get("sort"), "updated")
    # Several kinds can be shown together: "game,video".
    kinds = [kind for kind in checked_text(data, "kind", 200, optional=True).split(",") if kind]
    if not set(kinds) <= set(KINDS):
        raise ApiError(400, INVALID)
    subject = checked_text(data, "subject", 80, optional=True).casefold()
    query = checked_text(data, "q", 100, optional=True).casefold()
    try:
        offset = int(data.get("offset", 0))
        if not 0 <= offset <= 1000000:
            raise ValueError
    except (ValueError, OverflowError):
        raise ApiError(400, INVALID) from None
    visibility = "owner = ?" if scope == "mine" else "public = 1"
    args = (user,) if scope == "mine" else ()
    rows = db.execute(f"""
        SELECT id, subject, topic, kind, public, views, likes, downloads, votes, updated,
          (SELECT f.id FROM learning_files f WHERE f.entry = learning_entries.id AND f.name = ? LIMIT 1) AS cover
        FROM learning_entries WHERE {visibility}
          AND (? = '' OR instr(?, ',' || kind || ',') > 0)
          AND (? = '' OR subject_fold = ?)
          AND (instr(subject_fold, ?) > 0 OR instr(topic_fold, ?) > 0)
        ORDER BY {sort} DESC, updated DESC, id
        LIMIT ? OFFSET ?
    """, (COVER_NAME, *args, "".join(kinds), f",{','.join(kinds)},", subject, subject, query, query, PAGE_SIZE + 1, offset)).fetchall()
    return {"entries": [dict(row) for row in rows[:PAGE_SIZE]],
            "nextOffset": offset + PAGE_SIZE if len(rows) > PAGE_SIZE else None}


def details(db, user, entry):
    record = dict(entry)
    owned = record.pop("owner") == user
    record.pop("subject_fold", None)
    record.pop("topic_fold", None)
    record["owned"] = owned
    record["files"] = [
        {"id": row["id"], "name": row["name"], "size": row["size"],
         "mediaType": media_type(row["name"], row["prefix"])}
        for row in db.execute(
            "SELECT id, name, size, substr(content, 1, 16) AS prefix FROM learning_files "
            "WHERE entry = ? ORDER BY rowid", (entry["id"],)
        )
    ]
    reactions = {row["kind"] for row in db.execute(
        "SELECT kind FROM learning_reactions WHERE entry = ? AND visitor = ?",
        (entry["id"], user),
    )}
    record["liked"] = "likes" in reactions
    record["voted"] = "votes" in reactions
    return {"entry": record}


def view_entry(db, user, data):
    entry = get_entry(db, user, entry_id(data))
    if entry["public"] and entry["owner"] != user:
        added = db.execute("INSERT OR IGNORE INTO learning_reactions VALUES (?, ?, 'views')",
                           (entry["id"], user)).rowcount
        if added:
            db.execute("UPDATE learning_entries SET views = views + 1 WHERE id = ?", (entry["id"],))
            entry = get_entry(db, user, entry["id"])
    return details(db, user, entry)


def check_revision(entry, data):
    if data.get("revision") != entry["revision"]:
        raise ApiError(409, "This entry has changed. Reopen it and try again.")


def save_entry(db, user, data):
    kind = data.get("kind", "topic")
    if kind not in KINDS:
        raise ApiError(400, INVALID)
    subject = checked_text(data, "subject", 80, optional=kind != "topic")
    topic = checked_text(data, "topic", 120)
    content = checked_text(data, "content", MAX_CONTENT, optional=True)
    public = data.get("public", False)
    if not isinstance(public, bool):
        raise ApiError(400, INVALID)
    incoming = data["files"]
    if "id" in data:
        identifier = entry_id(data)
        entry = get_entry(db, user, identifier, owner_only=True)
        check_revision(entry, data)
        keep = data.get("keep")
        if (not isinstance(keep, list) or len(keep) > MAX_FILES
                or any(not isinstance(key, str) for key in keep) or len(set(keep)) != len(keep)):
            raise ApiError(400, INVALID)
        existing = {row["id"]: row["size"] for row in db.execute(
            "SELECT id, size FROM learning_files WHERE entry = ?", (identifier,)
        )}
        if not set(keep) <= existing.keys():
            raise ApiError(400, INVALID)
    else:
        identifier = sync_identifier(data["newId"]) if "newId" in data else secrets.token_urlsafe(18)
        keep, existing = [], {}
    size = sum(existing[key] for key in keep) + sum(len(blob) for _, blob in incoming)
    if len(keep) + len(incoming) > MAX_FILES:
        raise ApiError(400, f"You can attach up to {MAX_FILES} files.")
    if size > MAX_TOTAL:
        raise ApiError(400, "Attachments can total up to 12 MiB per entry.")
    if not (content or keep or incoming):
        raise ApiError(400, "Add some content or attach a file.")
    used = db.execute("""
        SELECT COALESCE(SUM(f.size), 0) AS size FROM learning_entries e
        JOIN learning_files f ON f.entry = e.id WHERE e.owner = ? AND e.id != ?
    """, (user, identifier)).fetchone()["size"]
    if used + size > 128 * MIB:
        raise ApiError(400, "Your uploads can total up to 128 MB.")
    updated = time.time_ns() // 1_000_000
    if "id" in data:
        db.execute("""
            UPDATE learning_entries SET subject = ?, topic = ?, content = ?, public = ?, kind = ?,
                updated = ?, subject_fold = ?, topic_fold = ?, revision = revision + 1 WHERE id = ?
        """, (subject, topic, content, public, kind, updated, subject.casefold(), topic.casefold(), identifier))
        db.executemany("DELETE FROM learning_files WHERE id = ?",
                       ((key,) for key in existing if key not in keep))
    else:
        if db.execute("SELECT COUNT(*) FROM learning_entries WHERE owner = ?", (user,)).fetchone()[0] >= 100:
            raise ApiError(400, "You can save up to 100 learning entries.")
        db.execute("""
            INSERT INTO learning_entries (id, owner, subject, topic, content, public, kind, updated, subject_fold, topic_fold)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (identifier, user, subject, topic, content, public, kind, updated, subject.casefold(), topic.casefold()))
    ids = data.get("fileIds")
    if ids is not None and (not isinstance(ids, list) or len(ids) != len(incoming)):
        raise ApiError(400, INVALID)
    ids = [sync_identifier(value) for value in ids] if ids is not None else [secrets.token_urlsafe(18) for _ in incoming]
    if len(set(ids)) != len(ids):
        raise ApiError(400, INVALID)
    db.executemany("INSERT INTO learning_files VALUES (?, ?, ?, ?, ?)",
                   ((file_id, identifier, name, len(blob), blob)
                    for file_id, (name, blob) in zip(ids, incoming)))
    return details(db, user, get_entry(db, user, identifier))


def react(db, user, data):
    entry = get_entry(db, user, entry_id(data))
    kind = data.get("kind")
    active = data.get("active")
    if kind not in ("likes", "votes") or not isinstance(active, bool):
        raise ApiError(400, INVALID)
    if not entry["public"] or entry["owner"] == user:
        raise ApiError(403, "Only visitors can react to public entries.")
    # Guests can open many sessions, so deletion votes need GitHub: one account, one vote.
    if kind == "votes" and active and not github_linked(db, user):
        raise ApiError(403, "Sign in with GitHub on the Account page to vote.")
    if active:
        changed = db.execute("INSERT OR IGNORE INTO learning_reactions VALUES (?, ?, ?)",
                             (entry["id"], user, kind)).rowcount
    else:
        changed = -db.execute("DELETE FROM learning_reactions WHERE entry = ? AND visitor = ? AND kind = ?",
                              (entry["id"], user, kind)).rowcount
    if kind == "votes" and entry["votes"] + changed >= DELETE_VOTES:
        db.execute("DELETE FROM learning_entries WHERE id = ?", (entry["id"],))
        return {"deleted": True}
    if changed:
        db.execute(f"UPDATE learning_entries SET {kind} = {kind} + ? WHERE id = ?",
                   (changed, entry["id"]))
        entry = get_entry(db, user, entry["id"])
    return details(db, user, entry)


def delete_own(db, user, data):
    entry = get_entry(db, user, entry_id(data), owner_only=True)
    check_revision(entry, data)
    db.execute("DELETE FROM learning_entries WHERE id = ?", (entry["id"],))
    return {"deleted": True}


def download(db, user, file_id, *, preview=False):
    file = db.execute("""
        SELECT f.name, f.size, f.content, e.id, e.owner, e.public
        FROM learning_files f JOIN learning_entries e ON e.id = f.entry
        WHERE f.id = ? AND (e.owner = ? OR e.public = 1)
    """, (file_id, user)).fetchone()
    if file is None:
        raise ApiError(404, "This file is unavailable.")
    if not preview and file["public"] and file["owner"] != user:
        db.execute("UPDATE learning_entries SET downloads = downloads + 1 WHERE id = ?", (file["id"],))
    return file


GET_ROUTES = {"/api/uploads": list_entries}
POST_ROUTES = {
    "/api/uploads/view": view_entry, "/api/uploads/save": save_entry,
    "/api/uploads/react": react, "/api/uploads/delete": delete_own,
}
