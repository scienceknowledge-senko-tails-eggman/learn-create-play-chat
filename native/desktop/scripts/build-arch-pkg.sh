#!/usr/bin/env bash
set -euo pipefail

# Build a standard Arch Linux (.pkg.tar.zst) package from an electron-builder unpacked directory.
# Usage: build-arch-pkg.sh <unpacked_dir> <arch: x86_64|aarch64> <version> <output_dir>

UNPACKED_DIR="${1:?missing unpacked_dir}"
ARCH="${2:?missing arch (x86_64 or aarch64)}"
VERSION="${3:?missing version}"
OUT_DIR="${4:?missing output_dir}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DESKTOP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

PKGNAME="learn-create-play-chat"
PKGVER="${VERSION//-/_}"
PKGREL="1"
BUILDDATE="$(date -u +%s)"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

PKG_ROOT="$WORK_DIR/root"
mkdir -p \
  "$PKG_ROOT/opt/LearnCreatePlayChat" \
  "$PKG_ROOT/usr/bin" \
  "$PKG_ROOT/usr/share/applications" \
  "$PKG_ROOT/usr/share/icons/hicolor/512x512/apps"

cp -a "$UNPACKED_DIR/." "$PKG_ROOT/opt/LearnCreatePlayChat/"
chmod 755 "$PKG_ROOT/opt/LearnCreatePlayChat/learn-create-play-chat-desktop"

cat > "$PKG_ROOT/usr/bin/learn-create-play-chat" <<'EOF'
#!/usr/bin/env bash
SANDBOX_FLAGS=()
if [ ! -u /opt/LearnCreatePlayChat/chrome-sandbox ] && [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo 1)" = "0" ]; then
  SANDBOX_FLAGS=(--no-sandbox)
fi
exec /opt/LearnCreatePlayChat/learn-create-play-chat-desktop "${SANDBOX_FLAGS[@]}" "$@"
EOF
chmod 755 "$PKG_ROOT/usr/bin/learn-create-play-chat"

cat > "$PKG_ROOT/usr/share/applications/learn-create-play-chat.desktop" <<'EOF'
[Desktop Entry]
Name=Learn Create Play Chat
Comment=Community playground synced live with the main site
Exec=/usr/bin/learn-create-play-chat %U
Terminal=false
Type=Application
Icon=learn-create-play-chat
StartupWMClass=learn-create-play-chat-desktop
Categories=Education;Network;
EOF

cp "$DESKTOP_DIR/build/icon-512.png" "$PKG_ROOT/usr/share/icons/hicolor/512x512/apps/learn-create-play-chat.png"

INSTALLED_SIZE="$(du -sb "$PKG_ROOT" | awk '{print $1}')"

cat > "$PKG_ROOT/.PKGINFO" <<EOF
pkgname = ${PKGNAME}
pkgbase = ${PKGNAME}
pkgver = ${PKGVER}-${PKGREL}
pkgdesc = Native desktop app for Learn Create Play Chat synced with the main site
url = https://learn-create-play-chat.vercel.app
builddate = ${BUILDDATE}
packager = Learn Create Play Chat <noreply@learn-create-play-chat.vercel.app>
size = ${INSTALLED_SIZE}
arch = ${ARCH}
license = custom
depend = gtk3
depend = nss
depend = alsa-lib
depend = libxss
depend = libxtst
depend = at-spi2-core
depend = libdrm
depend = mesa
EOF

mkdir -p "$OUT_DIR"
OUT_ARCH="$ARCH"
if [[ "$ARCH" == "x86_64" ]]; then OUT_ARCH="x64"; fi
if [[ "$ARCH" == "aarch64" ]]; then OUT_ARCH="arm64"; fi
OUT_FILE="$(cd "$OUT_DIR" && pwd)/LCPC-linux-${OUT_ARCH}.pkg.tar.zst"

(
  cd "$PKG_ROOT"
  LANG=C bsdtar -czf .MTREE \
    --format=mtree \
    --options='!all,use-set,type,uid,gid,mode,time,size,md5,sha256,link' \
    .PKGINFO opt usr
  LANG=C bsdtar --zstd --options zstd:compression-level=19 -cf "$OUT_FILE" .PKGINFO .MTREE opt usr
)

echo "Built Arch package: $OUT_FILE ($(du -h "$OUT_FILE" | awk '{print $1}'))"
