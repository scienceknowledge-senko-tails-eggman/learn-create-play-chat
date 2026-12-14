# Vercel app sessions

The Node function (`api/launch.mjs`) uses project OIDC and three project-scoped Ubuntu sandbox snapshots. Each session receives a random single-use stream token. The browser sends it over TLS to the sandbox and uses it to authorize shutdown or live network policy changes. Guests receive the LiveKit stream. Sessions expire after ten minutes and consume the project's Sandbox quota.

## Network modes

Users choose a network policy per session (and can switch it live while an app is running via Vercel Sandbox's runtime policy update):

- `offline` (`deny-all`): blocks all outbound TCP/UDP and DNS. Default for Text editor, Calculator, Notepad, Sketchpad, and uploaded APKs.
- `allowlist`: allows outbound TLS/HTTPS only to curated educational/public domains (`learn-create-play-chat.vercel.app`, Wikipedia/Wikimedia/Wiktionary, Archive.org, Project Gutenberg, GitHub, OpenStreetMap, Open-Meteo) while denying private/RFC1918 and link-local (`169.254.0.0/16`) subnets. Default for Web browser, Internet Explorer, and Wiki reader.
- `online`: allows public internet access (`0.0.0.0/0`) while explicitly denying RFC1918, loopback, CGNAT, link-local/metadata, and multicast CIDR ranges.

Optional Vercel project environment variables:

- `SHARED_APPS_EXTRA_DOMAINS`: comma-separated additional domains/wildcards (for example `*.nasa.gov,api.dictionaryapi.dev`) added to `allowlist` mode.
- `SHARED_APPS_ALLOW_ONLINE`: set to `0` to disable the `online` (Public internet) mode completely.
- `SHARED_APPS_DESKTOP_SNAPSHOT`, `SHARED_APPS_ANDROID_SNAPSHOT`, `SHARED_APPS_APK_SNAPSHOT`: override the snapshot IDs in `api/launch.mjs` without editing source code.

## Desktop snapshot (Linux + Windows / Wine)

Create a clean Ubuntu sandbox with outbound networking enabled during setup, copy `provision-snapshot.sh` into `/vercel`, and run:

```sh
bash provision-snapshot.sh desktop
```

This installs `xvfb`, `x11vnc`, `x11-apps`, `openbox`, `xfonts-base`, `fonts-dejavu-core`, `ca-certificates`, `netsurf-gtk` (lightweight Linux web browser; you can also install `firefox-esr` if you want full modern JS browsing and `stream.py` will detect it), `wine`, `libgnutls30` (plus `i386` Wine/GnuTLS libs for 32-bit Windows HTTPS when available), `wine-gecko` (for `wine iexplore` and embedded web views), and `python3-websockets`.

Save the snapshot with `expiration: 0` (non-expiring) and set `SHARED_APPS_DESKTOP_SNAPSHOT` (or `snapshots.desktop` in `api/launch.mjs`).

## Android snapshot (Sketchpad + Wiki reader)

Create a second sandbox from the desktop snapshot. Copy `provision-snapshot.sh`, `pom.xml`, and `Sketchpad.java` into `/vercel` and run:

```sh
bash provision-snapshot.sh android
```

This installs `openjdk-21-jdk`, `ca-certificates-java`, and `maven`, fetches the Robolectric 4.16.1 + Android 15 dependencies into `lib/`, unpacks `.aar` archives, and compiles `Sketchpad.java`.

`Sketchpad.java` bridges AWT pixels, pointer, and keyboard events to Xvfb, configures `ShadowConnectivityManager` (`NET_CAPABILITY_INTERNET` + `NET_CAPABILITY_VALIDATED`) and grants `INTERNET`/`ACCESS_NETWORK_STATE` permissions based on the session's network mode, and polls `.app-network` in `/vercel` so live network toggles update Android connectivity immediately.

Save the snapshot and set `SHARED_APPS_ANDROID_SNAPSHOT` (or `snapshots.android` in `api/launch.mjs`).

## Standalone APK snapshot (single-DEX & multi-DEX)

Create a third sandbox from the Android snapshot. Copy `provision-snapshot.sh`, `apk-pom.xml`, `ConvertApk.java`, and `Sketchpad.java` into `/vercel` and run:

```sh
bash provision-snapshot.sh apk
```

This installs `aapt` and `android-framework-res`, downloads `dex-translator` into `dex/`, and compiles both `Sketchpad.java` and multi-DEX `ConvertApk.java`.

Save the clean snapshot before uploading any APK and set `SHARED_APPS_APK_SNAPSHOT` (or `snapshots.apk` in `api/launch.mjs`). Each launch uses a new nonpersistent sandbox. The 3 MiB limit keeps base64 uploads within the Vercel function request body limit. The loader reads the manifest with `aapt`, translates up to 16 `classes*.dex` files into `upload-dex/`, and starts the launcher activity in Robolectric. It does not verify publisher signatures, and apps depending on Google Play services, native `.so` libraries, or `android.webkit.WebView` rendering remain unsupported.
