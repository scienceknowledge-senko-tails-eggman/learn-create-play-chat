"""Account identity, private contact lookup, and short-lived community presence."""
import hashlib
import hmac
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
"""
LOGOS = ("🌱", "🪁", "🍊", "💎", "🌙", "🤖", "🎧", "🎨", "🎲", "🦋")
METHODS = ("password", "pattern", "pictures", "tones", "puzzle")
SECTIONS = frozenset({
    "home", "games", "commons", "community", "computer", "feedback", "languages",
    "media", "religion", "sessions", "study", "task", "themes", "uploads", "godot", "account",
})
LIFETIME = 90 * 86400
PRESENT = 45


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_token(db, user):
    now = int(time.time())
    token = "a_" + secrets.token_urlsafe(32)
    db.execute("DELETE FROM account_sessions WHERE expires <= ?", (now,))
    db.execute("INSERT INTO account_sessions VALUES (?, ?, ?)", (digest(token), user, now + LIFETIME))
    return token


def account_session(db, cookie):
    if re.fullmatch(r"a_[a-zA-Z0-9_-]{43}", cookie):
        return db.execute("""
            SELECT s.id, s.name FROM account_sessions a JOIN sessions s ON s.id = a.user
            WHERE a.digest = ? AND a.expires > ?
        """, (digest(cookie), int(time.time()))).fetchone()
    return None


def profile(db, user):
    row = db.execute("SELECT * FROM accounts WHERE user = ?", (user,)).fetchone()
    if not row:
        return {"account": False, "name": db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]}
    contacts = {r["kind"] for r in db.execute("SELECT kind FROM account_contacts WHERE user = ?", (user,))}
    methods = [r["method"] for r in db.execute("SELECT method FROM account_keys WHERE user = ?", (user,))]
    return {
        "account": True, "handle": row["handle"], "email": row["email"], "phone": row["phone"],
        "logo": row["logo"], "presence": row["presence"], "discoverable": bool(row["discoverable"]),
        "allowDm": bool(row["allow_dm"]), "methods": methods, "verified": sorted(contacts),
        "name": db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"],
    }


def field(value, kind):
    if isinstance(value, str):
        value = value.strip().lower()
        if kind == "handle" and re.fullmatch(r"[a-z0-9][a-z0-9_-]{2,23}", value):
            return value
        if kind == "email" and len(value) <= 250 and not any(c.isspace() for c in value):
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


def add_key(db, user, data):
    method = data.get("method")
    secret = text(data, "secret", 128)
    if method not in METHODS:
        raise ApiError(400, "Choose a sign-in method.")
    if method == "password" and len(secret) < 10:
        raise ApiError(400, "Use a password of at least 10 characters.")
    if method != "password" and (not re.fullmatch(r"[1-9]{10,24}", secret) or len(set(secret)) < 4):
        raise ApiError(400, "Use at least 10 entries and at least four different choices for a sequence.")
    salt = secrets.token_hex(16)
    db.execute("""
        INSERT INTO account_keys VALUES (?, ?, ?, ?)
        ON CONFLICT(user, method) DO UPDATE SET secret=excluded.secret, salt=excluded.salt
    """, (user, method, key_hash(secret, salt), salt))


def create(db, user, data):
    if profile(db, user)["account"]:
        raise ApiError(409, "This session already has an account.")
    handle = field(data.get("handle"), "handle")
    email = field(data["email"], "email") if data.get("email") else None
    phone = field(data["phone"], "phone") if data.get("phone") else None
    if db.execute("SELECT 1 FROM accounts WHERE handle = ? OR email = ? OR phone = ?", (handle, email, phone)).fetchone():
        raise ApiError(409, "Choose a different username or use your existing account.")
    db.execute("INSERT INTO accounts(user,handle,email,phone) VALUES (?,?,?,?)", (user, handle, email, phone))
    add_key(db, user, data)
    return profile(db, user), session_token(db, user)


def save_method(db, user, data):
    if not profile(db, user)["account"]:
        raise ApiError(403, "Create an account before adding sign-in methods.")
    add_key(db, user, data)
    return profile(db, user)


def login(db, data):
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
    return profile(db, user), session_token(db, user), 200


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
    return profile(db, user)


def ping(db, user, data):
    section = data.get("section")
    if section not in SECTIONS:
        raise ApiError(400, "Choose a playground section.")
    position = None, None
    if section == "commons" and "x" in data:
        x, y = data.get("x"), data.get("y")
        if any(type(v) not in (int, float) or not -24 <= v <= 24 for v in (x, y)):
            raise ApiError(400, "Choose a position inside the Commons.")
        position = x, y
    now = int(time.time())
    db.execute("DELETE FROM site_presence WHERE seen < ?", (now - PRESENT * 4,))
    db.execute("""
        INSERT INTO site_presence VALUES (?,?,?,?,?) ON CONFLICT(user) DO UPDATE
        SET section=excluded.section, seen=excluded.seen, x=excluded.x, y=excluded.y
    """, (user, section, now, *position))
    counts = db.execute("SELECT section, COUNT(*) AS total FROM site_presence WHERE seen >= ? GROUP BY section",
                        (now - PRESENT,))
    sections = {row["section"]: row["total"] for row in counts}
    result = {"sections": sections, "total": sum(sections.values())}
    if section == "commons":
        rows = db.execute("""
            SELECT a.handle, a.logo, p.x, p.y FROM site_presence p
            JOIN accounts a ON a.user = p.user
            WHERE p.section = 'commons' AND p.x IS NOT NULL AND p.seen >= ?
              AND a.presence = 'online' AND p.user != ? ORDER BY p.seen DESC LIMIT 50
        """, (now - PRESENT, user))
        result["people"] = [dict(row) for row in rows]
    return result


def search(db, user, data):
    query = text(data, "q", 250).lower().lstrip("@")
    if len(query) < 2:
        raise ApiError(400, "Enter at least two characters.")
    kind = "email" if "@" in query else "phone" if query.startswith("+") else "handle"
    if kind == "handle":
        pattern = field(query, kind) if len(query) > 2 else query
        predicate, values = "substr(a.handle,1,?) = ?", [len(pattern), pattern]
    else:
        predicate, values = """EXISTS (SELECT 1 FROM account_contacts c
            WHERE c.user = a.user AND c.kind = ? AND c.value = ?)""", [kind, field(query, kind)]
    rows = db.execute(f"""
        SELECT a.handle, a.logo, s.name, a.allow_dm AS canMessage,
        CASE WHEN a.presence = 'hidden' THEN NULL
             WHEN a.presence = 'online' AND p.seen >= ? THEN 'online' ELSE 'offline' END AS status
        FROM accounts a JOIN sessions s ON s.id = a.user LEFT JOIN site_presence p ON p.user = a.user
        WHERE a.discoverable = 1 AND {predicate} ORDER BY a.handle LIMIT 20
    """, (int(time.time()) - PRESENT, *values))
    return {"people": [dict(row) for row in rows]}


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
