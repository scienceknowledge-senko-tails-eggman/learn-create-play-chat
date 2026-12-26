"""
Home Pillar — Accounts and who is online
What it does: Keeps profiles, finds people by name, and shows who is here now.
Branch: main
Connects to: identity.py, server.py, guest_cleanup.py, pillars/chat/presence.js
"""
import hashlib
import hmac
import json
import re
import secrets
import time

from api_validation import ApiError, text
import guest_cleanup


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
CREATE TABLE IF NOT EXISTS guest_sessions (
    user TEXT PRIMARY KEY, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS guest_sessions_created ON guest_sessions (created);
CREATE TABLE IF NOT EXISTS presence_sessions (
    session_key TEXT PRIMARY KEY, user TEXT NOT NULL, section TEXT NOT NULL,
    seen INTEGER NOT NULL, active INTEGER NOT NULL, visit INTEGER NOT NULL,
    revision INTEGER NOT NULL, mode TEXT NOT NULL, badge_json TEXT,
    x REAL, y REAL
);
CREATE INDEX IF NOT EXISTS presence_session_user ON presence_sessions (user, active, seen);
CREATE INDEX IF NOT EXISTS presence_session_seen ON presence_sessions (active, seen);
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
DEVICE_OS = frozenset({"windows", "macos", "linux", "ios", "android", "watchos", "tvos", "wearos", "cli", "unknown"})
DEVICE_ARCH = frozenset({"arm64", "x64", "apple-silicon", "intel", ""})
DEVICE_BROWSERS = frozenset({
    "native-app", "chrome", "brave", "firefox", "safari", "edge", "arc",
    "vivaldi", "opera", "zen", "tor", "samsung", "chromium", "cli", "web", "",
})
SECTIONS = frozenset({
    "home", "games", "commons", "community", "computer", "feedback", "languages",
    "media", "religion", "sessions", "study", "task", "themes", "uploads", "godot", "account", "books", "dashboards",
    "terminal", "youtube", "music", "cli", "downloads", "atlas", "island",
})
LIFETIME = 90 * 86400
# Seconds without a check-in before someone counts as gone. Pages check in every 10 seconds (presence.js).
PRESENT = 25
PRESENCE_CLEANUP_INTERVAL = 180
_last_presence_cleanup = 0
# The last public check-in of each person. Someone shown as Anonymous or Guest must not
# appear online under their account name in search, rooms, or messages.
PUBLIC_PRESENCE = """(
    SELECT user, section, MAX(seen) AS seen FROM presence_sessions
    WHERE active = 1 AND mode NOT IN ('anonymous', 'guest') GROUP BY user
)"""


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


def hides_account(db, user, mode):
    """Anonymous hides everyone. Guest only hides something when there is an account behind it."""
    if mode == "guest":
        return db.execute("SELECT 1 FROM accounts WHERE user = ?", (user,)).fetchone() is not None
    return mode == "anonymous"


def hide_private_device(db, user):
    """Forget the device shown next to a private person's name, unless another page of theirs is public."""
    db.execute("""
        DELETE FROM user_devices WHERE user = ? AND NOT EXISTS (
            SELECT 1 FROM presence_sessions
            WHERE user = ? AND active = 1 AND seen >= ? AND mode NOT IN ('anonymous', 'guest'))
    """, (user, user, int(time.time()) - PRESENT))


def update_device(db, user, data):
    raw = data.get("device") if isinstance(data, dict) else None
    if raw is None and isinstance(data, dict):
        raw = data
    visible, badge = sanitize_device(raw)
    private_page = db.execute("SELECT mode FROM presence_sessions WHERE user = ? AND active = 1 AND seen >= ? "
                              "AND mode IN ('anonymous', 'guest') ORDER BY mode LIMIT 1",
                              (user, int(time.time()) - PRESENT)).fetchone()
    if visible and private_page and hides_account(db, user, private_page["mode"]):
        # The open page still shows the choice, but it is not saved next to the account.
        return {"visible": True, "device": badge}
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
    active = db.execute("SELECT section FROM presence_sessions WHERE user=? AND active=1 AND seen>=? ORDER BY seen DESC LIMIT 1",
                        (user, int(time.time())-PRESENT)).fetchone()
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


def format_visitor(row, is_you, anon_index):
    """Build a privacy-safe live visitor entry for the online roster."""
    kind = resolve_presence_kind(row)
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


def _active_visitors(db, session_key, now):
    # One browser session owns one current page. Multiple GitHub links must never multiply rows.
    rows = db.execute("""
        SELECT p.user AS userId, p.session_key, p.section, p.mode AS privacyMode,
               s.name AS sessionName, a.user AS accountUser, a.handle, a.logo,
               a.presence AS accountPresence, p.badge_json AS device_json,
               EXISTS (SELECT 1 FROM connected_accounts ca
                       WHERE ca.user = p.user AND ca.provider = 'github') AS githubLinked
        FROM presence_sessions p
        JOIN sessions s ON s.id = p.user
        LEFT JOIN accounts a ON a.user = p.user
        WHERE p.active = 1 AND p.seen >= ?
        ORDER BY (p.session_key = ?) DESC, p.seen DESC, p.rowid DESC
    """, (now - PRESENT, session_key))
    visitors = {}
    identities = set()
    sections = {}
    viewer = {"privacyMode": "auto", "hasAccount": False, "hasGithub": False}
    for row in rows:
        kind = resolve_presence_kind(row)
        current = row["session_key"] == session_key
        if current:
            viewer = {
                "privacyMode": row["privacyMode"], "kind": kind,
                "hasAccount": bool(row["accountUser"]),
                "hasGithub": bool(row["githubLinked"]),
            }
        # Only group publicly identified devices. Never connect an anonymous visit to a handle.
        key = (kind, row["userId"] if kind in ("github", "account") else row["session_key"])
        sections.setdefault(row["section"], set()).add(key)
        identities.add(key)
        if len(visitors) >= 40 and key not in visitors:
            continue
        if key not in visitors:
            visitors[key] = format_visitor(row, current, len(visitors) + 1)
        location = {"section": row["section"], "isYou": current}
        if kind != "anonymous" and row["device_json"]:
            location["device"] = decode_device(row["device_json"])
        visitors[key].setdefault("locations", []).append(location)
    return {
        "sections": {name: len(keys) for name, keys in sections.items()},
        "total": len(identities),
        "visitors": list(visitors.values()),
        "viewer": viewer,
    }


def _commons_people(db, user, now):
    rows = db.execute("""
        SELECT CASE WHEN p.mode = 'guest' THEN '' ELSE COALESCE(a.handle, '') END AS handle,
               CASE WHEN p.mode = 'guest' THEN '👤' ELSE COALESCE(a.logo, '👤') END AS logo,
               s.name AS name,
               (a.user IS NULL OR p.mode = 'guest') AS isGuest,
               p.user AS userId,
               p.x, p.y,
               p.badge_json AS device_json
        FROM presence_sessions p
        JOIN sessions s ON s.id = p.user
        LEFT JOIN accounts a ON a.user = p.user
        WHERE p.active = 1 AND p.mode != 'anonymous' AND p.section = 'commons' AND p.x IS NOT NULL AND p.seen >= ?
          AND (a.user IS NULL OR a.presence = 'online')
          AND p.user != ? ORDER BY p.seen DESC LIMIT 50
    """, (now - PRESENT, user))
    people_list = []
    seen_users = set()
    for row in rows:
        if row["userId"] in seen_users:
            continue
        seen_users.add(row["userId"])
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


def end_presence_session(db, user, session_key):
    # Keep a short-lived marker so a late request from the previous page cannot revive a guest.
    db.execute("""
        UPDATE presence_sessions SET active = 0, seen = ?, badge_json = NULL
        WHERE user = ? AND session_key = ?
    """, (int(time.time()), user, session_key))


def _older_visit(previous, visit, revision, now):
    if not previous or previous["seen"] < now - PRESENT:
        return False
    if visit != previous["visit"]:
        return visit < previous["visit"]
    if visit and not previous["active"]:
        return True
    return revision < previous["revision"]


def _repeat_visit(db, user, session_key, visit, revision, section, position, now):
    """Most check-ins only say "still here". They need one trip to the database instead of two."""
    return db.execute("""
        UPDATE presence_sessions SET section = ?, seen = ?, revision = ?, x = ?, y = ?
        WHERE session_key = ? AND user = ? AND active = 1 AND visit = ? AND revision <= ?
    """, (section, now, revision, *position, session_key, user, visit, revision)).rowcount > 0


def _record_visit(db, user, session_key, data, section, position, now):
    visit = data.get("visit", 0)
    revision = data.get("revision", 0)
    if any(type(value) is not int or not 0 <= value < 2**53 for value in (visit, revision)):
        raise ApiError(400, "Invalid page visit.")
    has_news = any(name in data for name in ("leave", "privacyMode", "device"))
    if not has_news and _repeat_visit(db, user, session_key, visit, revision, section, position, now):
        return True
    previous = db.execute("SELECT * FROM presence_sessions WHERE session_key = ?", (session_key,)).fetchone()
    leaving = data.get("leave") is True
    # A compact heartbeat may arrive on a fresh cookie. Never guess its privacy settings.
    if visit and not leaving and not previous and "privacyMode" not in data:
        return None
    if _older_visit(previous, visit, revision, now):
        return False
    mode = data.get("privacyMode")
    if not isinstance(mode, str) or mode not in PRIVACY_MODES:
        mode = previous["mode"] if previous else "auto"
    badge = previous["badge_json"] if previous else None
    has_details = not leaving and ("device" in data or "privacyMode" in data)
    private = has_details and hides_account(db, user, mode)
    if "device" in data and not leaving:
        if private:
            # Never save it next to the account, where search and messages would show it.
            visible, badge_details = sanitize_device(data["device"])
            device = badge_details if visible else None
        else:
            device = save_device(db, user, data["device"])["device"]
        badge = json.dumps(device) if device else None
    db.execute("""
        INSERT OR REPLACE INTO presence_sessions
        (session_key, user, section, seen, active, visit, revision, mode, badge_json, x, y)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
    """, (session_key, user, section, now, int(not leaving), visit, revision, mode, badge, *position))
    if private:
        hide_private_device(db, user)
    return True


def ping(db, user, data):
    session_key = data.get("_presence_session", user)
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
    recorded = _record_visit(db, user, session_key, data, section, position, now)
    if data.get("leave") is True:
        return {"left": recorded}
    global _last_presence_cleanup
    if now - _last_presence_cleanup >= PRESENCE_CLEANUP_INTERVAL:
        _last_presence_cleanup = now
        db.execute("DELETE FROM presence_sessions WHERE seen < ?", (now - PRESENT * 4,))
        guest_cleanup.remove_old_guests(db, now)
    # Release the write lock before reading the roster.
    db.execute("COMMIT")
    db.execute("BEGIN")
    result = _active_visitors(db, session_key, now)
    if recorded is None:
        result["needsDetails"] = True
    if section == "commons":
        result["people"] = _commons_people(db, user, now)
    return result


def search(db, user, data):
    query = text(data, "q", 250).lower().lstrip("@")
    if len(query) < 2:
        raise ApiError(400, "Enter at least two characters.")
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,23}", query):
        raise ApiError(400, "Search by username.")
    rows = db.execute(f"""
        SELECT a.handle, a.logo, s.name, a.allow_dm AS canMessage,
        CASE WHEN a.presence = 'hidden' THEN NULL
             WHEN a.presence = 'online' AND p.seen >= ? THEN 'online' ELSE 'offline' END AS status,
        CASE WHEN a.presence='online' AND p.seen >= ? AND prefs.share_interface = 1
             THEN CASE WHEN p.section='cli' THEN 'cli' ELSE 'gui' END END AS interface,
        CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json
        FROM accounts a JOIN sessions s ON s.id = a.user LEFT JOIN {PUBLIC_PRESENCE} p ON p.user = a.user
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
