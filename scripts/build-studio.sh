#!/usr/bin/env bash
# Builds the patched openDAW studio into editor-web/ (see docs/FEASIBILITY.md section 1).
# Usage: scripts/build-studio.sh <scratch-dir>   (needs node, npm, git, rustup with nightly rust-src and wasm32-unknown-unknown)
set -euo pipefail
SCRATCH="$(cd "$1" && pwd)"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
SHA=00a9bf1ebab35f650b9eb35b760068e61795d80d
SRC="$SCRATCH/opendaw-src"
if [ ! -d "$SRC/.git" ]; then
  git init -q "$SRC"; git -C "$SRC" remote add origin https://github.com/andremichelle/openDAW.git
  git -C "$SRC" fetch -q --depth 1 origin "$SHA"; git -C "$SRC" checkout -q FETCH_HEAD
fi
cd "$SRC"
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
npx turbo run build --continue --filter="@opendaw/app-studio^..." --filter="!@opendaw/stock-plugins" --filter="!@opendaw/studio-core-wasm" || echo "turbo reported failures; checking outputs below"
mkdir -p "$SCRATCH/npm" && cd "$SCRATCH/npm"
npm pack @opendaw/studio-core-wasm@0.3.12 @opendaw/stock-plugins@0.0.10 --silent
for p in studio-core-wasm:core-wasm stock-plugins:stock-plugins; do
  pkg="${p%%:*}"; dir="${p##*:}"; rm -rf "x-$pkg"; mkdir "x-$pkg"; tar xzf opendaw-$pkg-*.tgz -C "x-$pkg"
  rm -rf "$SRC/packages/studio/$dir/dist"; cp -r "x-$pkg/package/dist" "$SRC/packages/studio/$dir/dist"
done
cd "$SRC"
git apply --check "$HERE/patches/0001-host-bridge.patch" 2>/dev/null && git apply "$HERE/patches/0001-host-bridge.patch" || echo "patch already applied or failed"
cd packages/app/studio && npx tsc --noEmit && npx vite build
OUT="$HERE/editor-web"; rm -rf "$OUT"; mkdir -p "$OUT"; cp -r dist/. "$OUT/"
cd "$OUT"
find . \( -name '*.map' -o -name '*.br' -o -name 'ort-wasm*' -o -name 'sitemap.xml' -o -name 'robots.txt' -o -name 'manifesto.md' \) -delete
rm -f become_a_patron_button.png tone3000-callback.html auth-callback.html images/loopmasters.webp images/modeaudio.webp images/tone3000.svg images/classroom.webp images/studio-meta.jpg images/become_a_patron_button.png
cd "$HERE" && node scripts/make-manifest.mjs editor-web
