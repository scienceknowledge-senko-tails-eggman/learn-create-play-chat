#!/usr/bin/env bash
set -euo pipefail

stage="${1:-}"
if [[ "$stage" != "desktop" && "$stage" != "android" && "$stage" != "apk" ]]; then
  echo "Usage: bash provision-snapshot.sh <desktop|android|apk>" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

case "$stage" in
  desktop)
    sudo apt-get update
    sudo apt-get install -y --no-install-recommends \
      ca-certificates \
      xvfb \
      x11vnc \
      x11-apps \
      openbox \
      xfonts-base \
      fonts-dejavu-core \
      netsurf-gtk \
      wine \
      libgnutls30 \
      python3-websockets

    # Best-effort 32-bit TLS + Wine Gecko support for Windows HTTPS and wine iexplore.
    sudo dpkg --add-architecture i386 || true
    sudo apt-get update || true
    (sudo apt-get install -y --no-install-recommends wine32 libgnutls30t64:i386 || sudo apt-get install -y --no-install-recommends wine32 libgnutls30:i386 || true)
    sudo apt-get install -y --no-install-recommends wine-gecko || true
    sudo update-ca-certificates

    # Pre-initialize the Wine prefix and install Wine Gecko MSIs for offline/allowlist iexplore launches.
    WINEDEBUG=-all DISPLAY= wineboot --init || true
    sudo mkdir -p /usr/share/wine/gecko
    sudo curl -fsSL https://dl.winehq.org/wine/wine-gecko/2.47.4/wine-gecko-2.47.4-x86_64.msi -o /usr/share/wine/gecko/wine-gecko-2.47.4-x86_64.msi || true
    sudo curl -fsSL https://dl.winehq.org/wine/wine-gecko/2.47.4/wine-gecko-2.47.4-x86.msi -o /usr/share/wine/gecko/wine-gecko-2.47.4-x86.msi || true
    WINEDEBUG=-all DISPLAY= wine msiexec /i /usr/share/wine/gecko/wine-gecko-2.47.4-x86_64.msi /qn || true
    WINEDEBUG=-all DISPLAY= wine msiexec /i /usr/share/wine/gecko/wine-gecko-2.47.4-x86.msi /qn || true
    ;;

  android)
    sudo apt-get update
    sudo apt-get install -y --no-install-recommends \
      openjdk-21-jdk \
      ca-certificates-java \
      maven
    sudo update-ca-certificates -f

    mvn -B dependency:copy-dependencies -DoutputDirectory=lib
    python3 -c 'import pathlib,zipfile; [f.with_suffix(".jar").write_bytes(zipfile.ZipFile(f).read("classes.jar")) for f in pathlib.Path("lib").glob("*.aar")]'
    javac -d . -cp 'lib/*' Sketchpad.java
    ;;

  apk)
    sudo apt-get update
    sudo apt-get install -y --no-install-recommends \
      aapt \
      android-framework-res

    mvn -B -f apk-pom.xml dependency:copy-dependencies -DoutputDirectory=dex
    javac -d . -cp 'lib/*:dex/*' Sketchpad.java ConvertApk.java
    ;;
esac

echo "Snapshot stage '$stage' provisioned successfully."
