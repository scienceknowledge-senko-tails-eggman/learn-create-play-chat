"""
Home Pillar — Accounts and who is online
What it does: Keeps profiles, finds people by name, and shows who is here now.
Branch: main
Connects to: identity.py, server.py, pillars/chat/presence.js
"""
import hashlib
import hmac
import json
import re
import secrets
import time

from api_validation import ApiError, text


SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    user TEXT PRIMARY KEY, handle TEXT UNIQUE NOT NULL, email TEXT UNIQUE,
    phone TEXT UNIQUE, logo TEXT NOT NULL DEFAULT '🌱', presence TEXT NOT NULL DEFAULT 'hidden',
    discoverable INTEGER NOT NULL DEFAULT 0, allow_dm INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS account_keys (
    user TEXT NOT NULL, method TEXT NOT NULL, secret TEXT NOT NULL, salt TEXT NOT NULL,
    PRIMARY KEY (user, method)
);
CREATE TABLE IF NOT EXISTS account_sessions (
    digest TEXT PRIMARY KEY, user TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS account_sessions_expiry ON account_sessions (expires);
CREATE TABLE IF NOT EXISTS presence_preferences (
    user TEXT PRIMARY KEY, share_interface INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS account_attempts (
    bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS account_contacts (
    user TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user, kind)
);
CREATE TABLE IF NOT EXISTS site_presence (
    user TEXT PRIMARY KEY, section TEXT NOT NULL, seen INTEGER NOT NULL,
    x REAL, y REAL
);
CREATE INDEX IF NOT EXISTS presence_seen ON site_presence (seen);
CREATE TABLE IF NOT EXISTS message_profiles (
    message INTEGER PRIMARY KEY, user TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS direct_rooms (
    first_user TEXT NOT NULL, second_user TEXT NOT NULL, room TEXT UNIQUE NOT NULL,
    PRIMARY KEY (first_user, second_user)
);
CREATE TABLE IF NOT EXISTS archived_rooms (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS room_votes (
    room TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY (room, user)
);
CREATE TABLE IF NOT EXISTS user_devices (
    user TEXT PRIMARY KEY,
    visible INTEGER NOT NULL DEFAULT 1,
    badge_json TEXT NOT NULL DEFAULT '{}',
    updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS presence_privacy (
    user TEXT PRIMARY KEY,
    mode TEXT NOT NULL DEFAULT 'auto',
    updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS connected_accounts (
    provider TEXT NOT NULL, subject TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY(provider,subject)
);
CREATE INDEX IF NOT EXISTS connected_accounts_user ON connected_accounts (user, provider);
"""
LOGOS = ("🌱", "🪁", "🍊", "💎", "🌙", "🤖", "🎧", "🎨", "🎲", "🦋")
PRIVACY_MODES = frozenset({"auto", "anonymous", "guest", "account", "github"})
METHODS = ("password", "pattern", "pictures", "tones", "puzzle")
DEVICE_OS = frozenset({"windows", "macos", "linux", "ios", "android", "cli", "unknown"})
DEVICE_ARCH = frozenset({"arm64", "x64", "apple-silicon", "intel", ""})
DEVICE_BROWSERS = frozenset({
    "native-app", "chrome", "brave", "firefox", "safari", "edge", "arc",
    "vivaldi", "opera", "zen", "tor", "samsung", "chromium", "cli", "web", "",
})
SECTIONS = frozenset({
    "home", "games", "commons", "community", "computer", "feedback", "languages",
    "media", "religion", "sessions", "study", "task", "themes", "uploads", "godot", "account", "books", "dashboards",
    "terminal", "youtube", "music", "cli", "downloads",
})
LIFETIME = 90 * 86400
PRESENT = 45
PRESENCE_CLEANUP_INTERVAL = 180
_last_presence_cleanup = 0


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_token(db, user, *, cli=False):
    now = int(time.time())
    token = ("c_" if cli else "a_") + secrets.token_urlsafe(32)
    db.execute("DELETE FROM account_sessions WHERE expires <= ?", (now,))
    db.execute("INSERT INTO account_sessions VALUES (?, ?, ?)", (digest(token), user, now + LIFETIME))
    return token


def account_session(db, cookie):
    if re.fullmatch(r"[ac]_[a-zA-Z0-9_-]{43}", cookie):
        return db.execute("""
            SELECT s.id, s.name, ? AS client FROM account_sessions a JOIN sessions s ON s.id = a.user
            WHERE a.digest = ? AND a.expires > ?
        """, ("cli" if cookie.startswith("c_") else "gui", digest(cookie), int(time.time()))).fetchone()
    return None


def _clean_device_text(value, limit):
    if not isinstance(value, str):
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f<>]", "", value).strip()
    return cleaned[:limit]


def sanitize_device(raw):
    """Sanitize a client device indicator payload and strip fields hidden by privacy settings."""
    if not isinstance(raw, dict):
        return False, {}
    visible = raw.get("visible") is not False
    if not visible:
        return False, {}
    os_name = raw.get("os") if raw.get("os") in DEVICE_OS else "unknown"
    show_browser = raw.get("showBrowser") is not False
    show_chip = raw.get("showChip") is not False
    show_hardware = raw.get("showHardware") is True

    browser = raw.get("browser") if show_browser and raw.get("browser") in DEVICE_BROWSERS else ""
    arch = raw.get("arch") if show_chip and raw.get("arch") in DEVICE_ARCH else ""
    distro = _clean_device_text(raw.get("distro"), 32) if show_chip and os_name == "linux" else ""
    manufacturer = _clean_device_text(raw.get("manufacturer"), 32) if show_hardware else ""
    model = _clean_device_text(raw.get("model"), 48) if show_hardware else ""

    badge = {"os": os_name}
    if arch:
        badge["arch"] = arch
    if browser:
        badge["browser"] = browser
    if distro:
        badge["distro"] = distro
    if manufacturer:
        badge["manufacturer"] = manufacturer
    if model:
        badge["model"] = model
    return True, badge


def decode_device(raw_json):
    if not raw_json:
        return None
    try:
        parsed = json.loads(raw_json)
    except (ValueError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) and parsed.get("os") else None


def save_device(db, user, raw_device):
    visible, badge = sanitize_device(raw_device)
    payload = json.dumps(badge, separators=(",", ":"), ensure_ascii=False) if visible else "{}"
    db.execute("""
        INSERT INTO user_devices (user, visible, badge_json, updated)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user) DO UPDATE
        SET visible = excluded.visible, badge_json = excluded.badge_json, updated = excluded.updated
    """, (user, int(visible), payload, int(time.time())))
    return {"visible": visible, "device": badge if visible else None}


def update_device(db, user, data):
    raw = data.get("device") if isinstance(data, dict) else None
    if raw is None and isinstance(data, dict):
        raw = data
    return save_device(db, user, raw)


def profile(db, user):
    row = db.execute("SELECT * FROM accounts WHERE user = ?", (user,)).fetchone()
    device_row = db.execute("SELECT visible, badge_json FROM user_devices WHERE user = ?", (user,)).fetchone()
    device_info = decode_device(device_row["badge_json"]) if device_row and device_row["visible"] else None
    if not row:
        return {
            "account": False,
            "name": db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"],
            "device": device_info,
        }
    preference = db.execute("SELECT share_interface FROM presence_preferences WHERE user=?", (user,)).fetchone()
    active = db.execute("SELECT section FROM site_presence WHERE user=? AND seen>=?", (user, int(time.time())-PRESENT)).fetchone()
    return {
        "shareInterface": bool(preference and preference["share_interface"]),
        "currentInterface": "cli" if active and active["section"] == "cli" else "gui" if active else None,
        "account": True, "handle": row["handle"],
        "logo": row["logo"], "presence": row["presence"], "discoverable": bool(row["discoverable"]),
        "allowDm": bool(row["allow_dm"]),
        "device": device_info,
        "name": db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"],
    }


def field(value, kind):
    if isinstance(value, str):
        value = value.strip().lower()
        if kind == "handle" and re.fullmatch(r"[a-z0-9][a-z0-9_-]{2,23}", value):
            return value
        if kind == "email" and len(value) <= 250 and not any(letter.isspace() for letter in value):
            local, separator, domain = value.partition("@")
            domain_name, _, extension = domain.rpartition(".")
            if local and separator and "@" not in domain and domain_name and extension:
                return value
        if kind == "phone":
            value = re.sub(r"[ ()-]", "", value)
            if re.fullmatch(r"\+[1-9][0-9]{7,14}", value):
                return value
    raise ApiError(400, f"Enter a valid {kind}.")


def key_hash(secret, salt):
    return hashlib.scrypt(secret.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def authenticate_legacy(db, data):
    claimed = text(data, "identity", 250).lower()
    column = "email" if "@" in claimed else "phone" if claimed.startswith("+") else "handle"
    identity = field(claimed, column)
    method = data.get("method")
    if method not in METHODS:
        raise ApiError(400, "Choose a sign-in method.")
    secret = text(data, "secret", 128)
    row = db.execute(f"SELECT user FROM accounts WHERE {column} = ?", (identity,)).fetchone()
    user = row["user"] if row else None
    bucket = "login:" + digest(user or identity)
    now = int(time.time())
    db.execute("DELETE FROM account_attempts WHERE expires <= ?", (now,))
    db.execute("""
        INSERT INTO account_attempts VALUES (?,1,?)
        ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1
    """, (bucket, now + 900))
    attempts = db.execute("SELECT attempts FROM account_attempts WHERE bucket = ?", (bucket,)).fetchone()["attempts"]
    if attempts > 8:
        return {"error": "Too many attempts. Wait 15 minutes before signing in again."}, None, 429
    key = db.execute("SELECT secret,salt FROM account_keys WHERE user = ? AND method = ?", (user, method)).fetchone()
    actual = key_hash(secret, key["salt"] if key else "0" * 32)
    if not hmac.compare_digest(actual, key["secret"] if key else "0" * 128) or not key:
        return {"error": "That sign-in did not match an account."}, None, 401
    db.execute("DELETE FROM account_attempts WHERE bucket = ?", (bucket,))
    return {}, user, 200


def settings(db, user, data):
    if not profile(db, user)["account"]:
        raise ApiError(403, "Create an account to edit your profile.")
    visible = data.get("presence")
    logo = data.get("logo")
    if visible not in ("online", "hidden", "offline") or logo not in LOGOS:
        raise ApiError(400, "Choose a logo and presence setting.")
    name = text(data, "name", 36)
    db.execute("UPDATE sessions SET name = ? WHERE id = ?", (name, user))
    db.execute("""
        UPDATE accounts SET logo = ?, presence = ?, discoverable = ?, allow_dm = ? WHERE user = ?
    """, (logo, visible, int(data.get("discoverable") is True), int(data.get("allowDm") is True), user))
    if "shareInterface" in data:
        db.execute("""
            INSERT INTO presence_preferences VALUES (?,?) ON CONFLICT(user)
            DO UPDATE SET share_interface=excluded.share_interface
        """, (user, int(data["shareInterface"] is True)))
    return profile(db, user)


def resolve_presence_kind(row):
    """Determine how a visitor should be displayed based on their privacy setting and login state."""
    has_account = bool(row["accountUser"])
    github_linked = bool(row["githubLinked"])
    account_presence = row["accountPresence"] or "hidden"
    mode = row["privacyMode"] or "auto"

    if mode == "anonymous":
        return "anonymous"
    if mode == "guest":
        return "guest"
    if mode in ("account", "github"):
        if not has_account:
            return "guest"
        return "github" if github_linked else "account"
    # Auto default respects account hidden/offline settings strictly.
    if has_account:
        if account_presence != "online":
            return "anonymous"
        return "github" if github_linked else "account"
    return "guest"


def format_visitor(row, viewer_user, anon_index):
    """Build a privacy-safe live visitor entry for the online roster."""
    kind = resolve_presence_kind(row)
    is_you = row["userId"] == viewer_user
    if kind == "anonymous":
        return {
            "id": f"anon:{anon_index}",
            "label": "Anonymous",
            "logo": "🕶️",
            "kind": "anonymous",
            "section": row["section"],
            "isYou": is_you,
        }
    device = decode_device(row["device_json"])
    if kind == "guest":
        guest_name = (row["sessionName"] or "").strip() or "Guest"
        entry = {
            "id": f"guest:{row['userId'][:12]}",
            "label": guest_name,
            "logo": "👤",
            "kind": "guest",
            "section": row["section"],
            "isYou": is_you,
        }
        if device:
            entry["device"] = device
        return entry
    entry = {
        "id": f"u:{row['handle']}",
        "label": (row["sessionName"] or "").strip() or row["handle"],
        "handle": row["handle"],
        "logo": row["logo"] or "🌱",
        "kind": kind,
        "section": row["section"],
        "isYou": is_you,
    }
    if device:
        entry["device"] = device
    return entry


def save_presence_privacy(db, user, raw_mode):
    if not isinstance(raw_mode, str) or raw_mode not in PRIVACY_MODES:
        return None
    normalized = "account" if raw_mode == "github" else raw_mode
    db.execute("""
        INSERT INTO presence_privacy (user, mode, updated)
        VALUES (?, ?, ?)
        ON CONFLICT(user) DO UPDATE
        SET mode = excluded.mode, updated = excluded.updated
    """, (user, normalized, int(time.time())))
    return normalized


def _active_visitors(db, user, now):
    visitor_rows = db.execute("""
        SELECT p.user AS userId,
               p.section,
               s.name AS sessionName,
               a.user AS accountUser,
               a.handle,
               a.logo,
               a.presence AS accountPresence,
               COALESCE(pp.mode, 'auto') AS privacyMode,
               CASE WHEN ca.user IS NOT NULL THEN 1 ELSE 0 END AS githubLinked,
               CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json
        FROM site_presence p
        JOIN sessions s ON s.id = p.user
        LEFT JOIN accounts a ON a.user = p.user
        LEFT JOIN presence_privacy pp ON pp.user = p.user
        LEFT JOIN connected_accounts ca ON ca.user = p.user AND ca.provider = 'github'
        LEFT JOIN user_devices ud ON ud.user = p.user
        WHERE p.seen >= ?
        ORDER BY (p.user = ?) DESC, p.seen DESC
        LIMIT 40
    """, (now - PRESENT, user)).fetchall()
    visitors = []
    viewer = {"privacyMode": "auto", "hasAccount": False, "hasGithub": False}
    anon_counter = 0
    for row in visitor_rows:
        if row["userId"] == user:
            viewer = {
                "privacyMode": row["privacyMode"] or "auto",
                "hasAccount": bool(row["accountUser"]),
                "hasGithub": bool(row["githubLinked"]),
            }
        if resolve_presence_kind(row) == "anonymous":
            anon_counter += 1
        visitors.append(format_visitor(row, user, anon_counter))
    return visitors, viewer


def _commons_people(db, user, now):
    rows = db.execute("""
        SELECT COALESCE(a.handle, '') AS handle,
               COALESCE(a.logo, '👤') AS logo,
               s.name AS name,
               (a.user IS NULL) AS isGuest,
               p.user AS userId,
               p.x, p.y,
               CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json
        FROM site_presence p
        JOIN sessions s ON s.id = p.user
        LEFT JOIN accounts a ON a.user = p.user
        LEFT JOIN user_devices ud ON ud.user = p.user
        WHERE p.section = 'commons' AND p.x IS NOT NULL AND p.seen >= ?
          AND (a.user IS NULL OR a.presence = 'online')
          AND p.user != ? ORDER BY p.seen DESC LIMIT 50
    """, (now - PRESENT, user))
    people_list = []
    for row in rows:
        item = {
            "handle": row["handle"],
            "logo": row["logo"],
            "name": row["name"],
            "isGuest": bool(row["isGuest"]),
            "id": row["handle"] or f"guest:{row['userId'][:12]}",
            "x": row["x"],
            "y": row["y"],
        }
        device = decode_device(row["device_json"])
        if device:
            item["device"] = device
        people_list.append(item)
    return people_list


def ping(db, user, data):
    if data.get("leave") is True:
        db.execute("DELETE FROM site_presence WHERE user = ?", (user,))
        return {"left": True}
    client = data.get("_session_interface")
    section = "cli" if client == "cli" else data.get("section")
    if not isinstance(section, str) or section not in SECTIONS or (section == "cli" and client != "cli"):
        raise ApiError(400, "Choose a playground section.")
    position = None, None
    if section == "commons" and "x" in data:
        x, y = data.get("x"), data.get("y")
        if any(type(coordinate) not in (int, float) or not -24 <= coordinate <= 24 for coordinate in (x, y)):
            raise ApiError(400, "Choose a position inside the Commons.")
        position = x, y
    now = int(time.time())
    if "device" in data:
        save_device(db, user, data.get("device"))
    if "privacyMode" in data:
        save_presence_privacy(db, user, data.get("privacyMode"))
    global _last_presence_cleanup
    if now - _last_presence_cleanup >= PRESENCE_CLEANUP_INTERVAL:
        _last_presence_cleanup = now
        db.execute("DELETE FROM site_presence WHERE seen < ?", (now - PRESENT * 4,))
    db.execute("""
        INSERT INTO site_presence VALUES (?,?,?,?,?) ON CONFLICT(user) DO UPDATE
        SET section=excluded.section, seen=excluded.seen, x=excluded.x, y=excluded.y
    """, (user, section, now, *position))
    # Heartbeats are the busiest write. Save this one now so the read-only roster
    # queries below do not keep everyone else waiting for the write lock.
    db.execute("COMMIT")
    db.execute("BEGIN")
    counts = db.execute("SELECT section, COUNT(*) AS total FROM site_presence WHERE seen >= ? GROUP BY section",
                        (now - PRESENT,))
    sections = {row["section"]: row["total"] for row in counts}
    visitors, viewer = _active_visitors(db, user, now)
    result = {"sections": sections, "total": sum(sections.values()), "visitors": visitors, "viewer": viewer}
    if section == "commons":
        result["people"] = _commons_people(db, user, now)
    return result


def search(db, user, data):
    query = text(data, "q", 250).lower().lstrip("@")
    if len(query) < 2:
        raise ApiError(400, "Enter at least two characters.")
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,23}", query):
        raise ApiError(400, "Search by username.")
    rows = db.execute("""
        SELECT a.handle, a.logo, s.name, a.allow_dm AS canMessage,
        CASE WHEN a.presence = 'hidden' THEN NULL
             WHEN a.presence = 'online' AND p.seen >= ? THEN 'online' ELSE 'offline' END AS status,
        CASE WHEN a.presence='online' AND p.seen >= ? AND prefs.share_interface = 1
             THEN CASE WHEN p.section='cli' THEN 'cli' ELSE 'gui' END END AS interface,
        CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json
        FROM accounts a JOIN sessions s ON s.id = a.user LEFT JOIN site_presence p ON p.user = a.user
        LEFT JOIN presence_preferences prefs ON prefs.user=a.user
        LEFT JOIN user_devices ud ON ud.user = a.user
        WHERE a.discoverable = 1 AND substr(a.handle,1,?) = ? ORDER BY a.handle LIMIT 20
    """, (int(time.time()) - PRESENT, int(time.time()) - PRESENT, len(query), query))
    found = []
    for row in rows:
        item = dict(row)
        device = decode_device(item.pop("device_json", None))
        if device:
            item["device"] = device
        found.append(item)
    return {"people": found}


def direct(db, user, data):
    if not profile(db, user)["account"]:
        raise ApiError(403, "Sign in to send a direct message.")
    handle = field(data.get("handle"), "handle")
    target = db.execute("SELECT user FROM accounts WHERE handle = ? AND discoverable = 1 AND allow_dm = 1",
                        (handle,)).fetchone()
    if not target or target["user"] == user:
        raise ApiError(404, "This person is unavailable for direct messages.")
    pair = sorted((user, target["user"]))
    existing = db.execute("SELECT room FROM direct_rooms WHERE first_user = ? AND second_user = ?", pair).fetchone()
    if existing:
        return {"room": existing["room"]}
    room = secrets.token_urlsafe(12)
    db.execute("INSERT INTO rooms VALUES (?, 'Direct message', 'individual', NULL)", (room,))
    db.executemany("INSERT INTO members VALUES (?,?,0)", [(room, member) for member in pair])
    db.execute("INSERT INTO direct_rooms VALUES (?,?,?)", (*pair, room))
    return {"room": room}
