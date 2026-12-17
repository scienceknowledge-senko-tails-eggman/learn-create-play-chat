"""Serve one temporary app to the browser holding the launch token."""
import asyncio
import hmac
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import zipfile

DEX_ENTRY = re.compile(r"^classes[0-9]*\.dex$")
MAX_APK_UNCOMPRESSED = 64 * 1024 * 1024
MAX_DEX_FILES = 16
DEFAULT_START_URL = "https://en.wikipedia.org/wiki/Main_Page"
LINUX_BROWSERS = (
    ("netsurf-gtk", lambda url: ["netsurf-gtk", url]),
    ("netsurf", lambda url: ["netsurf", url]),
    ("firefox-esr", lambda url: ["firefox-esr", "--no-remote", "--new-instance", url]),
    ("firefox", lambda url: ["firefox", "--no-remote", "--new-instance", url]),
    ("chromium", lambda url: ["chromium", "--no-sandbox", "--disable-gpu", url]),
    ("chromium-browser", lambda url: ["chromium-browser", "--no-sandbox", "--disable-gpu", url]),
    ("falkon", lambda url: ["falkon", url]),
    ("dillo", lambda url: ["dillo", url]),
    ("x-www-browser", lambda url: ["x-www-browser", url]),
)
ANDROID_APPS = {"android", "android-reader", "apk"}
READY_MARKER = Path(".app-ready")
FAILED_MARKER = Path(".app-failed")
SKETCH_READY_MARKER = Path(".sketch-ready")
token = b""


def network_enabled(mode=None):
    value = os.environ.get("APP_NETWORK", "offline") if mode is None else mode
    return value in ("allowlist", "online")


def linux_browser_command(url=DEFAULT_START_URL, which=shutil.which):
    for binary, builder in LINUX_BROWSERS:
        if which(binary):
            return builder(url)
    raise RuntimeError("No Linux web browser is installed in this snapshot")


def build_app_command(app, network_mode=None, which=shutil.which):
    online = "true" if network_enabled(network_mode) else "false"
    if app == "editor":
        return ["xedit", "-geometry", "980x650+10+10"]
    if app == "calculator":
        return ["xcalc", "-geometry", "420x560+300+60"]
    if app == "notepad":
        return ["wine", "notepad.exe"]
    if app == "linux-browser":
        return linux_browser_command(which=which)
    if app == "win-browser":
        return ["wine", "iexplore", DEFAULT_START_URL]
    if app == "android":
        return [
            "java", "-Dshared.mode=sketchpad", "-Dshared.network=" + online,
            "-Djava.awt.headless=false", "-Drobolectric.usePreinstrumentedJars=false",
            "-Drobolectric.dependency.dir=lib", "-cp", ".:lib/*", "community.shared.Sketchpad",
        ]
    if app == "android-reader":
        return [
            "java", "-Dshared.mode=reader", "-Dshared.network=" + online,
            "-Djava.awt.headless=false", "-Drobolectric.usePreinstrumentedJars=false",
            "-Drobolectric.dependency.dir=lib", "-cp", ".:lib/*", "community.shared.Sketchpad",
        ]
    if app == "apk":
        return apk_command(network_mode=network_mode)
    raise ValueError(f"Unknown app: {app}")


def validate_apk_archive(path="upload.apk"):
    with zipfile.ZipFile(path) as apk:
        names = apk.namelist()
        dex_files = [name for name in names if DEX_ENTRY.fullmatch(name)]
        total_size = sum(entry.file_size for entry in apk.infolist())
        if ("AndroidManifest.xml" not in names or "classes.dex" not in names
                or total_size > MAX_APK_UNCOMPRESSED
                or not (1 <= len(dex_files) <= MAX_DEX_FILES)):
            raise ValueError("Unsupported APK layout")
    return dex_files


def apk_command(network_mode=None):
    validate_apk_archive("upload.apk")
    info = subprocess.check_output(["aapt", "dump", "badging", "upload.apk"], timeout=6)
    launcher = re.search(rb"^launchable-activity: name='([a-zA-Z0-9_.$]+)'", info, re.MULTILINE)
    if not launcher:
        raise ValueError("Missing launcher activity")
    subprocess.run(["java", "-Xmx768m", "-cp", ".:dex/*", "ConvertApk"], check=True, timeout=25)
    classpath = ".:lib/*:upload-dex/*:upload.jar"
    online = "true" if network_enabled(network_mode) else "false"
    return [
        "java", "-Xmx768m",
        "-Dshared.launcher=" + launcher[1].decode(),
        "-Dshared.network=" + online,
        "-Djava.awt.headless=false", "-Drobolectric.usePreinstrumentedJars=false",
        "-Drobolectric.dependency.dir=lib", "-cp", classpath, "community.shared.Sketchpad",
    ]


def write_marker(marker):
    marker.write_text("", encoding="utf-8")


async def stream(socket):
    global token
    key = await asyncio.wait_for(socket.recv(), 8)
    if not token or not isinstance(key, str) or not hmac.compare_digest(key.encode(), token):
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


async def main():
    from websockets.asyncio.server import serve

    app_name = sys.argv[1]
    command = await asyncio.to_thread(build_app_command, app_name)
    xvfb = await asyncio.create_subprocess_exec(
        "Xvfb", "-screen", "0", "1024x720x24", "-nolisten", "tcp", "-displayfd", "1",
        stdout=asyncio.subprocess.PIPE,
    )
    display_number = (await asyncio.wait_for(xvfb.stdout.readline(), 5)).decode().strip()
    if not display_number.isdigit():
        raise RuntimeError("Virtual display failed to start")
    display = f":{display_number}"
    os.environ["DISPLAY"] = display
    await asyncio.create_subprocess_exec("openbox")
    app = await asyncio.create_subprocess_exec(*command)
    if app_name in ANDROID_APPS:
        for _ in range(350):
            if app.returncode is not None:
                raise RuntimeError("Android app exited during startup")
            if await asyncio.to_thread(SKETCH_READY_MARKER.exists):
                break
            await asyncio.sleep(.1)
        else:
            raise TimeoutError("Android app startup timed out")
    vnc = await asyncio.create_subprocess_exec(
        "x11vnc", "-localhost", "-display", display, "-nopw", "-rfbport", "5900", "-quiet",
        stdout=asyncio.subprocess.PIPE,
    )
    port_line = await asyncio.wait_for(vnc.stdout.readline(), 10)
    if port_line.strip() != b"PORT=5900":
        raise RuntimeError("Display unavailable")
    async with serve(stream, "0.0.0.0", 8080, compression=None, max_size=65536):
        await asyncio.to_thread(write_marker, READY_MARKER)
        await vnc.wait()


if __name__ == "__main__":
    token = os.environ.pop("APP_TOKEN").encode()
    os.environ["WINEDEBUG"] = "-all"
    try:
        asyncio.run(main())
    except Exception:
        write_marker(FAILED_MARKER)
        raise
