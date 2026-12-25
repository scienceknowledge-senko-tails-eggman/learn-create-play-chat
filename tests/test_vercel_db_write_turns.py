"""The hosted Turso connection lets one writer per worker hold the write lock at a time.

libsql 0.1.x blocks the whole Python worker while it waits on the network, so two
writers in one worker could freeze each other until Turso dropped the idle one.
"""
import importlib
import pathlib
import sys
import threading
import time
import types
import unittest
from unittest import mock

COMMUNITY = pathlib.Path(__file__).resolve().parents[1] / "community"
sys.path.insert(0, str(COMMUNITY))


class FakeNativeConnection:
    def __init__(self):
        self.statements = []

    def execute(self, sql, parameters=()):
        self.statements.append(sql.strip().split()[0].upper())
        return types.SimpleNamespace(description=None, rowcount=0, fetchone=lambda: None)

    def executemany(self, sql, rows):
        self.statements.append(sql.strip().split()[0].upper())

    def __exit__(self, kind, value, trace):
        self.statements.append("COMMIT" if kind is None else "ROLLBACK")

    def close(self):
        pass


def load_vercel_db():
    fake_libsql = types.ModuleType("libsql")
    fake_libsql.Error = type("Error", (Exception,), {})
    fake_libsql.connect = lambda *args, **kwargs: FakeNativeConnection()
    with mock.patch.dict(sys.modules, {"libsql": fake_libsql}):
        sys.modules.pop("vercel_db", None)
        module = importlib.import_module("vercel_db")
        sys.modules.pop("vercel_db", None)
    return module


class WriteTurnTest(unittest.TestCase):
    def setUp(self):
        self.vercel_db = load_vercel_db()
        self.connect = lambda: self.vercel_db.Connection("libsql://test", "token")

    def test_second_writer_waits_until_the_first_commits(self):
        first, second = self.connect(), self.connect()
        first.execute("BEGIN IMMEDIATE")
        first.execute("INSERT INTO sessions VALUES (?, ?)", ("a", "A"))
        events = []

        def write_second():
            second.execute("BEGIN IMMEDIATE")
            events.append("second began")
            second.execute("COMMIT")

        worker = threading.Thread(target=write_second)
        worker.start()
        time.sleep(0.2)
        self.assertEqual(events, [])
        first.execute("COMMIT")
        worker.join(2)
        self.assertEqual(events, ["second began"])
        self.assertFalse(first.holds_write_lock or second.holds_write_lock)

    def test_reads_do_not_wait_for_a_writer(self):
        writer, reader = self.connect(), self.connect()
        writer.execute("BEGIN IMMEDIATE")
        finished = threading.Event()

        def read():
            reader.execute("BEGIN")
            reader.execute("SELECT 1")
            reader.execute("COMMIT")
            finished.set()

        threading.Thread(target=read).start()
        self.assertTrue(finished.wait(2))
        writer.execute("COMMIT")

    def test_failed_or_closed_transactions_release_the_turn(self):
        connection = self.connect()
        with self.assertRaises(ValueError):
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                raise ValueError("request failed")
        self.assertFalse(connection.holds_write_lock)
        connection.execute("BEGIN IMMEDIATE")
        connection.close()
        self.assertFalse(connection.holds_write_lock)
        self.assertTrue(self.vercel_db.WRITE_LOCK.acquire(blocking=False))
        self.vercel_db.WRITE_LOCK.release()

    def test_single_autocommit_write_releases_right_away(self):
        connection = self.connect()
        connection.execute("DELETE FROM presence_sessions WHERE seen < ?", (0,))
        self.assertFalse(connection.holds_write_lock)

    def test_link_checks_start_before_the_first_write_and_reads_skip_them(self):
        reader = self.connect()
        reader.execute("BEGIN")
        reader.execute("SELECT 1")
        self.assertEqual(reader.connection.statements, ["BEGIN", "SELECT"])
        writer = self.connect()
        writer.execute("BEGIN IMMEDIATE")
        writer.execute("DELETE FROM sessions")
        writer.execute("COMMIT")
        writer.executemany("DELETE FROM sessions WHERE id = ?", [("a",)])
        self.assertEqual(writer.connection.statements, ["PRAGMA", "BEGIN", "DELETE", "COMMIT", "DELETE"])

    def test_busy_worker_fails_fast_instead_of_hanging(self):
        holder, waiter = self.connect(), self.connect()
        holder.execute("BEGIN IMMEDIATE")
        result = {}

        def try_write():
            with mock.patch.object(self.vercel_db, "WRITE_WAIT_SECONDS", 0.1):
                try:
                    waiter.execute("INSERT INTO sessions VALUES (?, ?)", ("b", "B"))
                except self.vercel_db.sqlite3.OperationalError as error:
                    result["error"] = str(error)

        worker = threading.Thread(target=try_write)
        worker.start()
        worker.join(2)
        holder.execute("COMMIT")
        self.assertEqual(result.get("error"), "Database is busy")


if __name__ == "__main__":
    unittest.main()
