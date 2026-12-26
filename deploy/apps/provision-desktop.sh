#!/usr/bin/env bash
# Add the graphical Linux workspace to a fresh copy of the Windows and Android image.
# Branch: pillar/create
# Connects to: tools/build_desktop.mjs and deploy/apps/desktop.py
set -euo pipefail
sudo apt-get update -qq
sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  xfwm4 xfce4-panel xfdesktop4 xfce4-settings thunar mousepad xfce4-terminal \
  dbus-x11 adwaita-icon-theme python3-gi gir1.2-gtk-3.0 x11-utils
# Skip the first-run panel chooser so the desktop is immediately usable.
settings="$HOME/.config/xfce4/xfconf/xfce-perchannel-xml"
mkdir -p "$settings"
cp /etc/xdg/xfce4/panel/default.xml "$settings/xfce4-panel.xml"
