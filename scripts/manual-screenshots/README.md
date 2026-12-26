# Manual screenshots

Makes the screenshots of the manual (`manual/public/screenshots`) from the extension as it is in
`src/`, so they can be made again whenever the preview or a command changes:

- `preview-*.png`: the Screen Preview. The extension runs in a test VS Code, and what each preview
  draws is saved and drawn again in headless Chrome, with the extension's own `media/preview.js`
  and `preview.css`, where clicks, drags and toolbar buttons are done for the picture.
- `ui-*.png`: VS Code itself (the tree, the command windows, the panels). The test VS Code's
  window is photographed with macOS's `screencapture`, then cropped to the part the manual needs.

## Running it

From the repository's root:

```sh
scripts/manual-screenshots/make.sh            # all of them
scripts/manual-screenshots/make.sh preview    # only preview-*.png
scripts/manual-screenshots/make.sh ui         # only ui-*.png
SCENES=ui-tree,ui-edit-field scripts/manual-screenshots/make.sh ui    # only those
OUT=/tmp/shots scripts/manual-screenshots/make.sh                       # elsewhere, to compare first
```

It compiles the extension first. The test VS Code is the one `npm test` uses (`.vscode-test/`).

While `ui` runs (a few minutes), don't use the computer:

- **Keep the mouse pointer on the Mac's own display.** VS Code opens the window on the display
  the pointer is on, and an external display that isn't retina gives half the detail and crops
  that don't fit.
- Each scene leaves a picker or panel open for the picture; a click elsewhere would close it.

## What it needs

- macOS: `screencapture`, and `swiftc` (Xcode Command Line Tools) for `ui/winlist.swift`, which
  finds the test VS Code's window. The app the script is run from (Terminal, VS Code...) needs
  **Screen Recording** permission (System Settings → Privacy & Security), or the pictures are empty.
- Google Chrome (or its path in `CHROME`).
- Python 3 with Pillow: `pip3 install pillow`.
- The first `ui` run installs the IBM i Languages extension in the test VS Code (it colors the
  DDS source), so it needs internet once.

## Scenes

Each screenshot is a scene, named as its file in the manual:

- `preview/scenes.json`: the source and record, the messages sent to the extension as if clicked
  in the toolbar (`toExtension`: indicators, overlays...), what's done in the page (`inPage`:
  `button`, `click` with `additive`, `drag`, `marquee`) and the page's size (`windowSize`).
- `ui/scenes.json`: the source (`file`, `testing05.dspf` if not given), the tree node selected
  (`select`: `record`, `element`, `file` or `records`), the command run (`command`, without
  `dspf-edit.`), its `argument` instead of the node, the Configuration panel's sections open
  (`openSections`, by their ids), and the crop (`crop`: left, top, right, bottom, as fractions of the window).

The sources are in `sources/`. They are invented examples: never use a real one (customers,
libraries, programs), since the screenshots are published with the manual. The look comes from
`settings.json` (Monokai theme, as the author's VS Code).

`.work/` keeps the test VS Code's profile, the captures and the pages: it isn't committed.
