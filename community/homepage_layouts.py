"""
Home Pillar — Personal home pages
What it does: Saves home page layouts, invite links, and the layouts people share.
Branch: main
Connects to: server.py, pillars/home/homepage-customizer.js
"""
import json
import re
import secrets
import time
import uuid

from api_validation import ApiError, text
import people

PAGE_SIZE = 12
VISIBILITY = ("private", "invite", "public")
HERO_STYLES = ("standard", "compact", "minimal")
VALID_SECTIONS = (
    "governance",
    "hero",
    "shortcuts",
    "destinations",
    "ideas",
    "subjects",
    "downloads",
)
VALID_SHORTCUTS = (
    "learn",
    "create",
    "games",
    "chat",
    "commons",
    "study",
    "media",
    "music",
    "youtube",
    "books",
    "dashboards",
    "computer",
    "terminal",
    "community",
    "languages",
    "sessions",
    "religion",
    "uploads",
    "themes",
    "feedback",
    "downloads",
)
LAYOUT_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
INVITE_RE = re.compile(r"[A-Za-z0-9_-]{32,64}")
HEX_COLOR = re.compile(r"#[0-9a-fA-F]{6}")

SCHEMA = """
CREATE TABLE IF NOT EXISTS homepage_layouts (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES sessions(id),
    owner_label TEXT NOT NULL DEFAULT 'Community member',
    name TEXT NOT NULL,
    config TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'invite', 'public')),
    invite TEXT UNIQUE,
    updated_at INTEGER NOT NULL,
    published_at INTEGER
);
CREATE INDEX IF NOT EXISTS homepage_layouts_owner ON homepage_layouts (owner, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS homepage_layouts_public ON homepage_layouts (published_at DESC, id DESC) WHERE visibility = 'public';
"""


def _unavailable():
    return ApiError(404, "This homepage layout is unavailable.")


def _parse_id(data):
    value = data.get("id")
    if not isinstance(value, str) or not LAYOUT_ID.fullmatch(value):
        raise _unavailable()
    return value


def _parse_offset(data):
    value = data.get("offset", "0")
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,9}", value):
        raise ApiError(400, "Choose a valid page.")
    return int(value)


def _clean_text(value, limit):
    if not isinstance(value, str):
        return ""
    return value.strip()[:limit]


def validate_config(raw):
    if not isinstance(raw, dict):
        raise ApiError(400, "Homepage layout configuration must be an object.")
    hero_style = raw.get("heroStyle", "standard")
    if hero_style not in HERO_STYLES:
        raise ApiError(400, "Choose a valid hero layout style.")

    raw_sections = raw.get("sections", list(VALID_SECTIONS))
    if not isinstance(raw_sections, list):
        raise ApiError(400, "Choose a valid section order.")
    ordered = []
    for item in raw_sections:
        if isinstance(item, str) and item in VALID_SECTIONS and item not in ordered:
            ordered.append(item)
    for item in VALID_SECTIONS:
        if item not in ordered:
            ordered.append(item)

    raw_hidden = raw.get("hiddenSections", [])
    if not isinstance(raw_hidden, list):
        raise ApiError(400, "Choose valid hidden sections.")
    hidden = []
    for item in raw_hidden:
        if isinstance(item, str) and item in VALID_SECTIONS and item not in hidden:
            hidden.append(item)

    raw_shortcuts = raw.get("shortcuts", ["learn", "create", "games", "commons"])
    if not isinstance(raw_shortcuts, list):
        raise ApiError(400, "Choose valid main page options.")
    shortcuts = []
    for item in raw_shortcuts:
        if isinstance(item, str) and item in VALID_SHORTCUTS and item not in shortcuts:
            shortcuts.append(item)
        if len(shortcuts) >= 20:
            break

    accent = _clean_text(raw.get("accent", ""), 7)
    if accent and not HEX_COLOR.fullmatch(accent):
        raise ApiError(400, "Choose a valid accent color.")

    return {
        "headline": _clean_text(raw.get("headline", ""), 80),
        "subtitle": _clean_text(raw.get("subtitle", ""), 160),
        "note": _clean_text(raw.get("note", ""), 240),
        "heroStyle": hero_style,
        "sections": ordered,
        "hiddenSections": hidden,
        "shortcuts": shortcuts,
        "filterNavigation": bool(raw.get("filterNavigation", False)),
        "accent": accent.lower() if accent else "",
    }


def _owner_label(db, user):
    profile = people.profile(db, user)
    if profile.get("handle"):
        return "@" + profile["handle"]
    return profile.get("name") or "Community member"


def _serialize(row, *, include_invite=False):
    if not row:
        raise _unavailable()
    try:
        config = json.loads(row["config"])
    except ValueError:
        config = validate_config({})
    view = {
        "id": row["id"],
        "name": row["name"],
        "ownerLabel": row["owner_label"] or "Community member",
        "visibility": row["visibility"],
        "config": config,
        "updatedAt": int(row["updated_at"]),
    }
    if include_invite and row["visibility"] == "invite" and row["invite"]:
        view["invite"] = row["invite"]
    return view


def _owned(db, user, layout_id):
    row = db.execute("SELECT * FROM homepage_layouts WHERE id = ? AND owner = ?", (layout_id, user)).fetchone()
    if not row:
        raise _unavailable()
    return row


def mine(db, user, data):
    rows = db.execute("""
        SELECT * FROM homepage_layouts
        WHERE owner = ?
        ORDER BY updated_at DESC, id DESC
        LIMIT ? OFFSET ?
    """, (user, PAGE_SIZE + 1, _parse_offset(data))).fetchall()
    return {
        "layouts": [_serialize(row, include_invite=True) for row in rows[:PAGE_SIZE]],
        "hasMore": len(rows) > PAGE_SIZE,
    }


def gallery(db, user, data):
    query = _clean_text(data.get("q", ""), 40)
    rows = db.execute("""
        SELECT * FROM homepage_layouts
        WHERE visibility = 'public' AND instr(lower(name), lower(?)) > 0
        ORDER BY published_at DESC, id DESC
        LIMIT ? OFFSET ?
    """, (query, PAGE_SIZE + 1, _parse_offset(data))).fetchall()
    return {
        "layouts": [_serialize(row) for row in rows[:PAGE_SIZE]],
        "hasMore": len(rows) > PAGE_SIZE,
    }


def get_layout(db, user, data):
    layout_id = _parse_id(data)
    row = db.execute("SELECT * FROM homepage_layouts WHERE id = ?", (layout_id,)).fetchone()
    if not row:
        raise _unavailable()
    is_owner = bool(user and row["owner"] == user)
    if is_owner or row["visibility"] == "public":
        return {"layout": _serialize(row, include_invite=is_owner)}
    invite = data.get("invite", "")
    if row["visibility"] == "invite" and isinstance(invite, str) and INVITE_RE.fullmatch(invite) and row["invite"] == invite:
        return {"layout": _serialize(row, include_invite=True)}
    raise _unavailable()


def save(db, user, data):
    name = text(data, "name", 50)
    config = validate_config(data.get("config"))
    visibility = data.get("visibility", "private")
    if visibility not in VISIBILITY:
        raise ApiError(400, "Choose private, invite-only, or public visibility.")

    now = int(time.time())
    label = _owner_label(db, user)
    config_json = json.dumps(config, ensure_ascii=False)
    existing_id = data.get("id")

    if existing_id:
        row = _owned(db, user, _parse_id(data))
        invite = row["invite"]
        if visibility == "invite" and not invite:
            invite = secrets.token_urlsafe(32)
        elif visibility != "invite":
            invite = None
        published_at = row["published_at"] or (now if visibility == "public" else None)
        if visibility != "public":
            published_at = None
        db.execute("""
            UPDATE homepage_layouts
            SET name = ?, owner_label = ?, config = ?, visibility = ?, invite = ?,
                updated_at = ?, published_at = ?
            WHERE id = ? AND owner = ?
        """, (name, label, config_json, visibility, invite, now, published_at, row["id"], user))
        updated = _owned(db, user, row["id"])
        return {"layout": _serialize(updated, include_invite=True)}

    count = db.execute("SELECT COUNT(*) AS total FROM homepage_layouts WHERE owner = ?", (user,)).fetchone()["total"]
    if count >= 20:
        raise ApiError(400, "You can save up to 20 homepage layouts. Update or remove an existing one.")

    layout_id = str(uuid.uuid4())
    invite = secrets.token_urlsafe(32) if visibility == "invite" else None
    published_at = now if visibility == "public" else None
    db.execute("""
        INSERT INTO homepage_layouts (
            id, owner, owner_label, name, config, visibility, invite, updated_at, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (layout_id, user, label, name, config_json, visibility, invite, now, published_at))
    created = _owned(db, user, layout_id)
    return {"layout": _serialize(created, include_invite=True)}


def set_visibility(db, user, data):
    row = _owned(db, user, _parse_id(data))
    visibility = data.get("visibility")
    if visibility not in VISIBILITY:
        raise ApiError(400, "Choose private, invite-only, or public visibility.")
    renew = bool(data.get("renew"))
    now = int(time.time())
    invite = row["invite"]
    if visibility == "invite":
        if renew or not invite:
            invite = secrets.token_urlsafe(32)
    else:
        invite = None
    published_at = (row["published_at"] or now) if visibility == "public" else None
    db.execute("""
        UPDATE homepage_layouts
        SET visibility = ?, invite = ?, published_at = ?, updated_at = ?
        WHERE id = ? AND owner = ?
    """, (visibility, invite, published_at, now, row["id"], user))
    updated = _owned(db, user, row["id"])
    return {"layout": _serialize(updated, include_invite=True)}


def remove(db, user, data):
    row = _owned(db, user, _parse_id(data))
    db.execute("DELETE FROM homepage_layouts WHERE id = ? AND owner = ?", (row["id"], user))
    return {"deleted": row["id"]}


PUBLIC_ROUTES = frozenset({"/api/homepage/gallery", "/api/homepage/get"})
GET_ROUTES = {
    "/api/homepage/mine": mine,
    "/api/homepage/gallery": gallery,
    "/api/homepage/get": get_layout,
}
POST_ROUTES = {
    "/api/homepage/save": save,
    "/api/homepage/visibility": set_visibility,
    "/api/homepage/delete": remove,
}

