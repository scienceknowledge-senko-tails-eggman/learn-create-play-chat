#!/usr/bin/env bash
# Build the Cloud Apps snapshot: Wine 10 with modern Windows apps, and Android 12
# (redroid in Docker) with modern open-source Android apps from F-Droid.
# Run as the sandbox user (HOME=/vercel) in a fresh Vercel Sandbox with internet on.
# Afterwards: snapshot the sandbox with no expiry and set SHARED_APPS_SNAPSHOT.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
# Download only over HTTPS, and refuse redirects to plain HTTP.
secure_curl() { curl --proto '=https' --proto-redir '=https' --tlsv1.2 "$@"; }

# --- System packages ---------------------------------------------------------
sudo dpkg --add-architecture i386
sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends \
  ca-certificates curl unzip cabextract python3-websockets \
  xvfb x11vnc openbox xfonts-base fonts-dejavu-core fonts-liberation2 \
  wine wine64 wine32:i386 winbind \
  docker.io adb

# --- Windows apps (Wine 10, 64-bit prefix) -----------------------------------
export WINEDEBUG=-all WINEPREFIX=/vercel/.wine WINEARCH=win64
Xvfb :9 -screen 0 1024x720x24 -nolisten tcp >/dev/null 2>&1 &
export DISPLAY=:9
sleep 1
wineboot --init
downloads=$(mktemp -d)
cd "$downloads"
secure_curl -fsSLO https://github.com/notepad-plus-plus/notepad-plus-plus/releases/download/v8.9.9.1/npp.8.9.9.1.Installer.x64.exe
secure_curl -fsSLO https://github.com/ip7z/7zip/releases/download/26.06/7z2606-x64.exe
secure_curl -fsSLO https://www.sumatrapdfreader.org/dl/rel/3.6.1/SumatraPDF-3.6.1-64.zip
secure_curl -fsSLO https://github.com/WinMerge/winmerge/releases/download/v2.16.60.2/winmerge-2.16.60.2-x64-exe.zip
wine npp.8.9.9.1.Installer.x64.exe /S
wine 7z2606-x64.exe /S
program_files="$WINEPREFIX/drive_c/Program Files"
mkdir -p "$program_files/SumatraPDF"
unzip -oq SumatraPDF-3.6.1-64.zip -d "$program_files/SumatraPDF"
mv "$program_files/SumatraPDF/SumatraPDF-3.6.1-64.exe" "$program_files/SumatraPDF/SumatraPDF.exe"
unzip -oq winmerge-2.16.60.2-x64-exe.zip -d "$program_files"
wineserver -w || true

# --- Android 12 (redroid) with apps installed --------------------------------
# Android 13 and 14 reboot in a loop on the sandbox's threaded cgroup, so use 12.
(sudo dockerd >/tmp/dockerd.log 2>&1 &)
sleep 6
sudo mkdir -p /dev/binderfs
mountpoint -q /dev/binderfs || sudo mount -t binder binder /dev/binderfs
sudo docker run -d --privileged --name android -v /dev/binderfs:/dev/binderfs \
  -p 127.0.0.1:5555:5555 redroid/redroid:12.0.0_64only-latest \
  androidboot.redroid_gpu_mode=guest androidboot.use_memfd=true \
  androidboot.redroid_width=720 androidboot.redroid_height=1280 androidboot.redroid_dpi=320
android="adb -s 127.0.0.1:5555"
for attempt in $(seq 1 90); do
  adb connect 127.0.0.1:5555 >/dev/null 2>&1 || true
  [[ "$($android shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]] && break
  sleep 1
done
# Package name and F-Droid version code of each app (Firefox is the x86_64 build).
for app in org.fossify.notes_13 org.fossify.paint_7 com.shatteredpixel.shatteredpixeldungeon_932 \
           dev.lucanlm.antimine_1706031 org.mozilla.fennec_fdroid_1620010; do
  secure_curl -fsSL -o "$app.apk" "https://f-droid.org/repo/$app.apk"
  $android install -r "$app.apk"
done
calculator_code=$(secure_curl -fsS https://f-droid.org/api/v1/packages/org.fossify.math \
  | python3 -c 'import json, sys; print(json.load(sys.stdin)["suggestedVersionCode"])')
secure_curl -fsSL -o calculator.apk "https://f-droid.org/repo/org.fossify.math_$calculator_code.apk"
$android install -r calculator.apk
secure_curl -fsSL -o fdroid.apk https://f-droid.org/F-Droid.apk
$android install -r fdroid.apk
$android shell input keyevent HOME
sleep 2
sudo docker stop -t 15 android
sudo docker commit android lcpc-android:12
sudo docker rm android
sudo docker rmi redroid/redroid:12.0.0_64only-latest || true

cd /
rm -rf "$downloads"
echo "Cloud Apps snapshot provisioned. Stop this sandbox with a snapshot now."
