#!/bin/sh
set -eu
mkdir -p "$HOME" /tmp/.X11-unix
export ANDROID_USER_HOME="$HOME/.android"
Xvfb :99 -screen 0 1024x720x24 -nolisten tcp >&2 &
xpid=$!
until xdpyinfo >/dev/null 2>&1; do kill -0 "$xpid"; sleep .1; done
openbox >&2 &
case "$1" in
  calculator) xcalc -geometry 420x560+300+60 >&2 & ;;
  editor) xedit -geometry 980x650+10+10 >&2 & ;;
  notepad) wine notepad.exe >&2 & ;;
  android)
    adb connect "$ANDROID_DEVICE" >&2
    /opt/scrcpy/scrcpy -s "$ANDROID_DEVICE" --new-display=960x680 --start-app="$ANDROID_PACKAGE" --no-audio --no-clipboard-autosync >&2 & ;;
  *) exit 1 ;;
esac
app=$!
x11vnc -localhost -rfbport 5900 -display :99 -nopw -forever -quiet >&2 &
(while kill -0 "$app" 2>/dev/null; do sleep 1; done; kill -TERM "$xpid") >&2 &
exec socat STDIO TCP:127.0.0.1:5900,retry=40,interval=0.1
