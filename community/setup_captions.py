"""
Chat Pillar — Caption setup
What it does: Downloads the English caption model, and checks it before use.
Branch: pillar/chat (merges to main)
Connects to: captions.py
"""
import hashlib
import os
from pathlib import Path
from shutil import copyfileobj
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

RUNTIME = Path(__file__).resolve().parents[1] / ".community"
MODEL_NAME = "vosk-model-small-en-us-0.15"
MODEL_HASH = "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"


def main():
    RUNTIME.mkdir(mode=0o700, exist_ok=True)
    subprocess.run(
        [sys.executable, "-m", "pip", "install", "--target", str(RUNTIME / "vendor"), "vosk==0.3.45"],
        check=True,
    )
    if (RUNTIME / MODEL_NAME).is_dir():
        return
    archive_path = os.getenv("LEARN_CAPTIONS_ARCHIVE")
    if archive_path:
        install_model(Path(archive_path))
        return
    with TemporaryDirectory() as directory:
        archive = Path(directory) / "model.zip"
        url = f"https://alphacephei.com/vosk/models/{MODEL_NAME}.zip"
        with urlopen(url, timeout=35) as response, archive.open("wb") as handle:
            copyfileobj(response, handle)
        install_model(archive)


def install_model(archive):
    with archive.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != MODEL_HASH:
            raise ValueError("The caption model failed its checksum.")
    with ZipFile(archive) as compressed:
        compressed.extractall(RUNTIME)


if __name__ == "__main__":
    main()
