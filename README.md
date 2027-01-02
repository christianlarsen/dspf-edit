# DSPF-edit

[![Visual Studio Marketplace Version](https://vsmarketplacebadges.dev/version/ChristianLarsen.dspf-edit.svg)](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.dspf-edit)
[![Installs](https://vsmarketplacebadges.dev/installs/ChristianLarsen.dspf-edit.svg)](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.dspf-edit)
[![Rating](https://vsmarketplacebadges.dev/rating-star/ChristianLarsen.dspf-edit.svg)](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.dspf-edit&ssr=false#review-details)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Manual](https://img.shields.io/badge/manual-read%20it-blue)](https://christianlarsen.github.io/dspf-edit/)

**DSPF-edit** turns DDS display-file editing into a visual, live experience right inside VS Code — see the screen you're building as you build it, instead of guessing until you compile.

> 📖 **New here? Start with the [Quick Start](https://christianlarsen.github.io/dspf-edit/quickstart/)** — a few minutes from opening a display file to seeing its screen. Everything else is in the **[full manual](https://christianlarsen.github.io/dspf-edit/)**.

![DSPF-edit demo](assets/demo.gif)

---

## Why DSPF-edit?

### STRSDA is gone. Your screens aren't.

Starting with **IBM i 7.6**, IBM has withdrawn **Screen Design Aid (STRSDA)** from the Application Development ToolSet ([IBM: planning an upgrade to IBM i 7.6](https://www.ibm.com/support/pages/planning-upgrade-ibm-i-76-software)). Your display files are still there, still compiling, still running the business. What's gone is the tool most of us used to draw them.

So how do you change a screen now?

- **By hand** — counting columns 7 to 80 in SEU or a text editor, and compiling to see what you got.
- **RDi** — a full IDE, with a paid licence.
- **DSPF-edit** — free and open source, right inside VS Code.

IBM itself lists **Code for i** among SDA's replacements. If you already write RPG, CL and SQL in VS Code with Code for i, your screens belong there too: one editor, one connection, one workflow — no jumping back to a 5250 session or into a second IDE just to move a field.

### What you get

- **The screen and its source, side by side and in sync.** Type in the source and the screen redraws; drag on the screen and the source changes.
- **Run it in your head, not on the system.** Turn indicators on and off, see error messages on the message line, windows where they open, every subfile row, and each display size — without compiling.
- **More than the screen designer ever did.** Selection fields with radio buttons and check boxes, as your emulator shows them. More than 3 indicators and OR'd conditions, with the continuation lines written for you. Keys and keywords that won't compile, caught before you compile.
- **Menus too.** The menus STRSDA designed (`MNUDDS` + `MNUCMD`) open in the same preview, with each option's command one click away, and new ones are created from scratch.
- **Connected to your IBM i** through Code for i: referenced fields resolved from the database, and your system's decimal format, date separator and edit codes in the preview.

DSPF-edit doesn't replace your compiler — it closes the gap between writing DDS and seeing the screen it produces, matching real **STRSDA** behavior field by field, so what you preview is what you get.

---

## 📖 The manual

Everything DSPF-edit does is explained, step by step and with screenshots, in the **[DSPF-edit manual](https://christianlarsen.github.io/dspf-edit/)**. This README only lists the features: the manual tells you how to use them, what each keyword does on the real screen, and why the preview shows what it shows.

| Start here | Building screens | Going further |
|---|---|---|
| [Install](https://christianlarsen.github.io/dspf-edit/install/) | [Records](https://christianlarsen.github.io/dspf-edit/guides/records/) | [Windows](https://christianlarsen.github.io/dspf-edit/guides/windows/) |
| [Quick Start](https://christianlarsen.github.io/dspf-edit/quickstart/) | [Fields](https://christianlarsen.github.io/dspf-edit/guides/fields/) | [Subfiles](https://christianlarsen.github.io/dspf-edit/guides/subfiles/) |
| [Structure tree](https://christianlarsen.github.io/dspf-edit/guides/schema-tree/) | [Constants](https://christianlarsen.github.io/dspf-edit/guides/constants/) | [Multiple display sizes](https://christianlarsen.github.io/dspf-edit/guides/display-sizes/) |
| [Screen Preview](https://christianlarsen.github.io/dspf-edit/guides/screen-preview/) | [Indicators and conditions](https://christianlarsen.github.io/dspf-edit/guides/indicators/) | [Referenced fields](https://christianlarsen.github.io/dspf-edit/guides/referenced-fields/) |
| [Configuration](https://christianlarsen.github.io/dspf-edit/guides/configuration/) | [Colors and attributes](https://christianlarsen.github.io/dspf-edit/guides/colors-attributes/) | [Column ruler](https://christianlarsen.github.io/dspf-edit/guides/column-ruler/) |
| [Help and support](https://christianlarsen.github.io/dspf-edit/help-and-support/) | [Command keys](https://christianlarsen.github.io/dspf-edit/guides/command-keys/) | [Menus](https://christianlarsen.github.io/dspf-edit/guides/menus/) |

---

## ✨ Features

### 🖥️ Screen Preview — see it before you compile

**What it shows**
  - A green-screen-style preview of a record: fields and constants with their colors and `DSPATR` attributes, and placeholders for output, input and both fields.
  - Numbers edited with `EDTCDE()`/`EDTWRD()` as they'll look, with the decimal and date separators set in the "⚙ Configuration" panel (or read from the connected IBM i), including the system's user-defined edit codes `EDTCDE(5)` to `EDTCDE(9)`.
  - A field coded with `CNTFLD(n)` wraps across several lines, `n` characters each, all starting at its column — as RDi previews it. A field too long for its line wraps as the system does.
  - Selection fields (`SNGCHCFLD`/`MLTCHCFLD`) show radio buttons or check boxes, as emulators show them, or numbered choices as the screen designer does — set in the "⚙ Configuration" panel's **Display Type**.
  - A function-key legend (`F3`, `F12`, ...) with every command key available to the record (file and record level). A key whose indicator condition isn't met still shows, dimmed; it's highlighted when it's active.
  - An active `ERRMSG()`/`ERRMSGID()`, or a subfile's `SFLMSG()`, shows on the message line (a window's own, unless it has `*NOMSGLIN`); `ERRMSG()` takes priority over `SFLMSG()`, as in the DDS reference.

**Indicators and display sizes**
  - Turn indicators on and off to see which fields, constants and attributes show.
  - "◌ Hidden" shows what isn't visible right now — conditioned on indicators that are off, or with `DSPATR(ND)` — as dotted outlines. Hovering one says why it's hidden, and clicking it selects it, to move or edit it without turning on its indicators.
  - For files with more than one `DSPSIZ` format (`*DS3`/`*DS4`), switch which one is previewed: window positions and sizes and conditioned elements are resolved for it, and changes made in the preview only affect that size.
  - The display format chosen stays when switching to another record, and each record keeps its own indicators.
  - Save the indicators on with a name ("New customer", "Error"...) and apply them again from the "⋮" menu next to "Indicators", which also turns them all on or off. Kept for each record, for you only, without touching the source.

**Editing on the screen**
  - Drag fields and constants to move them.
  - "+ Field" / "+ Constant": click a point on the screen to add one there, with the same prompts as the tree.
  - Select one element, several (Ctrl/Cmd+click) or a whole area ("⬚ Area") to get the "⋮ Actions" menu — also on right-click: colors, attributes, copy, delete, and for a single element the same commands as the tree (rename, indicators, validity checks, keying options, editing keywords, error messages, choices...). Several elements can be aligned left, center or right.
  - "Copy Format..." copies a field or constant's colors, attributes, indicators and/or number editing; "Paste Format" applies them to the selected elements.
  - Keyboard: `Ctrl`/`Cmd`+`C` copies the selected elements and `Ctrl`/`Cmd`+`V` pastes them, `Delete`/`Backspace` deletes them after confirming, and `Ctrl`/`Cmd`+`Z` undoes the last change. All the keys are in the manual's [Keyboard shortcuts](https://christianlarsen.github.io/dspf-edit/guides/screen-preview/#keyboard-shortcuts).

**Windows**
  - `WINDOW` records are drawn at their real position, with their title (`WDWTITLE`) and border; resize and move them with the mouse. Windows shared through `WINDOW(record-name)` are supported.
  - Click a window's title to edit it. Its "⋮" menu aligns it (left, center or right; top, center or bottom) or changes its position: fixed, relative to the cursor (`*DFT`) or at a line and position in fields.

**Subfiles**
  - All `SFLPAG` rows are shown, with the subfile's control and detail records together; detail rows can't be dragged over the control record's content.
  - A horizontal subfile (`SFLLIN`) shows its records in several columns.
  - The `SFLDROP`/`SFLFOLD` key switches between truncated and folded, as on the real screen.

**Several records at once**
  - Overlay other records, dimmed, behind the one being previewed, to see how they compose. A subfile's two records, and the record named in `WINDOW(record-name)`, come along on their own (configurable).
  - Double-click a dimmed record to switch the preview to it.
  - "Preview in New Tab" (in the tree, or as a CodeLens above the record) opens a record in a tab of its own, to see and edit several at the same time, in tabs or side by side.

**The panel**
  - A compact toolbar: size, display format, overlay, indicators, add buttons.
  - Stays in sync with the structure tree, in both directions.
  - "Focus" makes the preview, or several side by side, fill the editing area; "Show code" brings the source back.
  - "? Manual" opens the manual's guide for what you're previewing (windows, subfiles, the preview itself).

📖 Manual: [Screen Preview](https://christianlarsen.github.io/dspf-edit/guides/screen-preview/) · [Windows](https://christianlarsen.github.io/dspf-edit/guides/windows/) · [Subfiles](https://christianlarsen.github.io/dspf-edit/guides/subfiles/) · [Multiple display sizes](https://christianlarsen.github.io/dspf-edit/guides/display-sizes/)

### 🧭 Structure tree
  - Shows the file, its records, and each record's fields, constants and keywords; click any of them to jump to its line.
  - "Collapse to Records", in the tree's title bar, closes everything and leaves the records listed, ready to pick one.
  - An OR'd condition is grouped into its ANDed parts ("Group 1 (AND)" / "OR" / ...); hovering a conditioned element shows the whole condition (e.g. `51 AND NOT 61 AND 53  OR  52`).
  - Right-click for what applies to each element:

**File**
  - New record.
  - Command keys: add, change, remove or condition with indicators. Keys that won't compile are caught: the same key as CA in one place and CF in another, or at both file and record level.
  - Display Sizes: which standard sizes (`*DS3`/`*DS4`) the file declares and which one is the primary, the one a display that can show both uses. Add a size, remove one, or change their order.
  - Change Input Default (`CHGINPDFT`): removes the automatic underline of input fields.
  - Reference File (`REF`): the database file referenced fields take their definition from.

**Records**
  - New, copy, delete, sort elements, and preview in the main preview or in a new tab (also inline buttons on the record).
  - Add field, add constant, add "buttons" (constants for the record's command keys).
  - Command keys and indicators, as at file level; Change Input Default for the record.
  - Overlay (`OVERLAY`) and Return Cursor Location (`RTNCSRLOC`, and `SFLCSRRRN` on subfiles), creating and deleting their hidden fields.
  - Subfile Settings: a subfile control record's size, page, keywords, indicators and hidden fields in one list: check to add, uncheck to remove, and change their values.
  - Subfile control records: Add Commands Record, Subfile Drop/Fold (`SFLDROP`/`SFLFOLD`), Subfile End (`SFLEND`), Subfile Record Number (`SFLRCDNBR`), Subfile Columns (`SFLLIN`) and Subfile Messages (`SFLMSG`).
  - Window records: Change Window Size (every display size at once), Change Window Position and Change Window Title.

**Fields**
  - Edit (name, size, alphanumeric ↔ numeric, usage output/input/both, offering to remove keywords that no longer apply), rename, copy, remove.
  - Position: absolute, relative to another element, or centered.
  - Colors and attributes; indicators, with up to 9 ANDed indicators (continuation lines written for you) and OR'd conditions.
  - Validity checks, keying options (`CHECK`), editing keywords (`EDTCDE`/`EDTWRD`/`EDTMSK`) and error messages (`ERRMSG`/`ERRMSGID`).
  - Split into lines (`CNTFLD`).
  - Selection fields: Add Field creates single-choice (radio buttons) and multiple-choice (check boxes) fields with their choices; **Choices** changes, adds, removes and arranges them, with the control fields (`CHCCTL`) of a multiple-choice field.

**Constants**
  - Edit, copy, remove, fill with characters.
  - Position, colors and attributes, and indicators, as for fields.

**Attributes**
  - Change their indicators, or remove them.

📖 Manual: [Structure tree](https://christianlarsen.github.io/dspf-edit/guides/schema-tree/) · [Records](https://christianlarsen.github.io/dspf-edit/guides/records/) · [Fields](https://christianlarsen.github.io/dspf-edit/guides/fields/) · [Constants](https://christianlarsen.github.io/dspf-edit/guides/constants/) · [Indicators](https://christianlarsen.github.io/dspf-edit/guides/indicators/) · [Command keys](https://christianlarsen.github.io/dspf-edit/guides/command-keys/)

### 📋 Menus (MNUDDS + MNUCMD) — new

The menus created with `CRTMNU TYPE(*DSPF)`: the menu image (`MNUDDS` member) and its commands (`MENUQQ`, `MNUCMD`), worked with as one menu.

**Opening a menu**
  - A `MNUDDS` member opens as a menu: the tree says **Menu**, and the preview is the menu's. Opening its `MENUQQ` member opens the menu image too.
  - Only what a menu takes is offered: constants, with their colors and attributes. No fields, indicators, records or windows.

**The preview**
  - The command line (`===>`) as `CRTMNU` adds it: **Long**, **Short** or **None** (`CMDLIN`), with or without **Function keys** (`DSPKEY`), chosen in the toolbar and remembered for each menu.
  - Hovering an option's number shows the command it runs.
  - The rows the created menu keeps for itself are hatched, and text can't be moved or added there; text already there is flagged in the **Problems** panel.

**Menu Commands**
  - "☰ Commands" in the preview, or right-click in the tree: every option (01-99) with its command, written straight into the `MENUQQ` member as STRSDA writes it, long commands included.
  - Warns about options shown on the menu without a command, and commands whose option isn't on the menu.
  - Creates the `MENUQQ` member when it doesn't exist, on the IBM i (after asking) or as a local file.

**Compile Menu**
  - "▶ Compile" in the preview, or right-click in the tree: creates the menu on the IBM i through Code for i, its display file, its message file with each option's command and the menu object, with the command line and function keys chosen in the preview. Run it again after any change.

**New menus**
  - An empty `MNUDDS` member offers **Create Menu**: the menu STRSDA creates, with your title and texts.
  - The "Selection or command" prompt, and SDA's `A* CMDPROMPT` comment above it, are kept as STRSDA writes them, and the prompt can't be deleted.

📖 Manual: [Menus](https://christianlarsen.github.io/dspf-edit/guides/menus/)

### ✅ Help while editing the source
  - Column ruler: the DDS format line (`.....AAN01N02N03T.Name++++++RLen++TDpBLinPos...`) above the line being edited, with each column area outlined; hover an area to see its name. `Shift+F4` turns it on and off.
  - Mistakes the compiler would reject are underlined and listed in the **Problems** panel, with the compiler's message ID where confirmed and a Quick Fix where it's clear what was meant:
    - Indicators in the wrong columns (e.g. `50` typed one column early), and display size names such as `*DS4` out of place.
    - `SFLDROP`/`SFLFOLD` on a subfile where `SFLPAG` equals `SFLSIZ` (`CPF7885`).
    - A field or constant on a window's message line or below the window (`CPD7830`), and a subfile control record with fields both above and below its subfile (`CPD7812`).

📖 Manual: [Column ruler](https://christianlarsen.github.io/dspf-edit/guides/column-ruler/) · [Indicators in the wrong columns](https://christianlarsen.github.io/dspf-edit/guides/indicators/#indicators-in-the-wrong-columns) · [SFLPAG equal to SFLSIZ](https://christianlarsen.github.io/dspf-edit/guides/subfiles/#sflpag-equal-to-sflsiz)

### 🔗 With a connection to IBM i
Through the [Code for i](https://marketplace.visualstudio.com/items?itemName=HalcyonTechLtd.code-for-ibmi) extension:
  - Resolve Referenced Field: the real type, length and decimals of a referenced field, with its own overrides (e.g. `+4`) applied on top — or straight from the source for one referencing a field of the same source (`*SRC`), no connection needed. "Resolve All Referenced Fields" in the status bar does every pending one at once.
  - The decimal format (`QDECFMT`), the date separator (`QDATSEP`) and the user-defined edit codes, read with one click from the "⚙ Configuration" panel.

📖 Manual: [Referenced fields](https://christianlarsen.github.io/dspf-edit/guides/referenced-fields/) · [Configuration](https://christianlarsen.github.io/dspf-edit/guides/configuration/)

### 🎛️ Configuration panel
  - Preview colors, decimal format and date separator, and **Display Type** (graphical or text only).
  - How **New Record** creates windows: asking, at a fixed position, or relative to the cursor.
  - What **New Record** writes on a subfile's control record: keywords, indicators and hidden fields.
  - Which records the preview overlays on its own, whether moving an element keeps its relative ("+n") position, and the column ruler.

📖 Manual: [Configuration](https://christianlarsen.github.io/dspf-edit/guides/configuration/)

---

## 🚀 How to Use

1. Open a DDS display file (or a menu, `MNUDDS`) in VS Code.  
2. Go to **explorer view** in VS Code.
3. The **schema view** will appear automatically with the name "DSPF STRUCTURE".  
4. Use **left-click** to navigate, or **right-click** to access contextual options.  

The **[Quick Start](https://christianlarsen.github.io/dspf-edit/quickstart/)** walks you through it with screenshots, and the **[full manual](https://christianlarsen.github.io/dspf-edit/)** covers every feature.

---

## ⚙️ Requirements

- Visual Studio Code **v1.75** or higher.

---

## 🐞 Known Issues

No known blocking issues right now. Please [open an issue](https://github.com/christianlarsen/dspf-edit/issues) if something isn't working as expected!

---

## 📝 To Do

- Bug fixes.  
- Many new features to come!  

---

## 📦 Version History
See the full changelog [here](./CHANGELOG.md).

### Latest
**1.27.0** - 2027-01-02
- Added: "Subfile Settings..." on a subfile control record: a list to add, change or remove its subfile keywords, with their indicators, and the program's own hidden fields. From the tree, or from the preview's "⋮ Actions" with nothing selected.
- Added: in the "⚙ Configuration" panel, "New Records > Subfiles" sets what "New Record" writes on a subfile's control record. By default, it's the same as before.
- Added: a "Configuration" button in the tree's title bar, and "DSPF Edit: Configuration" in the Command Palette.
- Changed: the "⚙ Configuration" panel has its settings in sections that open and close.
- Fixed: renaming a field or a record also changes its name in the keywords that use it, such as `RTNCSRLOC`, `SFLCTL` or `WINDOW`. Removing a field that a keyword uses says which one first.
- Fixed: the "⚙ Configuration" panel could show old values after switching to another tab and back.

---

## ⭐ Enjoying DSPF-edit?

If it's saving you trips to SEU or STRSDA, please consider [leaving a rating on the Marketplace](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.dspf-edit&ssr=false#review-details) — it takes 10 seconds and is the single biggest thing that helps other IBM i developers find it.

💬 **Feedback is welcome!** Please leave a comment, [open an issue](https://github.com/christianlarsen/dspf-edit/issues), and enjoy using DSPF-edit.
