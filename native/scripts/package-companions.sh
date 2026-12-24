#!/bin/bash
# What it does: Packages Pip for Apple TV and Apple Watch devices and simulators.
# Branch: main
# Connects to: native/ios/project.yml, .github/workflows/release-apps.yml
set -euo pipefail
cd "$(dirname "$0")/../ios"
output="${GITHUB_WORKSPACE:-$(cd ../.. && pwd)}/release-ios"
mkdir -p "$output"

package_companion() {
  local target="$1" platform="$2" sdk="$3"
  local products="build/companions/Build/Products/Release-$sdk"
  xcodebuild -project LearnCreatePlayChat.xcodeproj -scheme "$target" \
    -sdk "$sdk" -configuration Release -derivedDataPath build/companions \
    CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=NO build
  if [[ "$sdk" == *simulator ]]; then
    (cd "$products" && zip -qry "$output/LCPC-$platform-simulator.zip" "$target.app")
  else
    local staging
    staging=$(mktemp -d)
    ditto "$products/$target.app" "$staging/Payload/$target.app"
    (cd "$staging" && zip -qry "$output/LCPC-$platform-unsigned.ipa" Payload)
    rm -rf "$staging"
  fi
}

package_companion PipWatch watchos watchos
package_companion PipWatch watchos watchsimulator
package_companion PipTV tvos appletvos
package_companion PipTV tvos appletvsimulator
