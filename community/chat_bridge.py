"""
Chat — Discord and Telegram bridge
What it does: Copies messages between our two linked rooms and the real Discord channel and Telegram group.
Branch: pillar/chat
Connects to: server.py, vercel_db.py, tools/connect_telegram.py
"""
from contextlib import closing
from datetime import datetime
from http.client import HTTPException
import hashlib
import hmac
import json
import os
import re
import time
from urllib.request import Request, urlopen

from api_validation import ApiError, text

SCHEMA = """
CREATE TABLE IF NOT EXISTS bridge_rooms (
    room TEXT PRIMARY KEY, checked INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bridge_messages (
    message INTEGER PRIMARY KEY, room TEXT NOT NULL, source TEXT NOT NULL, UNIQUE (room, source)
);
"""

# Only these two public listings use our bots. Every other listing stays a plain link.
CONNECTED_LINKS = {
    "discord": "https://discord.gg/cBCdzYyTmP",
    "telegram": "https://t.me/+61jXFxXLygZjYmE0",
}
# The bot key, and the channel or group that the bot works in.
SETTINGS = {
    "discord": ("DISCORD_BOT_TOKEN", "DISCORD_CHANNEL_ID"),
    "telegram": ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"),
}
HOST_NAMES = {"discord": "Discord", "telegram": "Telegram"}
WEBHOOK_PATH = "/api/bridge/telegram"
DISCORD_CHECK_SECONDS = 4
DISCORD_PAGE = 50
KEPT_MESSAGES = 200
LONGEST_MESSAGE = 4000
MESSAGES_PER_MINUTE = 10
SITE_MESSAGES_PER_MINUTE = 30
# Discord marks ordinary messages as 0 and replies as 19. Others are notices, like "joined the server".
DISCORD_PERSON_TYPES = (0, 19)
TELEGRAM_ATTACHMENTS = {
    "photo": "Photo", "video": "Video", "voice": "Voice message", "audio": "Audio", "document": "File",
    "sticker": "Sticker", "animation": "GIF", "video_note": "Video message", "location": "Location", "poll": "Poll",
}


def settings(provider):
    """Return the bot key and channel, or None while the bot is not set up."""
    values = tuple(os.getenv(name, "").strip() for name in SETTINGS.get(provider, ()))
    return values if values and all(values) else None


def is_connected(provider, link):
    return bool(provider and CONNECTED_LINKS.get(provider) == link and settings(provider))


def send_json(url, payload=None, headers=None):
    """Call Discord or Telegram. Errors never include the address, because Telegram puts the bot key in it."""
    body = json.dumps(payload).encode() if payload is not None else None
    request = Request(url, data=body, headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urlopen(request, timeout=7) as response:
            return json.load(response)
    except (OSError, ValueError, HTTPException):
        raise ApiError(502, "The chat app did not answer. Try again.") from None


def discord_request(query="", payload=None):
    token, channel = settings("discord")
    return send_json(f"https://discord.com/api/v10/channels/{channel}/messages{query}", payload, {
        "Authorization": "Bot " + token,
        # Discord refuses bots that do not use this name format.
        "User-Agent": "DiscordBot (https://learn-create-play-chat.vercel.app, 1.0)",
    })


def telegram_request(token, method, payload):
    # A bot key is digits, a colon, then letters, digits, "_" or "-". Nothing else may enter the address.
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token):
        raise ApiError(503, "The Telegram bot key is not valid.")
    return send_json(f"https://api.telegram.org/bot{token}/{method}", payload)["result"]


def telegram_source(chat, message_id):
    return f"{chat}:{message_id}"


def telegram_secret(token):
    """Telegram repeats this value in every delivery, which proves the delivery is real."""
    return hmac.new(token.encode(), b"telegram deliveries", hashlib.sha256).hexdigest()


def read_discord_text(message):
    body = message.get("content") or ""
    for person in message.get("mentions", []):
        name = person.get("global_name") or person.get("username") or "member"
        body = body.replace(f"<@{person['id']}>", "@" + name).replace(f"<@!{person['id']}>", "@" + name)
    # Custom emoji look like <:wave:123> or <a:wave:123>. Keep only :wave:.
    body = re.sub(r"<a?(:\w+:)\d+>", r"\1", body)
    files = [f"[File: {file.get('filename', 'attachment')}]" for file in message.get("attachments", [])]
    return "\n".join(part for part in (body, *files) if part)[:LONGEST_MESSAGE]


def read_discord_messages(messages):
    """Turn Discord's newest-first list into our own oldest-first list. Bots are skipped, so nothing loops."""
    found = []
    for message in reversed(messages):
        author = message.get("author", {})
        body = read_discord_text(message)
        if author.get("bot") or message.get("type") not in DISCORD_PERSON_TYPES or not body:
            continue
        found.append({
            "source": message["id"], "body": body,
            "author": author.get("global_name") or author.get("username") or "Discord member",
            "created": int(datetime.fromisoformat(message["timestamp"]).timestamp() * 1000),
        })
    return found


def read_telegram_message(message):
    author = message.get("from", {})
    attachment = next((f"[{label}]" for key, label in TELEGRAM_ATTACHMENTS.items() if key in message), "")
    body = "\n".join(part for part in (message.get("text") or message.get("caption") or "", attachment) if part)
    if author.get("is_bot") or not body:
        return None
    name = " ".join(part for part in (author.get("first_name"), author.get("last_name")) if part)
    return {
        "source": telegram_source(message["chat"]["id"], message["message_id"]),
        "body": body[:LONGEST_MESSAGE], "author": name or "Telegram member", "created": message["date"] * 1000,
    }


def store_message(db, room, provider, message, user=None):
    if db.execute("SELECT 1 FROM bridge_messages WHERE room = ? AND source = ?", (room, message["source"])).fetchone():
        return
    # Messages written on this site are ordinary ones. The kind labels those written elsewhere.
    kind = "person" if user else provider
    saved = db.execute("INSERT INTO messages (room, author, body, kind, created) VALUES (?,?,?,?,?) RETURNING id",
                       (room, message["author"], message["body"], kind, message["created"])).fetchone()
    db.execute("INSERT INTO bridge_messages VALUES (?,?,?)", (saved["id"], room, message["source"]))
    if user:
        db.execute("INSERT INTO message_profiles VALUES (?,?)", (saved["id"], user))


def remove_message(db, message_id):
    db.execute("DELETE FROM message_profiles WHERE message = ?", (message_id,))
    db.execute("DELETE FROM bridge_messages WHERE message = ?", (message_id,))
    db.execute("DELETE FROM messages WHERE id = ?", (message_id,))


def remove_old_messages(db, room):
    for row in db.execute("SELECT id FROM messages WHERE room = ? ORDER BY id DESC LIMIT -1 OFFSET ?",
                          (room, KEPT_MESSAGES)).fetchall():
        remove_message(db, row["id"])


def store_discord_page(db, room, messages):
    """Save new messages, and remove ones that were deleted on Discord."""
    for message in read_discord_messages(messages):
        store_message(db, room, "discord", message)
    present = {int(message["id"]) for message in messages}
    if present:
        for row in db.execute("SELECT message, source FROM bridge_messages WHERE room = ?", (room,)).fetchall():
            source = int(row["source"])
            # Older or newer messages may simply be outside this page, so leave them alone.
            if min(present) < source < max(present) and source not in present:
                remove_message(db, row["message"])
    remove_old_messages(db, room)


def claim_discord_check(connect, room):
    """Let one visitor at a time ask Discord, so many visitors do not use up the bot's allowance."""
    now = int(time.time())
    latest = now - DISCORD_CHECK_SECONDS
    with closing(connect()) as db:
        row = db.execute("SELECT checked FROM bridge_rooms WHERE room = ?", (room,)).fetchone()
        if row and row["checked"] > latest:
            return False
        with db:
            db.execute("BEGIN IMMEDIATE")
            return bool(db.execute(
                "INSERT INTO bridge_rooms VALUES (?, ?) ON CONFLICT (room) DO UPDATE SET checked = excluded.checked "
                "WHERE checked <= ?", (room, now, latest)).rowcount)


def refresh_discord(connect, room):
    """Return False when Discord could not be reached. Saved messages still show."""
    if not claim_discord_check(connect, room):
        return True
    try:
        messages = discord_request(f"?limit={DISCORD_PAGE}")
    except ApiError:
        return False
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        store_discord_page(db, room, messages)
    return True


def check_sending_limit(db, room, user, limit=MESSAGES_PER_MINUTE):
    since = int((time.time() - 60) * 1000)
    sent = db.execute("SELECT COUNT(*) FROM messages JOIN message_profiles profile ON profile.message = messages.id "
                      "WHERE messages.room = ? AND profile.user = ? AND messages.created > ?",
                      (room, user, since)).fetchone()[0]
    if sent >= limit:
        raise ApiError(429, "You are sending messages quickly. Wait a minute, then try again.")


def send_message(provider, name, body):
    """Send one message through the bot and return its id on the other platform."""
    written = f"{name} (from the website): {body}"
    if provider == "discord":
        # An empty list stops @everyone and other mentions from notifying people.
        return discord_request(payload={"content": written, "allowed_mentions": {"parse": []}})["id"]
    token, chat = settings("telegram")
    sent = telegram_request(token, "sendMessage", {"chat_id": chat, "text": written})
    return telegram_source(chat, sent["message_id"])


def post_message(connect, room, provider, user, data):
    body = text(data, "message", 1500)
    with closing(connect()) as db:
        person = db.execute("SELECT sessions.name FROM sessions JOIN accounts ON accounts.user = sessions.id "
                            "WHERE sessions.id = ?", (user,)).fetchone()
        if not person:
            raise ApiError(403, f"Sign in to send messages to {HOST_NAMES[provider]}.")
        check_sending_limit(db, room, user)
    # Send before opening a database write, so a slow chat app never blocks other people.
    source = send_message(provider, person["name"], body)
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        store_message(db, room, provider, {
            "source": source, "body": body, "author": person["name"], "created": int(time.time() * 1000),
        }, user)
        remove_old_messages(db, room)


def receive_telegram(connect, secret, update):
    """Save a message that Telegram delivered to us."""
    configured = settings("telegram")
    if not configured or not hmac.compare_digest(secret.encode(), telegram_secret(configured[0]).encode()):
        raise ApiError(403, "That request is unavailable.")
    edited = update.get("edited_message")
    message = edited or update.get("message")
    if not isinstance(message, dict) or str(message.get("chat", {}).get("id")) != configured[1]:
        return
    details = read_telegram_message(message)
    if not details:
        return
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        room = db.execute("SELECT room FROM room_destinations WHERE provider = 'telegram' AND link = ?",
                          (CONNECTED_LINKS["telegram"],)).fetchone()
        if not room:
            return
        if edited:
            db.execute("UPDATE messages SET body = ? WHERE id = "
                       "(SELECT message FROM bridge_messages WHERE room = ? AND source = ?)",
                       (details["body"], room["room"], details["source"]))
            return
        store_message(db, room["room"], "telegram", details)
        remove_old_messages(db, room["room"])
