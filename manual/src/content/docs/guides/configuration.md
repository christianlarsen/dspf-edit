---
title: Configuration
description: Numeric formatting, new window and subfile records, preview overlay, source editor and preview color settings.
---

![The Configuration panel, with the Colors section open and the current value of each closed section on its right](/dspf-edit/screenshots/ui-configuration.png)

Open the panel with the gear button (**Configuration**) in the title bar of the **DSPF STRUCTURE** panel, which works before the file has any record, with **⚙ Configuration** in the [Screen Preview](/dspf-edit/guides/screen-preview/), or with **DSPF Edit: Configuration** in the Command Palette.

The panel's settings are in sections that open and close with a click on their name: **New Records** (**Windows**, **Subfiles**), **Preview** (**Colors**, **Display Type**, **Overlay**, **Moving Elements**), **Numbers and Dates** (**Decimal Format**, **Date Separator**) and **Source Editor**. A closed section shows its current value on the right, and the panel remembers which ones you left open.

## Numeric (decimal) formatting

The decimal point and thousands-separator convention used to preview `EDTCDE()`-edited numeric fields — for example `1,234.56` (US) versus `1.234,56` (European) — is configurable from the **⚙ Configuration** panel in the [Screen Preview](/dspf-edit/guides/screen-preview/).

You can either:

- Pick the convention manually, or
- Fetch it with one click from the connected IBM i's `QDECFMT` system value, via [Code for i](https://marketplace.visualstudio.com/items?itemName=HalcyonTechLtd.code-for-ibmi).

This only affects how numeric fields are *rendered in the preview* — it doesn't change the DDS source.

### User-defined edit codes

`EDTCDE(5)` to `EDTCDE(9)` are user-defined edit codes. What they do is not part of DDS: each IBM i holds its own definition of them, in the edit descriptions `QEDIT5` to `QEDIT9`, and an installation can change them. The extension can only know how they look by asking the system.

**Fetch from IBM i** reads them in the same click as `QDECFMT`. The message shown afterwards says which codes were read. From then on, a field using one of them previews as STRSDA shows it, for example `9,999.99CR` for a 6,2 field with the IBM-supplied `EDTCDE(5)`.

- These codes ignore the decimal convention chosen above. Each edit description carries its own decimal point and separators.
- **Reset to Default** forgets the edit descriptions that were read, along with resetting the decimal convention.
- Until they are fetched, or if a code could not be read, a field using it previews with no editing.
- What was read belongs to the system it was read from. After connecting to a different IBM i, fetch again.

## New window records

**New Records > Windows** in the **⚙ Configuration** panel says how **New Record** creates a window record, or a subfile in a window. Changes save immediately.

- **Ask for size and position** (the default): it asks for the window's size, its position and its title.
- **Create at a fixed position**: it asks nothing about the window and creates it as `WINDOW(2 2 10 40)`.
- **Create relative to the cursor**: the same, as `WINDOW(*DFT 10 40)`.

Without asking, the window is then sized and moved with the mouse in the [Screen Preview](/dspf-edit/guides/screen-preview/), and its title set with **Change Window Title**. A subfile in a window still asks for what belongs to the subfile. To place a window at the line and position in fields (`WINDOW(&LIN &POS ...)`), use **Change Window Size** afterwards. See [Windows](/dspf-edit/guides/windows/).

## New subfile records

**New Records > Subfiles** in the **⚙ Configuration** panel says what **New Record** writes on the control record (`SFLCTL`) of a subfile, in a window or not. It only affects subfiles created from then on.

![The Subfiles section: a row for each keyword and, below, the source New Record will write](/dspf-edit/screenshots/ui-configuration-subfiles.png)

**What New Record will write**, at the bottom, shows the resulting control record and changes with each setting saved. `SFLCTL` and `SFL` stand for the names you give the records, and `SFLSIZ(....)` or `SFLPAG(....)` for a value with no proposal. A subfile in a window also gets the window's keywords.

| Row | By default | What can change |
|---|---|---|
| `SFLSIZ`, `SFLPAG` | No proposal | The values proposed. **New Record** still asks for both, with these already typed: `Enter` accepts them |
| `OVERLAY` | Written, no indicator | Leave it out, indicator |
| `RTNCSRLOC` | `&WSRECNAM &WSFLDNAM` | Leave it out, names of its two fields |
| `SFLCSRRRN` | `&WSFLRRN` | Leave it out, name of its field |
| `SFLDSP` | `N80` | Indicator. It's always written, as a subfile needs it |
| `SFLDSPCTL` | `N80` | Leave it out, indicator |
| `SFLCLR` | `80` | Leave it out, indicator (required) |
| `SFLINZ` | Not written | Add it, with or without `SFLRNA`, indicator (`81`) |
| `SFLDLT` | Not written | Add it, indicator (`82`, required) |
| `SFLEND` | `*MORE`, `N80` | Leave it out, type (`*MORE`, `*PLUS`, `*SCRBAR`), indicator (required) |
| `SFLDROP` | Not written | Add it, key (`CF10`), indicator |
| `SFLFOLD` | Not written | Add it, key (`CF10`), indicator |
| `SFLRCDNBR` | Not written | Add it, options (`CURSOR`, `*TOP`, both or none), its field (`NBR`) |
| Program fields | `NRR, NBR` | Names of the hidden `4S 0` fields for your program, or none |

- An indicator is typed as `80` (on) or `N80` (off). Leave it blank for none.
- Leaving out `RTNCSRLOC` or `SFLCSRRRN` leaves out their hidden fields too, and a renamed field changes in the keyword and in its definition.
- `SFLDROP` and `SFLFOLD` must use the same key if both are written. With either of them, **New Record** only takes an `SFLPAG` smaller than `SFLSIZ`, since the file doesn't compile when they're equal. They only make a difference on a subfile whose records take more than one line. See [Fold and truncate](/dspf-edit/guides/subfiles/#fold-and-truncate-sfldropsflfold).
- `SFLINZ` fills the subfile with blank records each time it's in effect, over what was written before. Without an indicator, that's on every output of the control record. `SFLRNA`, which needs `SFLINZ`, leaves those records not active until something is written in them.
- `SFLRCDNBR` goes on a hidden `4S 0` field: one of the program fields if it has the same name, as `NBR` does by default, or one of its own.
- Changes save immediately, unless a value isn't valid: it's marked with the reason, and nothing is saved until it's corrected.
- **Reset to Default** goes back to the values in the table.

## Display type

**Preview > Display Type** in the **⚙ Configuration** panel says what kind of display the [Screen Preview](/dspf-edit/guides/screen-preview/) draws for. The same display file looks different on each, and changes apply to an open preview at once.

- **Graphical** (the default): how most emulators show a screen, on a display that supports the enhanced interface. A selection field shows a radio button (`SNGCHCFLD`) or a check box (`MLTCHCFLD`) before each choice, starting at the field's position, without its input field or choice numbers, and each choice's mnemonic is underlined. With `*NOSLTIND` there are none, and the text starts at the field's position.
- **Text only**: as the screen designer shows it. A selection field shows its input field, with the choices numbered after it (`1. DEV`).

See [Selection fields](/dspf-edit/guides/fields/#selection-fields).

## Preview overlay

Two settings in **Preview > Overlay**, in the **⚙ Configuration** panel, control the [Overlay](/dspf-edit/guides/screen-preview/#overlay) list of the Screen Preview. Both are on by default, and changes save immediately.

- **Show a subfile's detail and control records together**: while on, previewing a subfile record, or checking one as an overlay, also shows its other half, checked and locked. Turn it off to preview a subfile record on its own, and check its other half yourself when you want it.
- **Keep checked overlays when switching to another record**: while on, the overlays you checked stay checked when you switch to another record of the same file. Turn it off to start each record with only what's added on its own: its subfile pair (if the setting above is on) and the record named in its `WINDOW(record-name)`.

The record named in `WINDOW(record-name)` is always shown, whatever these settings say, since the window is built from it.

## Moving elements

**Change relative positions to fixed ones when moving an element** (in **Preview > Moving Elements**, on by default) decides what happens when a field or constant with a relative position (a "+n" Position, or a blank Line) is dragged in the preview. On, it gets a fixed position. Off, it stays relative: it can only be moved along its row, and its "+n" is written again. See [Repositioning by drag](/dspf-edit/guides/screen-preview/#repositioning-by-drag).

## Source editor

The **Source Editor** section of the **⚙ Configuration** panel has one setting, off by default:

- **Show a column ruler above the line being edited**: shows the DDS format line above the line the cursor is on, and outlines each column area of that line. `Shift+F4` in the source turns it on and off too. See [Column Ruler](/dspf-edit/guides/column-ruler/).

## Preview colors

The colors used to render the green-screen preview itself can be customized:

- **Configure Preview Colors...** opens the **⚙ Configuration** panel at **Preview > Colors**.
- **Reset Preview Colors to Default** restores the built-in defaults.

This is separate from the DDS `DSPATR`/color keywords you apply to fields and constants — see [Colors and Attributes](/dspf-edit/guides/colors-attributes/).
