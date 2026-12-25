"""
Shared Core — Speed limits
What it does: Counts how often one person does something, so nobody can flood the site by clicking, typing or using a bot.
Branch: main
Connects to: server.py, governance.py, api_validation.py
"""
from collections import Counter, namedtuple
from threading import Lock

from api_validation import ApiError

# used is how often the action happened since the count started. The count starts again after expires.
SCHEMA = """
CREATE TABLE IF NOT EXISTS action_counts (
    bucket TEXT PRIMARY KEY, used INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS action_counts_expiry ON action_counts (expires);
"""

# At most `maximum` times in `seconds`.
Limit = namedtuple("Limit", "maximum seconds")
MINUTE, HOUR, DAY = 60, 60 * 60, 24 * 60 * 60

TOO_FAST = "That was very fast. Please wait a little, then try again."
SIGN_IN_TOO_OFTEN = "Too many attempts. Wait 15 minutes before signing in again."
# Each group shares one count for each person: (name, limits, message, addresses).
ROUTE_GROUPS = (
    ("public rooms", (Limit(5, HOUR), Limit(20, DAY)), TOO_FAST, ("/api/rooms/create",)),
    ("direct messages", (Limit(20, HOUR),), TOO_FAST, ("/api/direct/start",)),
    ("new spaces", (Limit(40, HOUR),), TOO_FAST, (
        "/api/individual", "/api/invites", "/api/study/create", "/api/study/invite", "/api/learning/create",
        "/api/themes/copy", "/api/activity/create")),
    ("shared work", (Limit(60, 10 * MINUTE),), TOO_FAST, ("/api/uploads/save",)),
    # Buttons that change what other people see, like a heart, a name or a steward role.
    ("public buttons", (Limit(60, 10 * MINUTE),), TOO_FAST, (
        "/api/name", "/api/uploads/react", "/api/rooms/delete", "/api/square/ideas/support", "/api/square/stewards",
        "/api/square/stewards/leave", "/api/square/stewards/approve")),
    ("calls", (Limit(60, 10 * MINUTE),), TOO_FAST, ("/api/voice/token", "/api/voice/join", "/api/activity/join")),
    ("sign in", (Limit(20, 15 * MINUTE),), SIGN_IN_TOO_OFTEN, (
        "/api/account/provider", "/api/account/passkey/begin", "/api/account/login", "/api/account/device/start")),
)
GROUP_BY_ROUTE = {route: group for group in ROUTE_GROUPS for route in group[3]}
# Everything else together. A person drawing, typing or sending saved offline work stays far below this.
EVERYDAY = ("everyday", (Limit(600, MINUTE),), TOO_FAST, ())
# These have their own limit, or the site itself sends them all the time, or they must always work (signing out).
NOT_COUNTED = frozenset({
    "/api/messages", "/api/comments/add", "/api/square/comments", "/api/square/ideas", "/api/presence", "/api/account/logout",
    "/api/voice/poll", "/api/voice/frame", "/api/voice/camera", "/api/voice/photo", "/api/voice/leave",
})
# A whole school can share one network address, so this is generous.
NEW_GUESTS = Limit(300, 10 * MINUTE)


def count_action(db, name, limits, message, now):
    """Count one action, or raise "too many" with this message. The caller holds a write transaction.

    An action that fails is rolled back together with its count, so mistakes never use up a limit.
    """
    for limit in limits:
        counted = db.execute("""
            INSERT INTO action_counts VALUES (?, 1, ?)
            ON CONFLICT (bucket) DO UPDATE SET
                used = CASE WHEN expires <= ? THEN 1 ELSE used + 1 END,
                expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END
            WHERE used < ? OR expires <= ?
            RETURNING used
        """, (f"{name}:{limit.seconds}", now + limit.seconds, now, now, limit.maximum, now)).fetchall()
        if not counted:
            raise ApiError(429, message)
        if counted[0]["used"] == 1:
            db.execute("DELETE FROM action_counts WHERE expires <= ?", (now,))


def count_route(db, user, route, now):
    """Count one request from this person. The caller holds a write transaction."""
    if route not in NOT_COUNTED:
        name, limits, message, _ = GROUP_BY_ROUTE.get(route, EVERYDAY)
        count_action(db, f"{name}:{user}", limits, message, now)


class NewGuests:
    """Limits how many new guests one network can make.

    Addresses are private, so they are only kept in memory and forgotten after a few minutes.
    """

    def __init__(self):
        self.lock = Lock()
        self.counts = Counter()
        self.forget_at = 0

    def count(self, address, now):
        if not address:
            return
        with self.lock:
            if now >= self.forget_at:
                self.counts.clear()
                self.forget_at = now + NEW_GUESTS.seconds
            if self.counts[address] >= NEW_GUESTS.maximum:
                raise ApiError(429, TOO_FAST)
            self.counts[address] += 1
