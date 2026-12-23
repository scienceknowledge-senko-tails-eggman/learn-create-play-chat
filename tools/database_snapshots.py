"""
Tools — Database backups
What it does: Copies the local database to private storage, for hosts that lose their files on restart.
Branch: main
Connects to: ./start_hosted.py
"""
from contextlib import closing
import hashlib
import logging
import os
from pathlib import Path
import re
import shutil
import sqlite3
import tempfile
from threading import Event, Thread
import time

MARKER = re.compile(r"rooms-[0-9]{20}\.sha256")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


class DatabaseSnapshots:
    def __init__(self, database, bucket):
        self.database = database
        self.bucket = bucket
        # Some bind mounts use the same device ID as their parent.
        mount_path = str(bucket).replace(" ", "\\040")
        mounts = Path("/proc/self/mountinfo").read_text().splitlines()
        if not any(record.split()[4] == mount_path for record in mounts):
            raise RuntimeError("Mount the private persistence bucket at " + str(bucket))
        if not os.access(bucket, os.R_OK | os.W_OK):
            raise RuntimeError("The private persistence bucket must be readable and writable.")
        self.stop = Event()
        self.thread = Thread(target=self.run, name="sqlite-backups", daemon=True)
        self.saved_version = None

    def markers(self):
        return sorted((path for path in self.bucket.iterdir() if MARKER.fullmatch(path.name)), reverse=True)

    def restore(self):
        if self.database.exists():
            return
        candidates = self.markers()
        if not candidates:
            return
        with tempfile.TemporaryDirectory(dir=self.database.parent) as directory:
            candidate = Path(directory) / "restore.sqlite3"
            for marker in candidates:
                try:
                    expected = marker.read_text().strip()
                    shutil.copyfile(marker.with_suffix(".sqlite3"), candidate)
                    if digest(candidate) != expected:
                        continue
                    with closing(sqlite3.connect(candidate)) as connection:
                        if connection.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                            continue
                    candidate.replace(self.database)
                    return
                except (OSError, UnicodeError, sqlite3.Error):
                    continue
        raise RuntimeError("None of the saved database snapshots could be restored.")

    def save(self):
        if not self.database.exists():
            return
        wal = self.database.with_suffix(".sqlite3-wal")
        try:
            wal_version = wal.stat().st_mtime_ns
        except FileNotFoundError:
            wal_version = None
        version = (self.database.stat().st_mtime_ns, wal_version)
        if version == self.saved_version:
            return
        name = f"rooms-{time.time_ns():020d}"
        with tempfile.TemporaryDirectory(dir=self.database.parent) as directory:
            local = Path(directory) / "backup.sqlite3"
            with closing(sqlite3.connect(self.database, timeout=5)) as source:
                with closing(sqlite3.connect(local)) as target:
                    source.backup(target)
            checksum = digest(local)
            shutil.copyfile(local, self.bucket / (name + ".sqlite3"))
            # The checksum is the commit marker. Restore ignores incomplete backups.
            (self.bucket / (name + ".sha256")).write_text(checksum + "\n")
        self.saved_version = version
        for marker in self.markers()[2:]:
            marker.unlink(missing_ok=True)
            marker.with_suffix(".sqlite3").unlink(missing_ok=True)

    def try_save(self):
        try:
            self.save()
        except (OSError, UnicodeError, sqlite3.Error):
            logging.exception("Database snapshot failed")

    def run(self):
        while not self.stop.wait(30):
            self.try_save()

    def finish(self):
        self.stop.set()
        if self.thread.is_alive():
            self.thread.join(timeout=5)
            if self.thread.is_alive():
                return
        self.try_save()
