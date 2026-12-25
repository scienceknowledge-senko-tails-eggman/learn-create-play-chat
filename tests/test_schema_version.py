"""Production only updates its database when SCHEMA_VERSION in vercel_db.py goes up.

If a table or column changes but the version stays the same, the live site keeps the old
tables and crashes when it reads the new column. This test catches that before merging.
"""
import hashlib
import importlib
import pathlib
import sqlite3
import sys
import types
import unittest
from unittest import mock

COMMUNITY = pathlib.Path(__file__).resolve().parents[1] / "community"
sys.path.insert(0, str(COMMUNITY))

# When you change the database tables: bump SCHEMA_VERSION in community/vercel_db.py,
# then set both values below to the new version and the fingerprint this test prints.
EXPECTED_VERSION = 17
EXPECTED_FINGERPRINT = "b2df57db706e505e"


def load_vercel_db():
    fake_libsql = types.ModuleType("libsql")
    fake_libsql.Error = type("Error", (Exception,), {})
    fake_libsql.connect = lambda *args, **kwargs: None
    with mock.patch.dict(sys.modules, {"libsql": fake_libsql}):
        sys.modules.pop("vercel_db", None)
        module = importlib.import_module("vercel_db")
        sys.modules.pop("vercel_db", None)
    return module


def schema_fingerprint(vercel_db):
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.executescript(vercel_db.APP_SCHEMA)
    vercel_db.server.uploads.migrate(db)
    vercel_db.server.governance.migrate(db)
    vercel_db.server.themes.migrate(db)
    tables = [row["name"] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")]
    columns = [f"{table}.{row['name']}" for table in tables
               for row in db.execute(f"PRAGMA table_info({table})")]
    db.close()
    return hashlib.sha256("\n".join(sorted(columns)).encode()).hexdigest()[:16]


class SchemaVersionTest(unittest.TestCase):
    def test_table_changes_come_with_a_new_schema_version(self):
        vercel_db = load_vercel_db()
        fingerprint = schema_fingerprint(vercel_db)
        message = (f"The database tables changed (fingerprint {fingerprint}). Bump SCHEMA_VERSION in "
                   "community/vercel_db.py, then update EXPECTED_VERSION and EXPECTED_FINGERPRINT in this test.")
        self.assertEqual(fingerprint, EXPECTED_FINGERPRINT, message)
        self.assertEqual(vercel_db.SCHEMA_VERSION, EXPECTED_VERSION, message)


if __name__ == "__main__":
    unittest.main()
