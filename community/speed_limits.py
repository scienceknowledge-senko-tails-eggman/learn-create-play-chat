"""
Shared Core — Speed limits
What it does: Counts how often one person does something, so nobody can flood the site by clicking, typing or using a bot.
Branch: main
Connects to: server.py, governance.py, api_validation.py
"""
from collections import namedtuple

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
