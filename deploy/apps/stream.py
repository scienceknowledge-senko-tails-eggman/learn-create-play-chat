"""Serve one temporary Cloud App to the browser holding the launch token.

What it does: starts a Linux desktop, Windows app or Android app, shares its
screen over VNC on port 8080, and lets the owner install their own APK.
Branch: pillar/create (merges to main)
Connects to: api/launch.mjs, android_session.py, android_input.py, deploy/vercel/computer.js
"""
import asyncio
import hmac
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

import android_session

# Modern Windows apps installed in the snapshot's Wine 10 prefix (see provision-snapshot.sh).
WINDOWS_APPS = {
    "windows-notepad-plus-plus": r"C:\Program Files\Notepad++\notepad++.exe",
    "windows-7zip": r"C:\Program Files\7-Zip\7zFM.exe",
    "windows-sumatra-pdf": r"C:\Program Files\SumatraPDF\SumatraPDF.exe",
    "windows-winmerge": r"C:\Program Files\WinMerge\WinMergeU.exe",
}
ANDROID_APPS = set(android_session.ANDROID_PACKAGES)
DESKTOP_SCREEN = "1280x800x24"
READY_MARKER = Path(".app-ready")
FAILED_MARKER = Path(".app-failed")
VNC_PORT_LINE = b"PORT=5900"
VNC_START_SECONDS = 15
DESKTOP_START_CHECKS = 50
DESKTOP_CHECK_SECONDS = 0.2
MAX_UPLOAD_BYTES = 200 * 1024 * 1024
UPLOAD_PATH = "/install"
token = b""
upload_token = b""


def build_windows_command(app):
    if app not in WINDOWS_APPS:
        raise ValueError(f"Unknown app: {app}")
    return ["wine", WINDOWS_APPS[app]]


def check_apk(path):
    """Accept only files that look like Android packages (a ZIP with a manifest)."""
    try:
        with zipfile.ZipFile(path) as package:
            return "AndroidManifest.xml" in package.namelist()
    except zipfile.BadZipFile:
        return False


def write_marker(marker):
    marker.write_text("", encoding="utf-8")


def token_matches(key, expected):
    return bool(expected) and isinstance(key, str) and hmac.compare_digest(key.encode(), expected)


async def stream(socket):
    """Relay the VNC screen to the browser that sent the one-time token."""
    global token
    key = await asyncio.wait_for(socket.recv(), 8)
    if not token_matches(key, token):
        await socket.close(4001)
        return
    token = b""
    reader, writer = await asyncio.open_connection("127.0.0.1", 5900)

    async def output():
        while data := await reader.read(65536):
            await socket.send(data)

    async def control():
        async for message in socket:
            if not isinstance(message, bytes):
                return
            writer.write(message)
            await writer.drain()

    tasks = [asyncio.create_task(output()), asyncio.create_task(control())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in tasks:
            task.cancel()
        writer.close()
        await asyncio.gather(*tasks, return_exceptions=True)


async def install(socket):
    """Receive one APK in binary chunks, then install and open it on Android."""
    global upload_token
    key = await asyncio.wait_for(socket.recv(), 8)
    if not token_matches(key, upload_token):
        await socket.close(4001)
        return
    upload_token = b""
    received = 0
    with android_session.UPLOADED_APK.open("wb") as upload:
        async for message in socket:
            if message == "done":
                break
            if not isinstance(message, bytes):
                continue
            received += len(message)
            if received > MAX_UPLOAD_BYTES:
                await socket.send(json.dumps({"error": "Choose an APK up to 200 MB."}))
                await socket.close(4002)
                return
            upload.write(message)
    if not await asyncio.to_thread(check_apk, android_session.UPLOADED_APK):
        await socket.send(json.dumps({"error": "This file is not an Android APK."}))
        return
    try:
        package = await asyncio.to_thread(android_session.install_uploaded_apk)
        await asyncio.to_thread(android_session.open_app, package)
        await socket.send(json.dumps({"installed": package}))
    except (ValueError, OSError, android_session.subprocess.SubprocessError):
        await socket.send(json.dumps({"error": "Android could not install or open this APK."}))


async def route(socket):
    if socket.request.path == UPLOAD_PATH:
        await install(socket)
    else:
        await stream(socket)


def desktop_command(app):
    if app == "linux-desktop":
        # GTK image loaders need a normal user environment without inherited privileges.
        return ["setpriv", "--ambient-caps=-all", "--inh-caps=-all", "dbus-run-session", "--", "/usr/bin/python3", "desktop.py"]
    return build_windows_command(app)


async def start_desktop(app):
    command = desktop_command(app)
    xvfb = await asyncio.create_subprocess_exec(
        "Xvfb", "-screen", "0", DESKTOP_SCREEN, "-nolisten", "tcp", "-displayfd", "1",
        stdout=asyncio.subprocess.PIPE,
    )
    display_number = (await asyncio.wait_for(xvfb.stdout.readline(), 5)).decode().strip()
    if not display_number.isdigit():
        raise RuntimeError("Virtual display failed to start")
    display = f":{display_number}"
    os.environ["DISPLAY"] = display
    if app in WINDOWS_APPS:
        await asyncio.create_subprocess_exec("openbox")
    application = await asyncio.create_subprocess_exec(*command)
    if app == "linux-desktop":
        for _ in range(DESKTOP_START_CHECKS):
            if application.returncode is not None:
                raise RuntimeError("Desktop exited during startup")
            if Path(".desktop-ready").exists():
                break
            await asyncio.sleep(DESKTOP_CHECK_SECONDS)
        else:
            raise RuntimeError("Desktop did not open")
    return ["-display", display]


async def wait_for_vnc_port(vnc):
    """x11vnc prints a few lines before PORT=5900; wait until that line appears."""
    async def read_until_port():
        while line := await vnc.stdout.readline():
            if line.strip() == VNC_PORT_LINE:
                return
        raise RuntimeError("Display unavailable")
    await asyncio.wait_for(read_until_port(), VNC_START_SECONDS)


def connect_files():
    """Use one Documents folder in Linux and Wine. Android manages its own media permissions."""
    drive = Path("/vercel/Cloud")
    if not drive.is_mount():
        raise RuntimeError("Private drive did not mount")
    documents = drive / "Documents"
    media = drive / "media"
    # The drive root belongs to the system. Only prepare new directories on the first launch.
    # Android's media service uses user and group 1023.
    for folder, owner in [(documents, "ubuntu"), (media, "1023")]:
        if folder.is_symlink():
            raise RuntimeError("Invalid drive folder")
        if not folder.exists():
            subprocess.run(["sudo", "install", "-d", "-m", "0770", "-o", owner,
                            "-g", owner, str(folder)], check=True)
    link_documents(Path.home(), documents)


def link_documents(home, documents):
    # Wine and Linux open the same files without copying or syncing them.
    (home / "Documents").symlink_to(documents)
    wine = home / ".wine"
    (wine / "dosdevices/s:").symlink_to(documents)
    windows_documents = wine / "drive_c/users/ubuntu/Documents"
    if windows_documents.is_dir() and not windows_documents.is_symlink() and not any(windows_documents.iterdir()):
        windows_documents.rmdir()
        windows_documents.symlink_to(documents)


async def main():
    from websockets.asyncio.server import serve

    if os.environ.get("CLOUD_FILES") == "1":
        connect_files()
    app_name = sys.argv[1]
    if app_name in ANDROID_APPS:
        await asyncio.to_thread(android_session.start_session, app_name)
        screen = ["-rawfb", android_session.frame_command(),
                  "-pipeinput", "python3 " + str(Path(__file__).with_name("android_input.py"))]
    elif app_name in WINDOWS_APPS or app_name == "linux-desktop":
        screen = await start_desktop(app_name)
    else:
        raise ValueError(f"Unknown app: {app_name}")
    vnc = await asyncio.create_subprocess_exec(
        "x11vnc", *screen, "-localhost", "-nopw", "-rfbport", "5900", "-quiet", "-forever",
        stdout=asyncio.subprocess.PIPE,
    )
    await wait_for_vnc_port(vnc)
    async with serve(route, "0.0.0.0", 8080, compression=None, max_size=65536):
        await asyncio.to_thread(write_marker, READY_MARKER)
        await vnc.wait()


if __name__ == "__main__":
    token = os.environ.pop("APP_TOKEN").encode()
    upload_token = token
    os.environ["WINEDEBUG"] = "-all"
    try:
        asyncio.run(main())
    except Exception:
        write_marker(FAILED_MARKER)
        raise
