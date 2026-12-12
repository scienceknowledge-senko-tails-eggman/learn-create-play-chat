#!/bin/sh
# Installs the playground CLI for the current user and opens it.
set -eu
umask 077

site=https://learn-create-play-chat.vercel.app
version=v24.24.0
install_dir="${HOME:?Set HOME to your user folder}/.learn-create-play-chat/cli"
mkdir -p "$install_dir"
temporary=$(mktemp -d "$install_dir/.setup.XXXXXXXXXX")
trap 'rm -rf -- "$temporary"' 0
trap 'exit 1' HUP INT TERM

download() {
  curl --fail --silent --show-error --proto '=https' --output "$2" "$1"
}

usable_node() {
  [ -n "$1" ] && "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' >/dev/null 2>&1
}

node_bin=$(command -v node || true)
if ! usable_node "$node_bin"; then
  case "$(uname -s):$(uname -m)" in
    Darwin:arm64) platform=darwin-arm64; checksum=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
    Darwin:x86_64) platform=darwin-x64; checksum=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
    Linux:aarch64|Linux:arm64) platform=linux-arm64; checksum=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8 ;;
    Linux:x86_64) platform=linux-x64; checksum=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 ;;
    *) printf '%s\n' 'Automatic Node.js setup supports 64-bit Intel and ARM Macs and Linux computers.' >&2; exit 1 ;;
  esac
  release="node-$version-$platform"
  node_bin="$install_dir/$release"
  if ! usable_node "$node_bin"; then
    printf '%s\n' 'Getting Node.js for your user folder…'
    archive="$temporary/$release.tar.gz"
    download "https://nodejs.org/dist/$version/$release.tar.gz" "$archive"
    if command -v sha256sum >/dev/null 2>&1; then
      actual=$(sha256sum "$archive")
    else
      actual=$(shasum -a 256 "$archive")
    fi
    if [ "${actual%% *}" != "$checksum" ]; then
      printf '%s\n' 'Node.js download did not match the expected checksum.' >&2
      exit 1
    fi
    tar -xzf "$archive" -C "$temporary" "$release/bin/node"
    if ! usable_node "$temporary/$release/bin/node"; then
      printf '%s\n' 'This Node.js release could not start. You can use the terminal on the playground site.' >&2
      exit 1
    fi
    mv -f "$temporary/$release/bin/node" "$node_bin"
  fi
fi

printf '%s\n' 'Getting the playground CLI…'
download "$site/cli.mjs" "$temporary/cli.mjs"
"$node_bin" --check "$temporary/cli.mjs"
mv -f "$temporary/cli.mjs" "$install_dir/cli.mjs"
if [ "$#" -eq 0 ]; then set -- shell; fi
"$node_bin" "$install_dir/cli.mjs" "$@"
