#!/usr/bin/env bash
# Build netball-manager.jsx from the source tarball and install it
# into a Vite project.
#
# Usage:  ./build-netball.sh <path-to-tarball> <path-to-vite-project>
# e.g.    ./build-netball.sh ~/Downloads/netball-manager-src.tar.gz ~/netball

set -euo pipefail

TARBALL="${1:?Usage: $0 <tarball> <vite-project-dir>}"
PROJECT="${2:?Usage: $0 <tarball> <vite-project-dir>}"

WORKDIR="$HOME/netball-src"

[ -f "$TARBALL" ] || { echo "No tarball at: $TARBALL"; exit 1; }
[ -d "$PROJECT/src" ] || { echo "No Vite project at: $PROJECT (expected a src/ dir)"; exit 1; }

echo "Extracting to $WORKDIR"
mkdir -p "$WORKDIR"
tar -xzf "$TARBALL" -C "$WORKDIR"

SRC="$WORKDIR/netball-manager"
[ -d "$SRC" ] || { echo "Expected $SRC after extraction; check the tarball layout"; exit 1; }
cd "$SRC"

# bundle.mjs writes to /mnt/user-data/outputs, which only exists in Claude's
# sandbox. Point it at the current directory instead. Keep a pristine copy so
# re-running the script doesn't rewrite an already-rewritten path.
if [ ! -f tools/bundle.mjs.orig ]; then
  cp tools/bundle.mjs tools/bundle.mjs.orig
fi
sed 's#/mnt/user-data/outputs/#./#g' tools/bundle.mjs.orig > tools/bundle.mjs

echo "Running invariants"
node tests/regression.mjs || {
  echo "Regression tests failed — not installing. Fix the engine first."
  exit 1
}

echo "Bundling"
node tools/bundle.mjs

OUT="$SRC/netball-manager.jsx"
[ -f "$OUT" ] || { echo "Bundler did not produce $OUT — check its output path"; exit 1; }

echo "Installing into $PROJECT"
cp "$OUT" "$PROJECT/src/NetballManager.jsx"

# Only write App.jsx if it isn't already wired up, so local edits survive.
APP="$PROJECT/src/App.jsx"
if ! grep -q "NetballManager" "$APP" 2>/dev/null; then
  [ -f "$APP" ] && cp "$APP" "$APP.bak" && echo "Backed up App.jsx to App.jsx.bak"
  cat > "$APP" <<'EOF'
import NetballManager from './NetballManager.jsx';

export default function App() {
  return <NetballManager />;
}
EOF
  echo "Wrote App.jsx"
else
  echo "App.jsx already imports NetballManager — left alone"
fi

echo
echo "Done. Now:  cd $PROJECT && npm run dev"
