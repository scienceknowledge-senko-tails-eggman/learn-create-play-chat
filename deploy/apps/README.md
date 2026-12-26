# Cloud Apps sessions (Vercel Sandbox)

`api/launch.mjs` starts one temporary Vercel Sandbox per session from a clean image (`SHARED_APPS_SNAPSHOT`, with a default in the code). It copies `stream.py`, `android_session.py`, and `android_input.py` in, then runs `python3 stream.py <app>`. Each session gets a random single-use token. The browser sends it over TLS to the sandbox and uses it to close the session or change its network access. Guests see the host's LiveKit stream. Sessions end after 45 minutes. A warning appears five minutes before the end.

## Saved files

My files uses a 1 GiB Vercel Drive per signed-in account. The launcher verifies the session on the server. Only one running sandbox can mount the drive at a time. Linux and Wine share Documents (S: in Wine). Android keeps its own /data/media folder. Apps, running processes and unsaved changes are temporary. A guest controlling a shared screen can access the same files as the host, so use Temporary to share a clean session.

The Hobby plan has 15 GiB of provisioned drive space. If a drive cannot open, the launcher reports the problem and leaves the choice to use Temporary to the person.

## Linux desktop

Vercel runs `tools/build_desktop.mjs` after the site build. It adds Xfce, Thunar, Mousepad and a terminal to a fresh copy of the base image. It saves the clean desktop with no expiry and reuses it until the base or setup script changes. Even a changed comment in `provision-desktop.sh` makes the next deployment build a new desktop. If that fails, for example because the snapshot storage is full, the older desktop stays in use. To use a prebuilt desktop, set `LINUX_DESKTOP_SNAPSHOT`. The kernel comes from Vercel and the launcher shows the running version.

The Linux session starts `desktop.py` on the shared display. Wine programs open beside Linux windows. Android boots on demand and uses the existing screenshot and input helpers. The entire desktop shares one network setting. The separate Code, Terminal & AI panel stays in the browser and has its own sharing and file storage.

## What the snapshot holds

- **Windows apps on Wine 10:** Notepad++, 7-Zip, SumatraPDF, WinMerge. Each runs on Xvfb with Openbox and is shared with `x11vnc`.
- **Android 12** (redroid in Docker, image `lcpc-android:12`) with apps from F-Droid: Firefox, F-Droid, Fossify Notes, Fossify Paint, Fossify Calculator, Shattered Pixel Dungeon, and Antimine.

Build it with `provision-snapshot.sh` in a fresh sandbox, then stop the sandbox with a snapshot that never expires. Only add modern, maintained apps.

## How Android is shown

The Vercel Sandbox has no `/dev/kvm` and no video encoder, so Android cannot use an emulator or scrcpy video. Instead:

- `android_session.py` boots redroid and copies `screencap` into a raw frame file about 7 times a second.
- `x11vnc -rawfb` shares that file as the screen.
- `x11vnc -pipeinput` sends mouse and keyboard events to `android_input.py`, which turns them into `cmd input` commands over one open `adb shell`. In the browser, Escape is Back, F1 is Home, and F2 is Recent apps.
- Your own APK: the page opens the Android home screen, then uploads the file over the `/install` WebSocket (up to 200 MB). `stream.py` checks it is an APK, installs it, and opens it.

## Network modes

Users choose a network policy per session and can change it while the app runs:

- `offline` (`deny-all`): blocks all outbound traffic and DNS. Default for every app except Firefox and F-Droid.
- `allowlist`: allows only curated public domains (this site, Wikipedia/Wikimedia/Wiktionary, Archive.org, Project Gutenberg, GitHub, OpenStreetMap, Open-Meteo, F-Droid), and denies private and link-local subnets. Default for Firefox and F-Droid.
- `online`: allows the public internet (`0.0.0.0/0`) but denies RFC1918, loopback, CGNAT, link-local/metadata, and multicast ranges.

Optional Vercel project environment variables:

- `SHARED_APPS_SNAPSHOT`: the snapshot ID to start sessions from.
- `SHARED_APPS_EXTRA_DOMAINS`: comma-separated extra domains or wildcards for `allowlist` mode.
- `SHARED_APPS_ALLOW_ONLINE`: set to `0` to turn off `online` mode.
