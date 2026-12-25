"""Test helper: signs a test person in with a GitHub account that is old enough to vote."""

LONG_AGO = 1_200_000_000  # The year 2008


def link_github(db, user, subject=None, created=LONG_AGO):
    subject = subject or f"github-{user}"
    db.execute("INSERT INTO connected_accounts VALUES ('github', ?, ?)", (subject, user))
    db.execute("INSERT INTO github_account_dates VALUES (?, ?)", (subject, created))
