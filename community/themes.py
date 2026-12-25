"""
Create Pillar — Theme Library
What it does: Saves private themes, invite links, and the public theme gallery.
Branch: pillar/create (merges to main)
Connects to: server.py, pillars/create/theme-library.js
"""

import re
import secrets
import time

from api_validation import ApiError, text

PAGE_SIZE = 12
SCHEMA = """
CREATE TABLE IF NOT EXISTS theme_library (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES sessions(id),
    name TEXT NOT NULL,
    canvas TEXT NOT NULL,
    surface TEXT NOT NULL,
    accent TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','invite','public')),
    invite TEXT UNIQUE,
    updated_at INTEGER NOT NULL,
    published_at INTEGER,
    secondary TEXT,
    extra TEXT
);
CREATE INDEX IF NOT EXISTS theme_library_owner ON theme_library (owner, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS theme_library_public ON theme_library (published_at DESC, id DESC) WHERE visibility = 'public';
"""
VISIBILITY = ("private", "invite", "public")
COLOR_KEYS = ("canvas", "surface", "accent")
# Look Studio themes can have a fourth and fifth color.
OPTIONAL_COLOR_KEYS = ("secondary", "extra")
THEME_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
INVITE = re.compile(r"[A-Za-z0-9_-]{43}")


def migrate(db):
    columns = {column["name"] for column in db.execute("PRAGMA table_info(theme_library)")}
    for column in OPTIONAL_COLOR_KEYS:
        if column not in columns:
            db.execute(f"ALTER TABLE theme_library ADD COLUMN {column} TEXT")


def unavailable():
    return ApiError(404, "This theme is unavailable.")


def identifier(data):
    value = data.get("id")
    if not isinstance(value, str) or not THEME_ID.fullmatch(value):
        raise unavailable()
    return value


def palette(data):
    name = text(data, "name", 40)
    colors = [data.get(key) for key in COLOR_KEYS]
    optional = [data.get(key) for key in OPTIONAL_COLOR_KEYS]
    colors += [value for value in optional if value is not None]
    if not all(isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value) for value in colors):
        raise ApiError(400, "Choose valid theme colors.")
    return name, *(data[key].lower() for key in COLOR_KEYS), *(value and value.lower() for value in optional)


def result(row, *, owner=False):
    if not row:
        raise unavailable()
    view = {"id": row["id"], "visibility": row["visibility"], "theme": {
        "id": "custom", "name": row["name"], **{key: row[key] for key in COLOR_KEYS},
        **{key: row[key] for key in OPTIONAL_COLOR_KEYS if row[key]},
    }}
    if owner and row["visibility"] == "invite":
        view["invite"] = row["invite"]
    return view


def owned(db, user, theme_id):
    row = db.execute("SELECT * FROM theme_library WHERE id = ? AND owner = ?", (theme_id, user)).fetchone()
    if not row:
        raise unavailable()
    return row


def offset(data):
    value = data.get("offset", "0")
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,9}", value):
        raise ApiError(400, "Choose a valid gallery page.")
    return int(value)


def listing(rows, *, owner=False):
    return {"themes": [result(row, owner=owner) for row in rows[:PAGE_SIZE]], "hasMore": len(rows) > PAGE_SIZE}


def gallery(db, user, data):
    query = data.get("q", "").strip()[:40]
    rows = db.execute("""
        SELECT id, name, canvas, surface, accent, secondary, extra, visibility
        FROM theme_library WHERE visibility = 'public' AND instr(lower(name), lower(?)) > 0
        ORDER BY published_at DESC, id DESC LIMIT ? OFFSET ?
    """, (query, PAGE_SIZE + 1, offset(data))).fetchall()
    return listing(rows)


def mine(db, user, data):
    rows = db.execute("""
        SELECT * FROM theme_library WHERE owner = ?
        ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?
    """, (user, PAGE_SIZE + 1, offset(data))).fetchall()
    return listing(rows, owner=True)


def preview(db, user, data):
    row = db.execute("""
        SELECT id, name, canvas, surface, accent, secondary, extra, visibility
        FROM theme_library WHERE id = ? AND visibility = 'public'
    """, (identifier(data),)).fetchone()
    return result(row)


def invited(db, user, data):
    token = data.get("invite")
    if not isinstance(token, str) or not INVITE.fullmatch(token):
        raise unavailable()
    row = db.execute("""
        SELECT id, name, canvas, surface, accent, secondary, extra, visibility
        FROM theme_library WHERE invite = ? AND visibility = 'invite'
    """, (token,)).fetchone()
    return result(row)


def save(db, user, data):
    theme_id = identifier(data)
    fields = data.get("theme")
    if not isinstance(fields, dict):
        raise ApiError(400, "Choose valid theme colors.")
    values = (*palette(fields), time.time_ns() // 1_000_000)
    if data.get("create") is True:
        db.execute("""
            INSERT INTO theme_library (name, canvas, surface, accent, secondary, extra, updated_at, id, owner)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
        """, (*values, theme_id, user))
    else:
        owned(db, user, theme_id)
        db.execute("""
            UPDATE theme_library SET name = ?, canvas = ?, surface = ?, accent = ?, secondary = ?, extra = ?, updated_at = ?
            WHERE id = ? AND owner = ?
        """, (*values, theme_id, user))
    return result(owned(db, user, theme_id), owner=True)


def copy_theme(db, user, data):
    theme_id = identifier(data)
    existing = db.execute("SELECT * FROM theme_library WHERE id = ? AND owner = ?", (theme_id, user)).fetchone()
    if existing:
        return result(existing, owner=True)
    if "invite" in data:
        source = invited(db, user, data)
    else:
        source = preview(db, user, {"id": data.get("sourceId")})
    values = (*palette(source["theme"]), time.time_ns() // 1_000_000)
    db.execute("""
        INSERT INTO theme_library (name, canvas, surface, accent, secondary, extra, updated_at, id, owner)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    """, (*values, theme_id, user))
    return result(owned(db, user, theme_id), owner=True)


def change_visibility(db, user, data):
    row = owned(db, user, identifier(data))
    visibility = data.get("visibility")
    if visibility not in VISIBILITY:
        raise ApiError(400, "Choose a theme visibility.")
    renew = data.get("renew") is True
    if renew and (row["visibility"] != "invite" or visibility != "invite"):
        raise ApiError(400, "Switch to invite-only sharing first.")
    if visibility != row["visibility"] or renew:
        timestamp = time.time_ns() // 1_000_000
        db.execute("""
            UPDATE theme_library SET visibility = ?, invite = ?, published_at = ?
            WHERE id = ? AND owner = ?
        """, (
            visibility, secrets.token_urlsafe(32) if visibility == "invite" else None,
            timestamp if visibility == "public" else None, row["id"], user,
        ))
    return result(owned(db, user, row["id"]), owner=True)


def delete(db, user, data):
    theme_id = identifier(data)
    db.execute("DELETE FROM theme_library WHERE id = ? AND owner = ?", (theme_id, user))
    return {"ok": True}


GET_ROUTES = {
    "/api/themes/gallery": gallery,
    "/api/themes/mine": mine,
    "/api/themes/public": preview,
}
POST_ROUTES = {
    "/api/themes/invite": invited,
    "/api/themes/save": save,
    "/api/themes/copy": copy_theme,
    "/api/themes/visibility": change_visibility,
    "/api/themes/delete": delete,
}
PUBLIC_ROUTES = frozenset({"/api/themes/gallery", "/api/themes/public", "/api/themes/invite"})
