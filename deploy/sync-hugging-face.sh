#!/bin/bash
set -euo pipefail

repo=scienceknowledge00/learn-create-play-chat
: "${HF_TOKEN:?Set the HF_TOKEN GitHub Actions secret.}"
root="$(git rev-parse --show-toplevel)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/askpass" <<'ASK'
#!/bin/sh
case "$1" in
  *Username*) printf '%s\n' scienceknowledge00 ;;
  *Password*) printf '%s\n' "$HF_TOKEN" ;;
  *) exit 1 ;;
esac
ASK
chmod 0700 "$tmp/askpass"
export GIT_ASKPASS="$tmp/askpass" GIT_TERMINAL_PROMPT=0
GIT_LFS_SKIP_SMUDGE=1 git clone "https://huggingface.co/spaces/$repo" "$tmp/space"
git -C "$tmp/space" lfs install --local
git -C "$tmp/space" lfs track 'prototype/games/godot/editor/*.wasm.gz'
# Replace the app directories so deleted source files also disappear from the mirror.
git -C "$tmp/space" rm -rq --ignore-unmatch -- community prototype tools
git -C "$root" archive HEAD Dockerfile .dockerignore community prototype tools/start_hosted.py tools/database_snapshots.py |
  tar -xf - -C "$tmp/space"
cp "$root/deploy/hugging-face-space.md" "$tmp/space/README.md"
printf '\nENV PORT=7860 LEARN_DATA_DIR=/tmp/learn-create-play-chat LEARN_SNAPSHOT_DIR=/snapshots\nEXPOSE 7860\n' >> "$tmp/space/Dockerfile"
git -C "$tmp/space" add .gitattributes README.md Dockerfile .dockerignore community prototype tools
if git -C "$tmp/space" diff --cached --quiet; then exit 0; fi
git -C "$tmp/space" -c user.name='Learn Create Play Chat deploy' -c user.email='deploy@users.noreply.github.com' \
  commit -qm "Deploy GitHub commit $(git -C "$root" rev-parse --short HEAD)"
git -C "$tmp/space" push origin HEAD:main
