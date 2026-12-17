#!/usr/bin/env bash
# Signs the native Mac app (ad-hoc, no Apple account needed), then makes the
# .zip (used by in-app updates) and .dmg (used by people downloading) files.
# Usage: package-mac.sh "<path to Learn Create Play Chat.app>" <output folder>
set -euo pipefail

app_bundle="$1"
output_folder="$2"
app_name="$(basename "$app_bundle")"
mkdir -p "$output_folder"

xattr -cr "$app_bundle"
codesign --force --deep --sign - --identifier app.learncreateplaychat.app "$app_bundle"
codesign --verify --deep --strict --verbose=2 "$app_bundle"

# ditto keeps the bundle's symlinks and permissions, which a plain zip can break.
ditto -c -k --keepParent "$app_bundle" "$output_folder/LCPC-mac-arm64.zip"

# The disk image shows the app next to an Applications shortcut to drag it onto.
disk_folder="$(mktemp -d)"
trap 'rm -rf "$disk_folder"' EXIT
cp -R "$app_bundle" "$disk_folder/$app_name"
ln -s /Applications "$disk_folder/Applications"
hdiutil create -volname "Learn Create Play Chat" -srcfolder "$disk_folder" -fs HFS+ -format UDZO -ov "$output_folder/LCPC-mac-arm64.dmg"

# The app is universal, so the Intel file names get the same files.
cp "$output_folder/LCPC-mac-arm64.zip" "$output_folder/LCPC-mac-x64.zip"
cp "$output_folder/LCPC-mac-arm64.dmg" "$output_folder/LCPC-mac-x64.dmg"
ls -lh "$output_folder"
