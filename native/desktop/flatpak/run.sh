#!/usr/bin/env bash
export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"
exec zypak-wrapper /app/main/learn-create-play-chat-desktop "$@"
