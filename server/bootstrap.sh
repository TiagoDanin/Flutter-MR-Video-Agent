#!/usr/bin/env bash
# Prepares the Sprite once: ffmpeg and Flutter. Runs INSIDE the Sprite.
# Usage (from outside): sprite exec -s NAME -- bash /home/sprite/bootstrap.sh
set -euo pipefail

FLUTTER_VERSION="${FLUTTER_VERSION:-3.41.1}"
SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"
have() { command -v "$1" >/dev/null 2>&1; }

echo "== packages"
if ! have ffmpeg || ! have xz || ! have unzip || ! have git || ! have curl; then
  $SUDO apt-get update -y
  $SUDO apt-get install -y --no-install-recommends ffmpeg xz-utils unzip curl git ca-certificates
fi

echo "== flutter $FLUTTER_VERSION"
if [ ! -x "$HOME/flutter/bin/flutter" ]; then
  curl -fsSL "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${FLUTTER_VERSION}-stable.tar.xz" \
    | tar -xJ -C "$HOME"
fi
export PATH="$HOME/flutter/bin:$PATH"
git config --global --add safe.directory '*'
flutter config --no-analytics >/dev/null 2>&1 || true
flutter precache --universal >/dev/null 2>&1 || true
flutter --version | head -2

echo "== versions"
node --version
ffmpeg -version | head -1
if have claude; then claude --version; else echo "claude: NOT installed"; fi
free -m | sed -n 1,2p
nproc
df -h "$HOME" | tail -1
