"""Use the community SQL with a durable Turso connection on Vercel."""
from contextlib import closing
import os
import sqlite3
from threading import Lock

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


class Connection:
    def __init__(self, database, token):
        try:
            self.connection = libsql.connect(database, auth_token=token, timeout=15, isolation_level=None)
        except (libsql.Error, ValueError) as error:
            raise sqlite3.OperationalError("Remote database connection failed") from error
        try:
            self.execute("PRAGMA foreign_keys = ON")
        except sqlite3.Error:
            self.close()
            raise

    def execute(self, sql, parameters=()):
        return Cursor(query(self.connection.execute, sql, parameters))

    def executemany(self, sql, rows):
        # The native SDK takes a materialized sequence of bind values.
        if rows := list(rows):
            query(self.connection.executemany, sql, rows)

    def __enter__(self):
        return self

    def __exit__(self, kind, value, trace):
        if kind is None:
            return query(self.connection.__exit__, kind, value, trace)
        try:
            self.connection.__exit__(kind, value, trace)
        except (libsql.Error, ValueError):
            pass
        return False

    def close(self):
        self.connection.close()


APP_SCHEMA = (
    server.SCHEMA + server.practice.SCHEMA + server.study.SCHEMA
    + server.people.SCHEMA + server.identity.SCHEMA + server.feedback.SCHEMA + server.governance.SCHEMA
    + server.homepage_layouts.SCHEMA
    + server.uploads.SCHEMA + server.discussion.SCHEMA + server.themes.SCHEMA + server.sync_data.SCHEMA
    + "CREATE TABLE IF NOT EXISTS app_schema (id INTEGER PRIMARY KEY, version INTEGER NOT NULL);"
    + "CREATE TABLE IF NOT EXISTS hosted_ai_limits (bucket TEXT PRIMARY KEY, used INTEGER NOT NULL, expires INTEGER NOT NULL);"
    + "CREATE INDEX IF NOT EXISTS hosted_ai_expiry ON hosted_ai_limits (expires);"
)
SCHEMA_VERSION = 9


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
                        "AND name IN ('app_schema', 'presence_preferences', 'presence_privacy', 'governance_logs', 'homepage_layouts', 'user_devices')"
                    )
                }
                if "app_schema" in tables:
                    version = db.execute("SELECT version FROM app_schema WHERE id = 1").fetchone()
                    if version and version["version"] > SCHEMA_VERSION:
                        raise sqlite3.OperationalError("Database schema requires a newer app build")
                    expected = {"app_schema", "presence_preferences", "presence_privacy", "governance_logs", "homepage_layouts", "user_devices"}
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
