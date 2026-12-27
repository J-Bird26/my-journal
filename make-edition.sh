#!/bin/bash
# Builds a copy of My Journal with another edition's starter templates (editions/<name>/personal.js).
# Usage: KS_PASS=... ./make-edition.sh standard Friend
# Output: dist-<label>/MyJournal-<label>-Setup-<ver>.exe and MyJournal-<label>-<ver>.apk
set -euo pipefail
cd "$(dirname "$0")"
ED=$1; LABEL=$2
SRC=$PWD; B=/tmp/edition-$ED
rm -rf "$B"; mkdir -p "$B"
tar --exclude=./node_modules --exclude='./dist*' --exclude=./android/signing -cf - . | tar -xf - -C "$B"
ln -s "$SRC/node_modules" "$B/node_modules"
cp "editions/$ED/personal.js" "$B/renderer/js/personal.js"
grep -q "EDITION = '$ED'" "$B/renderer/js/personal.js"
VER=$(node -p "require('./package.json').version")
mkdir -p "dist-$LABEL"
(cd "$B" && ./android/build.sh >/dev/null && cp "dist-android/MyJournal-$VER.apk" "$SRC/dist-$LABEL/MyJournal-$LABEL-$VER.apk")
(cd "$B" && env -i HOME=/root PATH=/usr/local/bin:/usr/bin:/bin WINEDEBUG=-all \
   HTTPS_PROXY="${HTTPS_PROXY:-}" https_proxy="${https_proxy:-}" NO_PROXY="${NO_PROXY:-}" \
   NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-}" SSL_CERT_FILE="${SSL_CERT_FILE:-}" ELECTRON_GET_USE_PROXY=1 \
   GLOBAL_AGENT_HTTPS_PROXY="${GLOBAL_AGENT_HTTPS_PROXY:-${HTTPS_PROXY:-}}" \
   npx electron-builder --win nsis --x64 >/tmp/edition-$ED-win.log 2>&1)
cp "$B/dist/MyJournal-Setup-$VER.exe" "dist-$LABEL/MyJournal-$LABEL-Setup-$VER.exe"
ls -la "dist-$LABEL"
