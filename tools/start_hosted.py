"""
Tools — Start in one container
What it does: Runs the site and its local AI together on one computer.
Branch: main
Connects to: ./database_snapshots.py, community/server.py, Dockerfile
"""
import os
from pathlib import Path
import signal
import subprocess
import sys
from threading import Event
import time
from urllib.error import URLError
from urllib.request import urlopen

from database_snapshots import DatabaseSnapshots

ROOT = Path(__file__).resolve().parents[1]
STOP = Event()
LOCAL_AI = "http://127.0.0.1:11435"


def data_directory():
    directory = Path(os.getenv("LEARN_DATA_DIR", ROOT / ".community")).resolve()
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    if os.geteuid() == 0:
        # The mounted volume may start owned by root. All runtime processes run unprivileged.
        os.chown(directory, 10001, 10001)
        os.setgroups([])
        os.setgid(10001)
        os.setuid(10001)
    return directory


def wait_for_model(model):
    deadline = time.monotonic() + 180
    while not STOP.is_set() and time.monotonic() < deadline:
        if model.poll() is not None:
            raise RuntimeError("The local model stopped before becoming ready.")
        try:
            with urlopen(LOCAL_AI + "/health", timeout=1) as response:
                if response.status == 200:
                    return
        except (TimeoutError, URLError):
            STOP.wait(0.5)
    if not STOP.is_set():
        raise RuntimeError("The local model did not become ready.")


def terminate(processes):
    for process in processes:
        if process.poll() is None:
            process.terminate()
    for process in processes:
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def main():
    for stop_signal in (signal.SIGINT, signal.SIGTERM):
        signal.signal(stop_signal, lambda *_: STOP.set())
    directory = data_directory()
    processes = []
    bucket = os.getenv("LEARN_SNAPSHOT_DIR")
    snapshots = DatabaseSnapshots(directory / "rooms.sqlite3", Path(bucket).resolve()) if bucket else None
    if snapshots:
        snapshots.restore()
    try:
        if not os.getenv("ONE_STEP_LOCAL_AI_URL"):
            binary = os.environ["LEARN_LLAMA_SERVER"]
            model_file = os.environ["LEARN_MODEL_FILE"]
            model = subprocess.Popen([
                binary, "--model", model_file, "--alias", "qwen2.5-1.5b-instruct",
                "--host", "127.0.0.1", "--port", "11435", "--ctx-size", "4096",
                "--parallel", "2", "--threads", os.getenv("LEARN_AI_THREADS", "2"),
                "--log-disable",
            ], cwd=ROOT)
            processes.append(model)
            wait_for_model(model)
        if STOP.is_set():
            return 0
        server = subprocess.Popen([
            sys.executable, str(ROOT / "community/server.py"),
            "--port", os.getenv("PORT", "10000"),
            "--database", str(directory / "rooms.sqlite3"),
        ], cwd=ROOT)
        processes.append(server)
        if snapshots:
            snapshots.thread.start()
        while not STOP.wait(0.5):
            for process in processes:
                if process.poll() is not None:
                    return process.returncode or 1
        return 0
    finally:
        terminate(processes)
        if snapshots:
            snapshots.finish()


if __name__ == "__main__":
    raise SystemExit(main())
