#!/bin/sh
# Makes the manual's screenshots and puts them in manual/public/screenshots:
#   ./make.sh            all of them
#   ./make.sh preview    only the preview ones (preview-*.png)
#   ./make.sh ui         only the VS Code ones (ui-*.png)
# SCENES=ui-tree,ui-edit-field ./make.sh ui   only those scenes.
# See README.md for what it needs, and for keeping the mouse on the Mac's own display.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
what="${1:-all}"

(cd "$repo" && npm run compile >/dev/null)
mkdir -p "$here/.work"

if [ "$what" = "all" ] || [ "$what" = "preview" ]; then
    rm -rf "$here/.work/preview/png"
    node "$here/launch.js" preview 2>&1 | grep '^captured' || true
    node "$here/preview/render.js"
    python3 "$here/crop.py" preview
fi

if [ "$what" = "all" ] || [ "$what" = "ui" ]; then
    # Lists the windows, to photograph only the test VS Code's (built once)
    [ -x "$here/.work/winlist" ] || swiftc -O "$here/ui/winlist.swift" -o "$here/.work/winlist"
    rm -rf "$here/.work/ui/png"
    node "$here/launch.js" ui 2>&1 | grep -E '^(shot|scene failed|command failed)' || true
    python3 "$here/crop.py" ui
fi
