"""
Shared Core — Database on Vercel
What it does: Lets the community server use a lasting Turso database on the live site.
Branch: main
Connects to: server.py, api/index.py
"""
import os
import re
import sqlite3
from threading import Lock, RLock

import libsql
import server


class Row(dict):
    def __getitem__(self, key):
        if isinstance(key, int):
            return tuple(self.values())[key]
        return super().__getitem__(key)


class Cursor:
    def __init__(self, cursor):
        self.cursor = cursor
        self.columns = [column[0] for column in cursor.description or ()]
        self.rowcount = cursor.rowcount

    def __iter__(self):
        while (row := self.fetchone()) is not None:
            yield row

    def fetchone(self):
        row = self.cursor.fetchone()
        return Row(zip(self.columns, row)) if row is not None else None

    def fetchall(self):
        return list(self)


def query(operation, *args):
    try:
        return operation(*args)
    except (libsql.Error, ValueError) as error:
        raise sqlite3.OperationalError("Remote database operation failed") from error


# libsql 0.1.x keeps Python's GIL while it waits on the network. If two requests in one
# worker both want Turso's write lock, the waiting one freezes the whole worker, so the
# one holding the lock can never send COMMIT. Turso then drops it as idle after about
# 10 seconds, and the pile-up caused 30-90 second hangs and 503s. Writers in one worker
# take turns here instead; reads never wait. Other workers are separate processes, so
# Turso's own lock handles them normally.
WRITE_LOCK = RLock()
WRITE_WAIT_SECONDS = 20
WRITE_STATEMENT = re.compile(r"(BEGIN\s+(IMMEDIATE|EXCLUSIVE)|INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b", re.I)
TRANSACTION_START = re.compile(r"BEGIN\b", re.I)
TRANSACTION_END = re.compile(r"(COMMIT|END|ROLLBACK)\b", re.I)


class Connection:
    def __init__(self, database, token):
        self.holds_write_lock = False
        self.in_transaction = False
        self.checks_links = False
        try:
            self.connection = libsql.connect(database, auth_token=token, timeout=15, isolation_level=None)
        except (libsql.Error, ValueError) as error:
            raise sqlite3.OperationalError("Remote database connection failed") from error

    def check_links_before_writing(self, sql):
        """Turn on the checks that keep linked rows together, like a post and its files.

        Only writes need them, and each question is a trip over the network, so pages that only
        read skip it. SQLite ignores this setting inside a transaction, so it must come first.
        """
        if self.checks_links or self.in_transaction or not WRITE_STATEMENT.match(sql.lstrip()):
            return
        query(self.connection.execute, "PRAGMA foreign_keys = ON", ())
        self.checks_links = True

    def wait_for_write_turn(self, sql):
        statement = sql.lstrip()
        if TRANSACTION_START.match(statement):
            self.in_transaction = True
        if self.holds_write_lock or not WRITE_STATEMENT.match(statement):
            return
        if not WRITE_LOCK.acquire(timeout=WRITE_WAIT_SECONDS):
            raise sqlite3.OperationalError("Database is busy")
        self.holds_write_lock = True

    def finish_statement(self, sql):
        if TRANSACTION_END.match(sql.strip()):
            self.in_transaction = False
        if not self.in_transaction:
            self.release_write_turn()

    def release_write_turn(self):
        self.in_transaction = False
        if self.holds_write_lock:
            self.holds_write_lock = False
            WRITE_LOCK.release()

    def execute(self, sql, parameters=()):
        self.check_links_before_writing(sql)
        self.wait_for_write_turn(sql)
        try:
            return Cursor(query(self.connection.execute, sql, parameters))
        finally:
            self.finish_statement(sql)

    def executemany(self, sql, rows):
        # The native SDK takes a materialized sequence of bind values.
        if rows := list(rows):
            self.check_links_before_writing(sql)
            self.wait_for_write_turn(sql)
            try:
                query(self.connection.executemany, sql, rows)
            finally:
                self.finish_statement(sql)

    def __enter__(self):
        return self

    def __exit__(self, kind, value, trace):
        try:
            if kind is None:
                return query(self.connection.__exit__, kind, value, trace)
            try:
                self.connection.__exit__(kind, value, trace)
            except (libsql.Error, ValueError):
                pass
            return False
        finally:
            self.release_write_turn()

    def close(self):
        try:
            self.connection.close()
        finally:
            self.release_write_turn()


APP_SCHEMA = (
    server.SCHEMA + server.practice.SCHEMA + server.study.SCHEMA
    + server.people.SCHEMA + server.identity.SCHEMA + server.feedback.SCHEMA + server.governance.SCHEMA
    + server.town_square.SCHEMA + server.homepage_layouts.SCHEMA
    + server.uploads.SCHEMA + server.discussion.SCHEMA + server.themes.SCHEMA + server.sync_data.SCHEMA
    + "CREATE TABLE IF NOT EXISTS app_schema (id INTEGER PRIMARY KEY, version INTEGER NOT NULL);"
    + "CREATE TABLE IF NOT EXISTS hosted_ai_limits (bucket TEXT PRIMARY KEY, used INTEGER NOT NULL, expires INTEGER NOT NULL);"
    + "CREATE INDEX IF NOT EXISTS hosted_ai_expiry ON hosted_ai_limits (expires);"
)
SCHEMA_VERSION = 19


class Database:
    def __init__(self):
        self.lock = Lock()
        self.ready = False

    def open(self):
        url = os.getenv("TURSO_DATABASE_URL", "")
        token = os.getenv("TURSO_AUTH_TOKEN", "")
        local = os.getenv("ONE_STEP_VERCEL_LOCAL_DB")
        if local and not os.getenv("VERCEL"):
            return Connection(local, "")
        if not url.startswith(("libsql://", "https://")) or not token:
            raise sqlite3.OperationalError("Turso configuration is missing")
        return Connection(url, token)

    def initialize(self, existing=None):
        if self.ready:
            return existing
        with self.lock:
            if self.ready:
                return existing
            db = existing or self.open()
            try:
                tables = {
                    row["name"]
                    for row in db.execute(
                        "SELECT name FROM sqlite_master WHERE type = 'table' "
                        "AND name IN ('app_schema', 'presence_preferences', 'presence_sessions', 'presence_privacy', 'governance_logs', 'homepage_layouts', 'user_devices', 'room_destinations', 'bridge_messages')"
                    )
                }
                if "app_schema" in tables:
                    version = db.execute("SELECT version FROM app_schema WHERE id = 1").fetchone()
                    if version and version["version"] > SCHEMA_VERSION:
                        raise sqlite3.OperationalError("Database schema requires a newer app build")
                    expected = {"app_schema", "presence_preferences", "presence_sessions", "presence_privacy", "governance_logs", "homepage_layouts", "user_devices", "room_destinations", "bridge_messages"}
                    if version and version["version"] == SCHEMA_VERSION and expected.issubset(tables):
                        self.ready = True
                        return db
                with db:
                    db.execute("BEGIN IMMEDIATE")
                    for statement in APP_SCHEMA.split(";"):
                        if statement.strip():
                            db.execute(statement)
                    server.uploads.migrate(db)
                    server.governance.migrate(db)
                    server.themes.migrate(db)
                    server.guest_cleanup.migrate(db)
                    db.executemany("INSERT OR IGNORE INTO rooms VALUES (?, ?, ?, ?)", server.ROOMS)
                    db.execute("DELETE FROM rooms WHERE id IN (SELECT id FROM archived_rooms)")
                    db.execute("""
                        INSERT INTO app_schema VALUES (1, ?)
                        ON CONFLICT(id) DO UPDATE SET version = excluded.version
                        WHERE app_schema.version < excluded.version
                    """, (SCHEMA_VERSION,))
                self.ready = True
                return db
            except Exception:
                db.close()
                raise

    def connect(self):
        if not self.ready:
            db = self.initialize()
            if db is not None:
                return db
        return self.open()
