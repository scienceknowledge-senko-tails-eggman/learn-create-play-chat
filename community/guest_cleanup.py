"""
Home Pillar — Old guest visits
What it does: Removes guests who can never come back and who never made anything on the site.
Branch: main
Connects to: people.py, server.py, vercel_db.py
"""
import time

# A guest is only known by a browser cookie that lasts 90 days (LIFETIME in people.py).
# After that nobody can open the guest again. One extra week keeps us safely past the end.
GUEST_LIFETIME = 97 * 86400
GUESTS_PER_CLEANUP = 50

# A guest found in any of these made something or joined something, so that guest is always kept.
WORK_THAT_KEEPS_A_GUEST = (
    ("accounts", "user"), ("account_keys", "user"), ("account_sessions", "user"), ("account_contacts", "user"),
    ("connected_accounts", "user"), ("passkeys", "user"),
    ("rooms", "owner"), ("members", "user"), ("message_profiles", "user"), ("room_votes", "user"),
    ("direct_rooms", "first_user"), ("direct_rooms", "second_user"),
    ("study_docs", "owner"), ("study_members", "user"),
    ("learning_entries", "owner"), ("learning_comments", "author"), ("learning_reactions", "visitor"),
    ("learning_sessions", "host"), ("learning_players", "user"), ("learning_answers", "user"),
    ("theme_library", "owner"), ("homepage_layouts", "owner"), ("governance_votes", "voter"),
    ("square_ideas", "author"), ("square_idea_supports", "supporter"), ("square_comments", "author"),
    ("square_stewards", "user"), ("square_moderator_approvals", "steward"),
    ("square_moderator_approvals", "approver"), ("feedback_submissions", "visitor"),
)
# These only help the guest's own browser, so they leave together with the guest.
REMOVED_WITH_A_GUEST = (
    ("presence_sessions", "user"), ("presence_preferences", "user"), ("presence_privacy", "user"),
    ("user_devices", "user"), ("offline_receipts", "user"), ("lesson_progress", "user"),
    ("hidden", "user"), ("peers", "user"), ("identity_challenges", "user"), ("sessions", "id"),
)


def migrate(db):
    """Guests from before this table existed start their 90 days now."""
    db.execute("""
        INSERT OR IGNORE INTO guest_sessions
        SELECT id, ? FROM sessions WHERE id NOT IN (SELECT user FROM accounts)
    """, (int(time.time()),))


def remember_guest(db, user, now):
    db.execute("INSERT OR IGNORE INTO guest_sessions VALUES (?, ?)", (user, now))


def remove_old_guests(db, now):
    expired = [(row["user"],) for row in db.execute(
        "SELECT user FROM guest_sessions WHERE created < ? ORDER BY created LIMIT ?",
        (now - GUEST_LIFETIME, GUESTS_PER_CLEANUP)).fetchall()]
    if not expired:
        return
    marks = ", ".join("?" for _ in expired)
    has_work = " OR ".join(f"user IN (SELECT {column} FROM {table})" for table, column in WORK_THAT_KEEPS_A_GUEST)
    unused = [(row["user"],) for row in db.execute(
        f"SELECT user FROM guest_sessions WHERE user IN ({marks}) AND NOT ({has_work})",
        tuple(user for user, in expired)).fetchall()]
    for table, column in REMOVED_WITH_A_GUEST:
        db.executemany(f"DELETE FROM {table} WHERE {column} = ?", unused)
    # Guests who are kept leave this list too, so they are not checked again and again.
    db.executemany("DELETE FROM guest_sessions WHERE user = ?", expired)
