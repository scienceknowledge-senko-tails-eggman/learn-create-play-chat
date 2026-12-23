"""Start Android 12 (redroid) inside a Vercel app session and open one app.

What it does: starts Docker, boots the saved Android image, opens the chosen app,
and copies Android screenshots into a file that x11vnc serves as the shared screen.
Branch: pillar/create (merges to main)
Connects to: stream.py, android_input.py, provision-snapshot.sh (android stage)
"""
import os
from pathlib import Path
import subprocess
import time

ANDROID_IMAGE = "lcpc-android:12"
ANDROID_ADDRESS = "127.0.0.1:5555"
SCREEN_WIDTH = 720
SCREEN_HEIGHT = 1280
# Android's raw screenshot starts with a 16-byte header (width, height, format, color space).
SCREENSHOT_HEADER_BYTES = 16
BYTES_PER_PIXEL = 4
FRAME_FOLDER = Path("/vercel/fb")
FRAME_FILE = FRAME_FOLDER / "frame.raw"
BOOT_TIMEOUT_SECONDS = 60
UPLOADED_APK = Path("upload.apk")

# Preinstalled modern apps from F-Droid (open source, free to share).
ANDROID_PACKAGES = {
    "android-firefox": "org.mozilla.fennec_fdroid",
    "android-fdroid": "org.fdroid.fdroid",
    "android-notes": "org.fossify.notes",
    "android-paint": "org.fossify.paint",
    "android-calculator": "org.fossify.math",
    "android-dungeon": "com.shatteredpixel.shatteredpixeldungeon",
    "android-minesweeper": "dev.lucanlm.antimine",
    "android-home": None,
}


def run(command, timeout=30, check=True):
    return subprocess.run(command, capture_output=True, text=True, timeout=timeout, check=check)


def adb(*arguments, timeout=30, check=True):
    return run(["adb", "-s", ANDROID_ADDRESS, *arguments], timeout=timeout, check=check)


def frame_command():
    """x11vnc option that serves the screenshot file as a 32-bit RGBA screen."""
    return (f"map:{FRAME_FILE}@{SCREEN_WIDTH}x{SCREEN_HEIGHT}x32:ff/ff00/ff0000"
            f"+{SCREENSHOT_HEADER_BYTES}")


def start_docker():
    if run(["docker", "info"], check=False, timeout=10).returncode == 0:
        return
    subprocess.Popen(["sudo", "dockerd"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        if run(["sudo", "docker", "info"], check=False, timeout=10).returncode == 0:
            return
        time.sleep(.2)
    raise RuntimeError("Docker did not start")


def boot_android():
    """Boot Android and wait until it reports boot completed."""
    FRAME_FOLDER.mkdir(parents=True, exist_ok=True)
    frame_size = SCREENSHOT_HEADER_BYTES + SCREEN_WIDTH * SCREEN_HEIGHT * BYTES_PER_PIXEL
    with FRAME_FILE.open("wb") as frame:
        frame.truncate(frame_size)
    run(["sudo", "mkdir", "-p", "/dev/binderfs"])
    if run(["sudo", "mountpoint", "-q", "/dev/binderfs"], check=False).returncode != 0:
        run(["sudo", "mount", "-t", "binder", "binder", "/dev/binderfs"])
    # Android exposes /data/media as internal storage. Mounting only Documents is ignored.
    storage = ["-v", "/vercel/Cloud/media:/data/media"] if os.environ.get("CLOUD_FILES") == "1" else []
    run(["sudo", "docker", "run", "-d", "--privileged", "--name", "android",
         "-v", "/dev/binderfs:/dev/binderfs", "-v", f"{FRAME_FOLDER}:/fb",
         *storage, "-p", "127.0.0.1:5555:5555", ANDROID_IMAGE,
         "androidboot.redroid_gpu_mode=guest", "androidboot.use_memfd=true",
         f"androidboot.redroid_width={SCREEN_WIDTH}", f"androidboot.redroid_height={SCREEN_HEIGHT}",
         "androidboot.redroid_dpi=320"], timeout=60)
    deadline = time.monotonic() + BOOT_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        run(["adb", "connect", ANDROID_ADDRESS], check=False, timeout=10)
        booted = adb("shell", "getprop", "sys.boot_completed", check=False, timeout=10)
        if booted.stdout.strip() == "1":
            return
        time.sleep(1)
    raise TimeoutError("Android did not finish starting")


def copy_screen_forever():
    """Keep overwriting the frame file in place, so x11vnc always reads a full-size file."""
    loop = "while :; do screencap | dd of=/fb/frame.raw bs=4M conv=notrunc 2>/dev/null; done"
    run(["sudo", "docker", "exec", "-d", "android", "sh", "-c", loop])


def installed_packages():
    listing = adb("shell", "pm", "list", "packages", "-3")
    return {line.removeprefix("package:").strip() for line in listing.stdout.splitlines() if line.strip()}


def install_uploaded_apk():
    """Install the person's own APK and return its package name."""
    before = installed_packages()
    result = adb("install", "-r", "-g", str(UPLOADED_APK), timeout=180, check=False)
    if "Success" not in result.stdout:
        raise ValueError("Android could not install this APK")
    added = installed_packages() - before
    if len(added) != 1:
        raise ValueError("Could not find the installed app")
    return added.pop()


def open_app(package):
    if not package:
        adb("shell", "input", "keyevent", "KEYCODE_HOME")
        return
    resolved = adb("shell", "cmd", "package", "resolve-activity", "--brief",
                   "-c", "android.intent.category.LAUNCHER", package)
    activity = resolved.stdout.strip().splitlines()[-1].strip()
    if "/" not in activity:
        raise ValueError("App has no launcher screen")
    adb("shell", "am", "start", "-W", "-n", activity, timeout=60)


def start_session(app):
    """Boot Android, open the chosen app, and start copying the screen."""
    start_docker()
    boot_android()
    package = install_uploaded_apk() if app == "apk" else ANDROID_PACKAGES[app]
    open_app(package)
    copy_screen_forever()
    os.environ["ANDROID_SCREEN"] = f"{SCREEN_WIDTH}x{SCREEN_HEIGHT}"
