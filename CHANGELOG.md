# Changelog
All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

## [1.27.0] - 2027-01-02
### Added
- **Subfile Settings...**: a list with what a subfile control record of the source has: `SFLSIZ` and `SFLPAG`, `OVERLAY`, `RTNCSRLOC`, `SFLCSRRRN`, `SFLDSP`, `SFLDSPCTL`, `SFLCLR`, `SFLINZ` (with or without `SFLRNA`), `SFLDLT`, `SFLEND`, `SFLDROP` and `SFLFOLD` with their indicators, and `SFLRCDNBR`. Each one is checked if the record has it: check it to add it, uncheck it to take it out of the source, or press its pencil to change its values. The program's own hidden fields, such as `NRR` and `NBR`, are in the list too, to rename or remove them. `Enter` writes all the changes at once, and one undo takes them back. In a file with two display sizes, `SFLSIZ` and `SFLPAG` are those of the size selected in the preview, and the other size keeps its own. Right-click the record in the tree, or use **⋮ Actions** in its preview with nothing selected.
- **⚙ Configuration** panel: **New Records > Subfiles** sets what **New Record** writes on a subfile's control record, which was always the same until now. `OVERLAY`, `RTNCSRLOC`, `SFLCSRRRN`, `SFLDSPCTL`, `SFLCLR` and `SFLEND` can each be left out, every conditioned keyword has its own indicator (`SFLEND` no longer has to share the subfile's), `SFLEND` can be `*MORE`, `*PLUS` or `*SCRBAR`, and the hidden fields can be renamed, or left out for the program's own (`NRR` and `NBR`). What wouldn't compile isn't saved, such as the same field defined twice or `SFLEND` without an indicator. `SFLDROP` and `SFLFOLD` can be added, with their key: **New Record** then asks for an `SFLPAG` smaller than `SFLSIZ`, as they don't compile otherwise. `SFLINZ` (with or without `SFLRNA`), `SFLDLT` and `SFLRCDNBR` can be added too. The `SFLSIZ` and `SFLPAG` proposed when asking for them can also be set. The section shows the source that **New Record** will write, which changes with each setting. By default, a new subfile is the same as before.
- Tree: a **Configuration** button in its title bar opens the **⚙ Configuration** panel, which until now needed a record to preview. It's also in the Command Palette, as **DSPF Edit: Configuration**.

### Changed
- **⚙ Configuration** panel: its settings are now in sections that open and close, grouped as **New Records**, **Preview**, **Numbers and Dates** and **Source Editor**. A closed section shows its current value, and the panel remembers which ones were left open. **Configure Preview Colors...** opens it at the colors. The settings themselves and their saved values don't change.

### Fixed
- Renaming a field, with **Rename** or **Edit Field**, left its old name in the keywords that use it, such as `RTNCSRLOC`, `SFLCSRRRN`, `WINDOW` or `CSRLOC`, and the file didn't compile. The name now changes there too, in the record's keywords and in those of its fields and constants. Removing a field that a keyword uses says which one before deleting it.
- Renaming a record left its old name in the keywords of the file that name it, such as the `SFLCTL` of its control record or the `WINDOW` of another record. It now changes there too.
- **⚙ Configuration** panel: after switching to another tab in the same editor group and back, it could show the values it was opened with instead of the ones chosen since.

## [1.26.0] - 2026-12-25
### Added
- File: **Display Sizes...**, in place of **Add Display Size**. It lists 24x80 (`*DS3`) and 27x132 (`*DS4`) like STRSDA's display size screen: check the sizes the file declares, and change their order with the arrows on each row. The first one checked is the **primary** size, the one a display that can show both sizes uses: a 27x132 session shows a file with `DSPSIZ(24 80 *DS3 27 132 *DS4)` in 24x80, so a window moved only for `*DS4` doesn't show there. From the same window:
  - Adding a size, as before, now also as the primary one.
  - Changing the primary size. A keyword with a line for each size keeps both values: its line without a condition gets the old primary's condition (`*DS3 WINDOW(...)` and `*DS4 WINDOW(...)`), as STRSDA writes it.
  - Removing a size, which wasn't possible before. Its lines are deleted, and fields or constants shown only on it go with their keywords. Where the size that stays had its own line, that line replaces the one without a condition. The lines to delete are listed to confirm first.
  
  A field or constant with its own position for the other size, on a line of its own below it, isn't supported yet: with one in the file, removing a size or changing the primary one does nothing and says so.
- Source checks: a field or constant on a window's message line (its last line, unless `WINDOW` has `*NOMSGLIN`) or below the window is shown as an error, with the compiler's message ID, `CPD7830` ("Start line number too large"). And a subfile control record with fields or constants both above and below its subfile, with `CPD7812` ("Subfile control record overlaps subfile record"): they must all be above it or all below it, however many lines are free between. With several display sizes, each size is checked with its own `WINDOW`, `SFLPAG` and positions.
- Preview: a window's message line is hatched, and the window's own fields and constants can't be dragged, added or pasted onto it. In a subfile control record, they can't go onto the subfile's lines, or onto the other side of the subfile from the rest of the record.

### Fixed
- Preview, with several display sizes: moving or resizing a window for one size only, when its `WINDOW` was on the record's own line (`R WIN01   WINDOW(8 20 6 36)`), copied the whole line for the other size, so the record was defined twice (`*DS4    R WIN01   WINDOW(19 91 6 36)`). The other size now gets a line of its own with only the keyword: `*DS4   WINDOW(19 91 6 36)`. The same goes for `SFLPAG` and `SFLSIZ` when they shared their line with another keyword, which was copied too.
- A single quote inside a constant, written twice in the source (`'Avenant d''annulation'`), is shown once in the preview and takes one column, so a `+n` position after it lands in the right place ([#150](https://github.com/christianlarsen/dspf-edit/issues/150)). **Edit Constant** and **New Constant** show and take the text as it appears on screen and write each `'` as `''`; resizing, **Fill Constant** and **Center** count it once too.

## [1.25.0] - 2026-12-16
### Added
- **Hidden Fields...**: a window listing a record's hidden fields (`H`), with their definitions and keywords, and which record keywords use them (e.g. `RTNCSRLOC`). **Add Hidden Field...** asks for the name and kind (alphanumeric, numeric, referenced, or another data type), and picking a field offers **Edit Field...**, **Copy...** and **Remove...**, with a pencil and a trash on each row to edit or remove it straight away; the list comes back after each one until `Escape`. Open it by right-clicking a record in the tree, or from the preview's **⋮ Actions** with nothing selected, which now shows the record's own actions.
- Preview: **Copy** and **Paste** of fields and constants, in **⋮ Actions**. **Copy** keeps the selected elements, one or several. **Paste** is in the **⋮ Actions** of any preview, with or without a selection, so they can go into the same record, another record open in another tab, or another source. After choosing it, click where they go: they keep their layout, with the top-left corner of the group where you click, and while the mouse moves what they take follows it, in red where they don't fit. Nothing is pasted when one would be outside the record or its window, on a subfile header's rows or a menu's reserved rows, or over an element already there (also one hidden by its indicators). A field keeps its name when the record doesn't have it, and is named `FIELD`, `FIELD2`... otherwise. Indicators, colors, attributes and keywords are copied too, and everything pasted is undone at once. What was copied can be pasted again until something else is copied.
- Preview: `Ctrl`/`Cmd`+`C` copies the selected fields and constants, and `Ctrl`/`Cmd`+`V` pastes them, the same as **Copy** and **Paste** in **⋮ Actions**: click where they go, or `Escape` to cancel. They work while the preview has the focus, not in its toolbar's text boxes. The manual has a new **Keyboard shortcuts** table with every key of the preview.
- Preview: `Ctrl`/`Cmd`+`Z` in Focus mode says that undo isn't available there, instead of doing nothing.

### Changed
- A new hidden field (from **New Field**, **Hidden Fields...** or a copy) goes after the hidden fields at the top of the record, or right after the record's keywords (right after its name when it has none), instead of at the end of the record.
- **Sort Elements** puts the hidden fields first in alphabetical order, followed by message and program-to-system fields in the order they had. It no longer lists every element it is going to sort.
- **Edit Field** switching a hidden field's kind writes `S` for numeric and `A` for alphanumeric, the way a new hidden field is written.

### Removed
- **Copy Field** and **Copy Constant** in the tree's right-click menu: fields and constants are copied in the preview, with **Copy** and **Paste**. A hidden field is still copied from the **Hidden Fields...** window, to its record or another one, with a new name. The preview's previous **Copy...**, for one element and in the same record only, is replaced by the new **Copy**.

## [1.24.0] - 2026-12-11
### Added
- Tree: a **Collapse to Records** button in the title bar of the **DSPF STRUCTURE** panel. It closes everything that is open and leaves the list of records in sight, so any of them can be picked straight away.
- Preview: with **◌ Hidden** on, fields and constants hidden by their indicators can be selected with a click, and then moved, resized, edited, copied or deleted like any other element, without turning on the indicators they show on ([#138](https://github.com/christianlarsen/dspf-edit/issues/138)). A click selects a single element: where a hidden element shares its place with a visible one, the visible one is selected, so the hidden one is reached by moving the visible one first. A rectangle (**⬚ Area**) never selects hidden elements. Turning **◌ Hidden** off deselects them.

### Changed
- Preview: clicking an element of another record collapses the tree first, so only the record being worked on stays open in it, instead of every record visited while jumping between them (a header and its detail, for example). Clicking elements of the same record leaves the tree as it is.

### Fixed
- **Copy Field** and **Copy Constant** checked the new position against a 24x80 screen. They now use the target record's real screen area: the display size (for example 27x132), a window's own area, and, for a subfile record, the rows below its subfile control header. **Same position as source** is refused when the position doesn't fit the target record. Hidden fields are no longer listed as elements to place a copied constant next to.

## [1.23.0] - 2026-12-04
### Added
- Preview: fields and constants with a relative position ("+n" Position, or a blank Line) can stay relative when moved ([#121](https://github.com/christianlarsen/dspf-edit/issues/121)). A new **Moving Elements** setting in the **⚙ Configuration** panel, **Change relative positions to fixed ones when moving an element**, is on by default, as moving has always worked. When off, an element with a relative position can only be moved along its row, after the end of the element before it, and its "+n" is written again; moving it to another row, onto the element before it or more than 99 positions after it is refused with a message. Since the elements positioned after it move along with it, it asks first, naming them. With several elements selected, the same goes for each one, with a single message.
- Preview: a **Preview in New Tab** CodeLens above each record's `R` line in the source, next to **Preview (DSPF-edit)**, opens the record in a tab of its own without going to the tree ([#126](https://github.com/christianlarsen/dspf-edit/issues/126)).

### Changed
- Preview: **Preview Screen Layout** and the **Preview (DSPF-edit)** CodeLens always open the record in the main preview (**Preview: RECORD**). When the record had a tab of its own, they showed that tab instead, so with it already in sight nothing seemed to happen. Selecting a record, field or constant in the tree still goes to the record's own tab.

## [1.22.0] - 2026-12-02
### Added
- Preview: **Preview in New Tab**, on a record's right-click menu and as an inline button next to the preview one ([#118](https://github.com/christianlarsen/dspf-edit/issues/118)). It opens the record in a tab of its own, next to the preview there already is, so several records can be previewed and edited at the same time. The tab is titled with the record's name, with a pin icon, and stays on that record; the main preview (**Preview: RECORD**) is still the one that follows the tree. Selecting a record, field or constant in the tree goes to the record's own tab when it has one. A change made in any of them shows in all of them.
- Preview: `Ctrl`/`Cmd`+`Z` undoes the last change of the source from the preview, and `Ctrl`/`Cmd`+`Shift`+`Z` or `Ctrl`+`Y` redoes it.

### Changed
- Preview: clicking an element leaves the focus in the preview while the source is in sight. The source's cursor and the tree still go to the element, but the source no longer gets the focus, which made VS Code enlarge its editor group when it was at its minimum size.
- Preview: when working with another source, a preview says which source it belongs to, instead of showing a record of the new one that has the same name. It comes back with its source, or when another record is selected.
- Preview: with previews in several editor groups, **Focus** keeps them all in sight, to edit in any of them, and hides every other group. The source and whatever else was in those groups wait as tabs behind one of the previews, and **Show code** puts them back where they were, with the sizes they had.
- Preview: **Focus** is shared by all the previews, and doesn't turn on when there is nothing beside the preview to hide.
- The **Configuration** and **Menu Commands** panels, when already open, are shown where they are instead of being moved beside the active editor.

### Fixed
- Preview: a referenced field with a length of its own in the source showed as a single marker character until it was resolved ([#119](https://github.com/christianlarsen/dspf-edit/issues/119)). A length of its own replaces the referenced field's, and then, as the DDS reference says, the database field's editing and validity checking keywords aren't taken either. So a referenced field with its length, data type and decimal positions in the source (`R` with `9Y 0`, for example) now shows as any other field, and isn't counted as pending: resolving it would change nothing on the screen. With only a length of its own, it shows at that length, still as pending, since its data type comes from the database field. Without one, or with a change (`+2`, `-1`), it's still a single marker character. Selecting a referenced field in the preview says which of these it is: `referenced, defined here`, `referenced, not resolved` or `referenced, resolved`.
- Preview: a field or constant positioned `+n` after an edited numeric field (`EDTCDE`/`EDTWRD`) was placed counting the field's length, not the width it takes on the screen with its decimal point, separators and sign, so it showed too far to the left, and every edited field before it added to the difference ([#120](https://github.com/christianlarsen/dspf-edit/issues/120)). It now counts the same width the preview draws, also with the editing keyword on a line of its own below the field, as the system does. The same goes for an input-capable numeric field that shows a sign or decimal point position of its own.
- Preview: after adding or removing lines in the source, the selection could end up on another element. It now stays on the same one, or goes away with it.
- Preview: after the previewed record was deleted, its elements could still be clicked although they weren't drawn.
- Preview: **Show code** stayed on the button after VS Code had already brought the source back (by switching to another editor group, or opening or closing one), and the button went back to **Focus** after changing a color.

## [1.21.0] - 2026-11-27
### Added
- Subfiles: **Subfile Messages**, on the right-click menu of a `SFLCTL` record. A window to add, change and remove the record's `SFLMSG` keywords, the messages the program shows on the message line, each with its text, response indicator and the indicators that show it. It works like **Error Messages** on a field.
- Fields: **Edit Field** opens a menu with the field's name, kind, size and usage, each with its current value, instead of asking for all of them one after the other. Picking one changes only that, and the menu comes back with the new values until it's closed. In the preview, the **Actions** menu of a field offers it as **Edit Field...**, in place of **Rename...**.
- Fields: **Edit Field** changes the usage of an output, input or input/output field between those three. Keywords the new usage doesn't allow (validity checks and other input-only keywords when it becomes output; editing and other output-only keywords when it becomes input) are listed and removed after confirming, with their indicator lines. Only the input-only values of a `DSPATR` are removed: `DSPATR(PR HI)` becomes `DSPATR(HI)`.
- Preview: **indicator sets**. With **Indicators** on, the **⋮** next to it opens a menu with the record's saved sets first (picking one turns its indicators on, and the rest off; its trash button deletes it), then **All Indicators On**, **All Indicators Off** and **Save Indicator Set...**, which saves the indicators on now with a name. They're kept for each record of each source, for the user only, without writing anything into the source: a local file by its path, and a source on the IBM i by the system it's on plus its member or IFS path. An indicator the record no longer uses is left out when applying a set.

### Changed
- Fields: keywords **Edit Field** removes when changing a field's kind now go with their indicator lines, when they have a line of their own.
- Preview: each record keeps the indicators turned on in it, instead of turning them all off when switching to another record. Coming back to a record shows it as it was left, until VS Code is closed.

### Fixed
- Fields: changing the size of a numeric field with a blank type column (e.g. `5 0`) didn't change its decimal positions.

## [1.20.1] - 2026-11-21
### Added
- Menus: **Compile Menu**, with the **▶ Compile** button in the preview of a menu, or on the right-click menu of the menu's record and **Menu** node. `CRTMNU TYPE(*DSPF)` doesn't compile the source members, so it creates what it needs, through the Code for i connection: the display file (`CRTDSPF`), a message file with one message per option's command (`CRTMSGF` and `ADDMSGD USR00nn`), and the menu (`CRTMNU`). It saves both members first and asks for the library to create them in (remembered for each menu). Before compiling, it shows the **Command line** (Long, Short or None) and **Function keys** the menu will be created with, as chosen in the preview's toolbar, and lets them be changed; a change is kept for the menu and the preview follows. Its progress shows in a notification, and every command it runs, with the system's messages, in the **DSPF-edit: Compile Menu** output; the first step that fails stops it. Run again after changing the menu, it replaces the three objects. A command longer than 132 characters, the most a message holds, is reported and the menu isn't compiled.

### Fixed
- Menus: **Create Menu** wrote the menu's first line as `A* FREE FORM MENU: MENU`, so STRSDA said the menu source was incorrect when opening it (`SDA3630`) and wrote it again. It's now `A* Free Form Menu: MENU`, as STRSDA writes it.

## [1.20.0] - 2026-11-20
### Added
- Menus ([#113](https://github.com/christianlarsen/dspf-edit/issues/113)): the menus created with `CRTMNU TYPE(*DSPF)`, which STRSDA designs with **Design menus**, are made of a menu image (a member of type `MNUDDS`, a display file with one record named like the menu) and its commands (a member named like the menu plus `QQ`, type `MNUCMD`). DSPF-edit now works with both as one menu. Everything about menus is in the manual's new **Menus** guide.
- Menus: a `MNUDDS` member (`.mnudds`) opens as a menu, with the tree and the preview, and a `MNUCMD` member (`.mnucmd`) is recognized as **Menu commands**. Opening the commands member opens the menu image too, in front of it; only the first time, so its tab can still be clicked to look at its source. The tree says **Menu MENU** next to its title and **Menu (...)** on its first node, and the preview's tab says **(menu)**.
- Menus: only what STRSDA allows on a menu image is offered: constants, with their colors and display attributes. The tree hides new fields, indicators, command keys, record commands (new, copy, rename, delete), windows, overlays, display sizes and the reference file; the preview hides **+ Field**, the **Format** selector (a menu is always 24 x 80) and **Indicators...**.
- Menus: the "Selection or command" prompt above the command line, which STRSDA marks with an `A* CMDPROMPT` comment in the system's language, can't be deleted, and moving it keeps the leading zero STRSDA writes in its line (`021`).
- Menus: the preview draws the command line `CRTMNU` adds at the bottom of the display, as chosen in the toolbar: **Command line** **Long** (`===>` and 153 characters on two lines, `CMDLIN(*LONG)`, the default), **Short** (73 characters, `*SHORT`) or **None** (a 4-character option field, `*NONE`), and **Function keys** (`DSPKEY(*YES)`), which puts the key legend on rows 22-23 and the command line above it. Its rows are the ones a created menu uses, whatever row the prompt is on. It isn't in the source, so it's remembered for each menu.
- Menus: the menu's text goes above what the created menu shows at the bottom: rows 1-20 (1-19 when the command line goes up to row 20), row 21 only for the prompt, and never row 1, column 1. The preview hatches the rest, moving or placing a constant there is refused (dragging, **+ Constant**, **Copy**, **New Constant**, **Copy Constant**, **Change Position**), and a constant already there is shown as a warning in the **Problems** panel.
- Menus: hovering an option's number in the preview (`1.`, `90. Sign off`) shows the command it runs, read from the commands member, or that it has none. Editing the commands member updates it at once.
- Menus: **Menu Commands**, with the **☰ Commands** button in the preview of a menu, or on the right-click menu of the menu's record and **Menu** node. A panel with each option and its command, as STRSDA's **F10=Work with commands**: the options with a command or shown on the menu, or all of 01-99. Each change is written into the commands member and saved, touching only that option's lines, as STRSDA writes it: the option in 4 digits and the command, and a `+` in column 5 when it goes on in the next line. Commands are kept as typed, up to 155 characters. It warns about options shown on the menu without a command, and commands whose option isn't on the menu. Not available while the preview is in **Focus** mode, as with **⚙ Configuration**.
- Menus: when the commands member doesn't exist, **Menu Commands** offers to create it: on the IBM i with `ADDPFM` (type `MNUCMD`, in the same source file) through the Code for i connection, or as a local file.
- Menus: **Create Menu**, offered when an empty `MNUDDS` member is opened, with the **+** button on **Records** in the tree, and in the command palette. Its name can be up to 8 characters, as in STRSDA (the commands member adds `QQ`). It asks for the title, the text above the options and the prompt, with STRSDA's English ones filled in, and writes the menu STRSDA creates: the menu's name and title on row 1, the options `1.` to `10.`, the prompt with its `A* CMDPROMPT` comment on row 21, and STRSDA's file and record keywords.
- Preview: in a menu, the **? Manual** button offers the **Menus** guide first.

### Fixed
- **Sort Elements** dropped the comment lines between the elements of the record it sorted. They're now kept, each with the element below it.

## [1.19.0] - 2026-11-17
### Added
- Subfiles: the preview now shows a horizontal subfile (`SFLLIN` on the `SFLCTL` record) in several columns of records, as the system does. As many records fit side by side as the display or window width allows, `SFLLIN` positions apart, and they fill each column top to bottom before the next one. `SFLPAG` is rounded up to fill the last line, as the DDS reference describes. Before, `SFLLIN` was ignored and the records were shown in a single column. With several display sizes, each size uses its own `SFLLIN`.
- Subfiles: **Subfile Columns**, on a `SFLCTL` record's right-click menu. Adds `SFLLIN` with the spaces between columns, written with four digits (`SFLLIN(0005)`) as STRSDA does, changes them, or removes it. Not offered on a message subfile or when a field of the subfile record has `SFLCSRPRG`, which DDS doesn't allow.
- Source checks: `SFLDROP` or `SFLFOLD` on a subfile where `SFLPAG` equals `SFLSIZ` is shown as an error with the compiler's message ID, `CPF7885`. The system doesn't page such a subfile itself, so there's nothing to truncate or fold. Two **Quick Fixes**: make `SFLSIZ` one more than `SFLPAG`, or remove the keyword. With several display sizes, it's only flagged when they're equal on every size, since CRTDSPF compiles it cleanly when they're equal on only one (the keyword is just ignored there).

- Selection fields: **Add Field** offers **Single choice — radio buttons** (`SNGCHCFLD`) and **Multiple choice — check boxes** (`MLTCHCFLD`). It asks for the choices one after another, until one is left empty, and writes the field as `2Y 0B` with the keyword on its line and one `CHOICE(n 'text')` per line, as the DDS reference requires. A multiple-choice field also gets a `CHCCTL(n &CTL01)` after each choice, and its control fields (`CTL01`, `CTL02`... as `1Y 0H`) are created with the record's other hidden fields.
- Selection fields: **Choices**, on a selection field's right-click menu and in the preview's **Actions** menu. A list of the field's choices, each with buttons to change its text, put a blank line before it (`*SPACEB`), condition it with indicators, rename its control field (multiple choice) or remove it. Below the list: **Add choice**, **Layout** (one column, several per row with `*NUMCOL`, or several per column with `*NUMROW`, and the spaces between columns, `*GUTTER`), **Type** (single ↔ multiple choice, creating or removing the `CHCCTL`s and their fields) and whether the radio buttons or check boxes show (`*NOSLTIND`). It checks the DDS rules as you type: at most one mnemonic per choice (`>` before a letter; `>>` for a `>` in the text), not a blank and not repeated, choice numbers up to 99, and choices that fit on the display or window.
- Configuration: a **Display Type** section says what kind of display the preview draws for. **Graphical** (the default) is how most emulators show a screen: a selection field shows radio buttons (`SNGCHCFLD`) or check boxes (`MLTCHCFLD`), without its input field or choice numbers, and each choice's mnemonic is underlined. **Text only** shows it as the screen designer does: an input field and numbered choices (`1. DEV`).

- Preview: a **? Manual** button, next to **⚙ Configuration**, opens the manual in the browser: the guide about what's being previewed first (**Windows** for a window, **Subfiles** for a subfile), then **Screen Preview**, the **Quick Start** and the whole manual.

### Changed
- Subfiles: when `SFLPAG` equals `SFLSIZ` for the display size being previewed, the preview no longer offers the `SFLDROP`/`SFLFOLD` fold and truncate key, since the system ignores it.

### Fixed
- Selection fields: the preview showed a choice's mnemonic mark (`>`), and `>>` as two characters. It now shows the text without the mark, and `>>` as a single `>`, as the DDS reference describes. `*SPACEB`, or a choice number that doesn't follow the previous one, now leaves a blank line before the choice in a single column, and a text with a doubled quote (`'Don''t'`) is no longer cut short.

## [1.18.0] - 2026-11-14
### Added
- Fields: **Keying Options**, on an input field's right-click menu and in the preview's **Actions** menu. A window with the keyboard-control codes of `CHECK`: **ME** mandatory entry, **ER** automatic record advance, **MF** mandatory fill, **FE** field exit key required, **RB** right adjust blank fill and **RZ** right adjust zero fill. Check the ones the field should have; each is written on a line of its own (`CHECK(ME)`, `CHECK(FE)`), as STRSDA does. ✏️ sets indicators on **ME** and **ER**, the only ones DDS allows them on. Combinations DDS doesn't allow (`RB` with `RZ`, `MF` with `RB`/`RZ`, any of them with `WRDWRAP` or `CNTFLD`) are refused. Other `CHECK` codes the field has are kept.
- Fields: **Split Into Lines**, on an input field's right-click menu and in the preview's **Actions** menu. Shows a long character field as a box of several lines with `CNTFLD(width)`. It checks the width against the field's length and the room left on the display or window, warns when other fields would be inside the box, and can change the width or put the field back on one line. Not offered where DDS doesn't allow `CNTFLD`.
- Source checks: indicators typed in the wrong columns are now underlined as warnings, also listed in the **Problems** panel. `50` in columns 8-9 instead of 9-10 isn't indicator 50: the preview showed it as indicator 0. Each line's columns 7-16 are checked: `A`/`O`/blank in column 7, and each indicator as `N` or blank plus two digits (`01`-`99`) in columns 8-10, 11-13 and 14-16. A display size name such as `*DS4` must start in column 9 and be declared in `DSPSIZ`. An `O` (OR) in column 7 on the first line of a condition, with nothing above to OR it with, is flagged too. Where a CRTDSPF listing confirmed it, the warning carries the compiler's message ID and is shown as an error when the file isn't created: `CPD7410` for a character other than `N` in columns 8, 11 or 14 (such as `*DS4` starting in column 8), `CPD7606` for an indicator that isn't `01`-`99`, `CPD7821` (a warning; the compiler takes it as blank) for the `O`. When the indicators are right but only misplaced, a **Quick Fix** moves them to their columns.

### Changed
- **Edit field** offers to remove `CNTFLD` when a field becomes numeric, as it does with `CHECK(LC)` and `LOWER`.

### Fixed
- **Validity Checks** could be added to output-only fields (usage `O` or blank), which DDS doesn't allow: the check looked at the data type instead of the usage. It now says they only apply to input fields (usage `I` or `B`).

## [1.17.1] - 2026-11-09
### Added
- Windows: **Change Window Position**, on a window record's right-click menu and as **Change Position...** in the window's "⋮" **Actions** menu in the preview. It moves the window without changing its size: **Centered**, **Centered at the bottom**, **At a line and position** you type, **Relative to the cursor (*DFT)**, or **At the line and/or position in fields**. Until now, the only way to change how a window was placed was **Change Window Size**, which asked for the size again. It changes every display size the file declares, each checked against its own screen. As with **Change Window Size**, missing fields are created and unused ones are offered for deletion.
- Windows: with **At the line and/or position in fields**, only the line or only the position can be a field, `WINDOW(&LIN 20 rows columns)` or `WINDOW(5 &POS rows columns)`, as the DDS reference allows. It first asks which ones the program sets, then the field's name or the number for each. Only the fields used are created. Offered by **New Record**, **Change Window Size** and **Change Window Position**. The window's rows and columns are always numbers: the DDS reference doesn't allow fields for them.

### Changed
- Windows: **Change Window Size** now offers the window's current rows and columns, instead of empty boxes.

## [1.17.0] - 2026-11-07
### Added
- Windows: a window can be placed at run time. **New Record** and **Change Window Size** offer two more positions:
  - **Relative to the cursor (*DFT)**, `WINDOW(*DFT rows columns)`: the system places the window near the cursor, so it doesn't hide the part of the screen being worked on.
  - **At the line and position in fields (&LIN &POS)**, `WINDOW(&LIN &POS rows columns)`: the program sets them in two `P` fields of the record. It asks for their names (`WDWLIN` and `WDWPOS` by default) and creates the missing ones as `3S 0P`. An existing field must be signed numeric, usage `P`, up to 3 digits, as the DDS reference requires.
  - For a window already placed at run time, **Change Window Size** offers **Keep it where it is** first, which only changes its size. When a window stops using its line and position fields (from **Change Window Size**, or moving it in the preview), it asks whether to delete them.
  - The preview's info bar shows how such a window is placed instead of a position.
- Configuration: a **New Window Records** section says how **New Record** creates a window, or a subfile in a window: **Ask for size and position** (as before, the default), or without asking, as `WINDOW(2 2 10 40)` (**Create at a fixed position**) or `WINDOW(*DFT 10 40)` (**Create relative to the cursor**). Without asking, the window is then sized and moved with the mouse in the preview, and its title set with **Change Window Title**; a subfile in a window still asks for what belongs to the subfile.
- Windows: the title and the footer can be taken from a field the program fills, `WDWTITLE((*TEXT &FIELD))`, and a window can have both at once. See **Changed** below.

### Changed
- Windows: **Change Window Title** now opens a list with the window's **Title (top)** and **Footer (bottom)**, each with ✏️ to set or change it and 🗑️ to remove it. Before, it only changed one title, so a window couldn't get both.
  - Each one is a **Text** written in the source, or a **Field**: a `P` field of the record the program fills. A missing field is created as a character `P` field as long as the window is wide; an existing one must be character with usage `P`. When a title stops using a field, it asks whether to delete it.
  - The title's own `*COLOR` and `*DSPATR` are kept when it changes. Before, they were lost.
  - A single quote can now be part of a title's text; it's written twice (`''`), as DDS requires.
  - In the preview, a title taken from a field shows as a dotted box in the border where it goes, as long as the field (at most the window's width). On a border of characters it covers them, as a real title would; on a reverse-image border it's transparent, so the band of color shows through. Hovering it shows the field and its definition; clicking it opens **Change Window Title**.

### Fixed
- Windows: records with `WINDOW(*DFT rows columns)`, or with the line and position in `P` fields (`WINDOW(&LIN &POS rows columns)`), weren't recognized as windows: the preview showed them as full screens, and **Change Window Size** and **Change Window Title** said the record had no `WINDOW` keyword. They're now drawn with the border corner on row 2, column 2, as STRSDA does, since their real position is only known at run time. Resizing them keeps `*DFT` or the fields; moving or aligning them in the preview asks first, since it gives them a fixed position.
- **Add Commands Record** can now move a `WINDOW(*DFT ...)` window onto the new record. One placed by `P` fields is refused with a message, since its fields would have to move too.
- Indicators: the box asking for the next indicator said "Press ESC to finish", but pressing `Escape` discarded the indicators already entered, so nothing changed ([#108](https://github.com/christianlarsen/dspf-edit/issues/108)). `Escape` now finishes and keeps them, like leaving the box empty and pressing `Enter`. On the first box it still cancels. The box now shows the indicators added so far.
- Indicators: **Clear all and start over**, cancelled, removed that condition. It now leaves it as it was.
- Indicators: a lowercase `n` (`n50`) was rejected as an invalid indicator. It's now read as `N50`. `5` and `05` are now seen as the same indicator when checking for repeated ones.
- Attributes, Colors, Command Keys, Error Messages, Overlay and Subfile End: setting the indicators of one that shared its line with something else (the field's own line, another keyword, or other values in the same keyword) moved it to a line of its own before asking for them, so cancelling still changed the source. It's now moved only when the new condition is applied.
- Configuration: after changing a preview color and resetting it with ↺ (or **Reset All to Default**), its swatch kept showing the changed color, although the preview went back to the default one.

## [1.16.0] - 2026-11-02
### Changed
- Fields: **Error Messages** now opens one window listing the field's error messages, like the **Attributes** and **Colors** windows. Each row shows the message, the indicators that show it and its response indicator.
  - Selecting a row, or its ✏️ button, changes the message where it is, keeping its indicators. The indicators button changes its indicators with the same menu as **Indicators**: up to nine indicators per condition, and OR'd conditions. Before, a message could only have one indicator.
  - The 🗑️ button removes a message, together with the indicator lines above it, and the 🗑️ button in the title bar removes them all.
  - **Add error message...** adds one with its own text (`ERRMSG`), and **Add error message from a message file...** adds one from a message file (`ERRMSGID`): message ID, message file (with its library or without it), response indicator and the field the message data comes from. Both ask for the indicators that show the message.
  - Messages from a message file (`ERRMSGID`) are now listed too, and can be changed and removed like the others.
  - The window opens again after each change. `Escape` closes it.
- Records and file: **Command Keys** now opens one window listing the keys the record (or the file) has. Each row shows the key (`F5 — CF05 'Refresh'`), its indicators and its response indicator.
  - Selecting a row, or its ✏️ button, changes the key's type (CA or CF), response indicator and text, keeping its indicators. The indicators button changes its indicators with the same menu as **Indicators**. Before, a key could only be added with up to three indicators, and they couldn't be changed afterwards.
  - The 🗑️ button removes a key, and the 🗑️ button in the title bar removes them all. Before, the only choices were adding more keys, replacing them all or removing them all.
  - **Add command key...** asks for the key among those the record doesn't have yet, then CA or CF, the response indicator (the key's own number by default; blank for none) and the text (only with a response indicator, as DDS requires).
- Command keys: CRTDSPF fails when a key is CA in one place of the display file and CF in another, or is at both file and record level ("Keyword not allowed at both file and record level"). STRSDA doesn't check either. Now:
  - CA or CF is offered with the type the key already has elsewhere in the file first. Choosing the other type shows an error saying where the key is, and asks again.
  - A key already at file level can't be added to a record, and a key already in a record can't be added at file level. The picker shows why, and choosing it shows an error.
  - A key of the record that already clashes with another place is flagged in the window with `Won't compile:` and where the other one is.

### Fixed
- Command keys written as `CA03` or `CA02(92)` (without text, or without response indicator), both valid in DDS, weren't recognized, and a key's indicators weren't read.
- Error messages and command key texts with a single quote (written twice in DDS, `''`) weren't recognized. They can now be entered too.
- Changing the indicators of a keyword continued on more than one line (such as a long `ERRMSG`) wrote it on a single line longer than 80 positions.
- Rewriting a keyword continued on more than one line copied the indicators of its first line onto its continuation lines.

## [1.15.0] - 2026-10-28
### Added
- Screen Preview: **Copy Format...** and **Paste Format** in the **⋮ Actions** menu copy the format of a field or constant onto others. Select one element and choose **Copy Format...**, then select one or several elements and choose **Paste Format of NAME**. What was copied stays available until something else is copied, so it can be pasted again, also in other records or files.
  - **Copy Format...** opens a window with a checkbox for each part, showing what the element has: **Colors**, **Display attributes**, the **Indicators** of the element itself, **Number editing** (edit code, edit word, edit mask; only for fields), and **Keep the indicators of colors and attributes**. Number editing is checked only when the field has some.
  - Pasting replaces what each target has of every part copied, so it ends up looking like the source: a part the source doesn't have is removed from the targets.
  - Colors and attributes keep their whole condition, more than three indicators and OR'd conditions included. Without their indicators, only the first color is pasted (two unconditioned colors would both apply), and the attributes are merged into one `DSPATR`, each once.
  - Attributes a target can't take are left out: `MDT`, `OID`, `PR` and `SP` on constants and output fields, and `DSPATR(&field)` when the target's record has no such P field.
  - Number editing goes only on numeric fields with `Y`, `S` or blank (with decimals) in position 35, as the DDS reference requires; an `S` field becomes `Y`, as STRSDA does. It's left out on fields with `DFT`/`DFTVAL`, when edit code `W` or `Y` doesn't allow the field's length, or when the edit word's digit positions don't match it, and on referenced fields not resolved yet. The edit mask goes only on input-capable fields (`I`/`B`) with the same length and decimals as the source, and not with `CHECK(AB MF RB RZ RLTB)`. A target that can't take the editing keeps its own.
  - The message shown after pasting says what was left out, and why.

## [1.14.0] - 2026-10-25
### Added
- Records: **Overlay** adds `OVERLAY` to a record, so it is shown without erasing the screen first: always, or under indicators. On a record that already has it, it changes its indicators or removes it, also when it's written on the record's own `R` line. Offered on every record except subfile records (`SFL`).
- Records: **Return Cursor Location** manages `RTNCSRLOC`, which returns where the cursor is to the program. It lists the keyword's two formats, each with a ✏️ button to set or change it and a 🗑️ button to remove it: the record and field the cursor is on (`RTNCSRLOC(&record &field [&position])`), and its row and column (`RTNCSRLOC(*WINDOW|*MOUSE &row &column [&row2 [&column2]])`). A record can have both. Offered on every record except subfile records (`SFL`).
  - It asks for the name of each parameter's hidden field, and keeps those fields in step with the keyword. Missing ones are created with the definition the DDS reference requires: `10A H` for the record and field, `4S 0 H` for the position, `3S 0 H` for rows and columns. Renaming a parameter renames its field too, so changing `&WSNOMCAM` to `&CSRFLD` changes both the keyword and the field's definition. Fields the keyword no longer uses can be deleted; it asks first, since the program may still use them.
  - A name already used by another parameter, or by a field of the record defined differently (for example `5A B` where `10A H` is needed), is rejected.
  - A keyword that doesn't fit in positions 45-80 is continued on the next line.
  - On a subfile control record (`SFLCTL`), the same menu also manages `SFLCSRRRN(&field)`, which returns the relative record number of the subfile record the cursor is on, in a `5S 0 H` field, kept in step the same way.
  - New hidden fields are added after the hidden fields that follow the record's keywords, so they stay together, as they usually are in the source.
- Subfiles: **Subfile Record Number** manages `SFLRCDNBR` on a field of a subfile control record (`SFLCTL`), which says which record's page is shown: with no options, `CURSOR` (the cursor goes on that record), `*TOP` (that record is shown first on the page) or both. It asks for the field: a name no field has yet creates it as a hidden `4S 0` field, with the keyword on its own line (`NBR01W 4S 0H SFLRCDNBR(CURSOR)`), and an existing field must be signed numeric, up to 4 digits, with no decimals, and used as output, both or hidden. On a record that already has it, it changes the options, moves it to another field (or renames its field, when given a name no field has), or removes it; a hidden field left without it can then be deleted.
- Subfiles: **Subfile End** manages `SFLEND` on a subfile control record (`SFLCTL`): what shows that there are more records (`*PLUS`, `*MORE`, or `*SCRBAR` with what displays without graphics show instead) and its indicators. It can also be removed. `SFLEND` needs an indicator (STRSDA says `Condition indicator is not specified with keyword SFLEND` without one), so it isn't added without one, and changing its indicators never leaves it with none: its only condition has no 🗑️ button, there's no **Remove all**, and emptying that condition is refused. To take its indicators off, remove the keyword.

### Changed
- Attributes and Colors: on a single field or constant, **Attributes** and **Colors** now open one window listing every attribute or color with a checkbox, like the one used for several selected elements. The ones the element already has are checked and show the indicators that condition them. Check or uncheck them and press `Enter` to add or remove them, all at once.
  - Each row has a ✏️ button to set its indicators. On an attribute or color the element doesn't have yet, it asks for the indicators first and adds it with them, with the same menu as **Indicators**: up to nine indicators per condition. Before, adding one asked for up to three indicators, one by one.
  - Each row the element has also has a 🗑️ button to remove it, and the 🗑️ button in the title bar removes them all.
  - After ✏️ or 🗑️, the window opens again, up to date, keeping the checkboxes not applied yet. `Escape` closes it.
- Keywords continued on the next line (with `-`) are now cut after a blank where possible, instead of in the middle of a name.

### Fixed
- Replacing a keyword with a longer one that needs more continuation lines than it had wrote the extra lines over the lines that followed it. They are now inserted below it.

## [1.13.1] - 2026-10-18
### Changed
- Screen Preview: what is selected (for example `3 fields/constants selected`, or a field's name, length and position) now shows to the right of the **Indicators** toggle, on the same row, instead of on the button row. The buttons no longer move to a row of their own when something is selected, so selecting or deselecting no longer moves the screen up or down. A long text is cut short with `…`; hovering it shows it whole.

### Fixed
- Screen Preview: right-clicking an element of a multi-selection opened **⋮ Actions** for the whole group, but the selection was reduced to that one element as soon as the mouse button was released. The whole group now stays selected.
- Screen Preview: with **⬚ Area** on, right-clicking an element of the selection replaced it with only that element, so **⋮ Actions** didn't offer **Align...**. Right-clicking no longer changes the selection, and **Align...** is offered for everything the rectangle selected.
- Screen Preview: on macOS, `Ctrl`+click, used to add an element to the selection, could also open the **⋮ Actions** menu, since macOS treats it as a right-click. It now only changes the selection.

## [1.13.0] - 2026-10-18
### Added
- Screen Preview: select fields and constants by dragging a rectangle over them. Turn on **⬚ Area** in the toolbar, then drag anywhere on the screen: every field and constant the rectangle touches is selected, without having to cover it whole. Hold `Ctrl`/`Cmd` while dragging to add them to the current selection, and press `Escape` while dragging to cancel and get back the previous one.
  - Only the record being previewed is selected: dimmed overlays and elements that aren't visible are left out.
  - While **⬚ Area** is on, clicking an element doesn't select or move it, and the resize handles don't show, so nothing is moved by accident. Right-clicking an element that is part of the selection still opens **⋮ Actions** for the whole selection.
  - Turning it on clears the current selection. Turning it off keeps what the rectangle selected, ready to be moved, aligned or deleted.
  - Inside a window the rectangle works too; the window is moved by dragging its border.
- Screen Preview: see where the elements that aren't visible are. Turn on **◌ Hidden** in the toolbar to show, as a dotted outline with faded text, every field and constant that isn't on the screen right now: the ones conditioned on indicators that are off, and the ones with an active `DSPATR(ND)`. Hovering one says why it's hidden, for example `shown on 61 N62`, or `DSPATR(ND)`.
  - Which ones are hidden follows the **Indicators** being simulated: turning on indicator 61 shows the elements conditioned on 61 normally, and hides the ones conditioned on `N61`.
  - Where a hidden element shares its place with a visible one, as an alternate on `61` / `N61` usually does, only its outline is drawn, so the visible one stays readable.
  - Elements hidden by their indicators can't be selected. One with `DSPATR(ND)` can still be clicked, as before.

### Fixed
- Screen Preview: clicking a field or constant brought back the Side Bar with the DSPF Structure view, even after hiding it with `Ctrl`/`Cmd`+`B` to work with the preview alone. The view is now left as it is. The clicked element is selected in it the next time it is shown.
- Screen Preview: clicking the second or a later line of a field that spans several lines (`CNTFLD()`, or a field too long for its line) could move the field as soon as the mouse moved by one pixel, as if it had been dragged. It now stays where it is unless it's really dragged.

## [1.12.0] - 2026-10-17
### Added
- Screen Preview: align several selected fields and constants. With more than one selected, the **⋮ Actions** menu has **Align...**, which then asks how to align them: **Left**, **Center** or **Right**. They line the elements up within the columns they already cover between them: left moves each one to the leftmost start column, right moves each one so it ends on the rightmost end column, and center centers each one between those two columns. Each element keeps its own row, and the whole change is a single undo step. Elements that share a row can't be aligned, since one would end up on top of the other; and a referenced field whose real length isn't known yet can only be aligned to the left.
- Screen Preview: align a window on the screen, horizontally and vertically. The window's **⋮** menu has **Align...**, which asks for the direction, horizontally or vertically, and then where: left, center or right, or top, center or bottom. The one the window already has is marked "current". Only the window's position on that axis changes; its size and its position on the other axis stay as they are. A window is never placed on row 1 and column 1 at the same time, the same as when dragging it.

### Fixed
- Screen Preview: **center horizontally** on a window left it 2 columns to the right of center. It didn't count the border, which adds 2 columns on each side of the window's content: a 40-column window on an 80-column screen ended up with 20 columns free on its left and 16 on its right. It now leaves 18 on each side.

## [1.11.0] - 2026-10-11
### Added
- Screen Preview: the user-defined edit codes, `EDTCDE(5)` to `EDTCDE(9)`, are now previewed. Their editing is not part of DDS: it lives on each IBM i, in the edit descriptions `QEDIT5` to `QEDIT9`. **Fetch from IBM i**, in the **Decimal Format** section of the Configuration panel, now reads them along with `QDECFMT`, and the message it shows says which codes were read. A field using one of them then shows as STRSDA shows it, for example `9,999.99CR` for a 6,2 field with the IBM-supplied `EDTCDE(5)`. These codes do not follow the decimal format setting, since each edit description has its own decimal point and separators. **Reset to Default** forgets them. Until they are fetched, a field with one of these codes previews with no editing, as before. Tested on IBM i 7.5.

### Changed
- Attributes and Colors: on a field or constant that already has some, **Attributes** and **Colors** now open a list of them, each with the indicators that condition it, instead of asking whether to add more, replace all or remove all. Each row has a button to change its indicators (✏️) and one to remove it (🗑️); **Add attributes...** / **Add colors...** adds more, and **Remove all** clears them.
  - Changing the indicators of an attribute or color opens the same menu a field or constant has in **Indicators**: up to nine indicators per condition, and several conditions joined with OR. Before, an attribute or color could only get up to three indicators, and no OR.
  - Indicators condition a whole source line. So an attribute or color that shares its line with something else (the field's own line, another keyword, or a keyword with several attributes such as `DSPATR(UL HI)`) is first moved to a line of its own, keeping the condition it had.
  - Removing one attribute of a keyword that holds several leaves the others in place.

### Fixed
- Indicators on an attribute of a field (from the attribute's node in the Schema Tree) always treated it as written on the field's own line, even when it was on a line of its own: it asked to move it, and left a line with only the old indicators behind. It now opens the indicators menu directly, with AND and OR conditions, as it already did for a constant's attributes.
- Removing an attribute or color whose condition spans several lines (more than three indicators, or OR conditions) left those extra indicator lines in the source, where they would condition whatever came next. They are now removed with it.
### Fixed
- Screen Preview: an input-capable field (usage `I` or `B`) with `EDTCDE()` previewed with no editing at all: no thousands separators, no sign, no date separators and no currency symbol. STRSDA shows it edited, the same as an output field, and so does the preview now. A 13,2 `B` field with `EDTCDE(M)` shows `99999999999,99-` instead of `99999999999,99`, and a 6,2 `B` field shows `9.999,99-` with `EDTCDE(J)`, `9.999,99CR` with `EDTCDE(A)`, `-9.999,99` with `EDTCDE(N)`, `$9.999,99-` with `EDTCDE(J $)` and `99-99-99` with `EDTCDE(Y)`. This undoes a change made in an earlier version, which had it the other way round.
- Screen Preview: an input-capable field with decimals and `EDTCDE(Z)` showed a decimal point. `EDTCDE(Z)` never shows one: a 6,2 `B` field now previews as `999999`, as in STRSDA.

## [1.10.0] - 2026-10-02
### Added
- Screen Preview: overlay several records at once ([#89](https://github.com/christianlarsen/dspf-edit/discussions/89)). The **Overlay** dropdown is now a list of checkboxes, with a filter box when the file has more than 8 records, so you can show, for example, a header, a footer and a "no records" format behind the record being previewed. Overlays are drawn dimmed behind it, in source order, each over the ones before it.
- Screen Preview: checked overlays stay checked when switching to another record of the same file, and are cleared when previewing another file.
- Screen Preview: a subfile's other half (the detail record while previewing its `SFLCTL`, and the other way round) now appears checked in the Overlay list instead of being shown with no way to turn it off. Checking a subfile record as an overlay also brings its other half. Both halves always go together; to see one without the other, turn off the new setting below.
- Screen Preview: the record named in `WINDOW(record-name)` is always shown, checked and locked in the Overlay list, since the window is built from it (its title, footer text...). That applies to the record being previewed and to its overlays.
- Configuration panel: new **Preview Overlay** section with two settings, both on by default:
  - **Show a subfile's detail and control records together**: turn it off to preview a subfile record without its other half, and check it yourself when you want it.
  - **Keep checked overlays when switching to another record**: turn it off to start each record with only its subfile pair and window owner.

- Column ruler ([#94](https://github.com/christianlarsen/dspf-edit/issues/94)): while editing DDS source, shows the format line `.....AAN01N02N03T.Name++++++RLen++TDpBLinPosFunctions+++…` above the line the cursor is on, and outlines each column area of that line, highlighting the one the cursor is in. Hovering an area shows its name and positions. It helps spot values typed into the wrong columns, like a usage `O` that ended up in the decimal positions. Works like the fixed-format RPG ruler of vscode-rpgle. Off by default: turn it on with `Shift+F4`, from the new **Source Editor** section of the Configuration panel, or with **Show/Hide Column Ruler** in the Command Palette.
- Screen Preview: when the previewed record, or one of its overlays, has referenced fields still waiting to be resolved, a warning icon (⚠) shows in front of the screen size. Hovering it says how many are pending. Until they are resolved their size, and the position of anything placed after them with `+n`, is not final.
- The extension now starts when a DDS display file is opened, instead of waiting for the DSPF Structure view to be opened, so the column ruler is there from the start.

### Changed
- Screen Preview: double-clicking a dimmed overlay to switch to it now picks the record whose field or constant is under the pointer. On an empty spot where several overlays overlap, the one drawn on top wins, instead of the first one in the file.
- Screen Preview: a referenced field that has been resolved now shows in its normal color, as STRSDA shows it. The referenced field marker color (orange by default) is only used for fields still waiting to be resolved. Before, a resolved field with no `COLOR()` or `DSPATR()` of its own kept the marker color.

### Fixed
- A field or constant positioned with `+n` right after a referenced field ([#97](https://github.com/christianlarsen/dspf-edit/issues/97)) was placed as if the referenced field were 0 long, on top of it or right next to it, even after resolving it. It now counts from the end of the referenced field, using its real length once resolved. The Schema Tree and the Screen Preview are updated as soon as the field is resolved. While it is still pending, the 1-character marker shown in the preview is counted.
- Screen Preview: the function-key legend only showed keys coded with a response indicator and a text, such as `CF03(03 'Exit')` or `HELP(01 'Help')`. Keys coded as `CF03`, `CF03(03)`, `HELP` or `HELP(83)`, which are just as valid, were missing, so a file using only those showed no legend at all ([#97](https://github.com/christianlarsen/dspf-edit/issues/97)). All three forms now show. `ROLLUP` and `ROLLDOWN`, the older names of `PAGEDOWN` and `PAGEUP`, show as **Page Down** and **Page Up** too.

## [1.9.0] - 2026-09-28
### Added
- File-level `REF` keyword support ([#91](https://github.com/christianlarsen/dspf-edit/issues/91)):
  - New **Reference File** option on the file node of the Schema Tree adds, changes or removes the file's `REF`. It asks for the library (optional, `*LIBL` or `*CURLIB` allowed), the file and the record format (optional), and writes the keyword right after `DSPSIZ`, where STRSDA puts it. Changing or removing it makes the document's referenced fields pending again, so they are resolved against the new file.
  - Hovering a referenced field in the Schema Tree shows where its definition comes from: the file in its own `REFFLD()`, the file-level `REF`, or a field earlier in the same source.
- Add Field: referenced fields now have their own entries in the first field kind list, instead of being under "More options...":
  - **Referenced from REF file** (only when the file has a `REF`) asks only for the referenced field's name. With the same name as the new field, only the `R` in position 29 is written, with no `REFFLD()`, as DDS allows. With a different name, `REFFLD(name)` is written with no file.
  - **Referenced from another file** asks for library, file, field and record format, as before.
  - **Referenced from this source** lists the fields of the record and of the records before it to pick from, and writes `REFFLD(field *SRC)`, qualified with the record format when the field is in another record.
- Add Field: hidden fields now have their own entries in the first field kind list, **Alphanumeric — Hidden** and **Numeric — Hidden**, instead of being under "More options...". They ask only for the length (or digits and decimals) and no position, and are written the way STRSDA writes them, e.g. `10A  H` and `4S 0H`.
- Resolving referenced fields: a field referencing another field of the same source is now resolved locally, without an IBM i connection. That's `REFFLD(field *SRC)`, and also `REFFLD(field)` with no file when the file has no `REF`, which DDS treats as `*SRC`. As DDS requires, the referenced field must come before the referencing one. If it is itself a referenced field, it must be resolved first; Resolve All handles them in source order.
- Resolving referenced fields: a referenced field's own length, decimal positions or data type now override the referenced field's, as DDS defines. A value such as `12` replaces it, `+4` or `-2` increases or decreases it, and changing the data type to character drops the decimal positions. These are applied on top of the resolved definition, so changing them in the source doesn't require resolving the field again.

### Fixed
- Resolving referenced fields: a `REF` naming a record format, e.g. `REF(LIB/FILE1 RECORD2)`, was not recognized, so fields relying on it could not be resolved.
- Referenced fields with a relative length, e.g. `+7` or `-2` in positions 30-34, were read as a length of 7 or -2.
- Add Field: a fully qualified `REFFLD(format/field library/file)` too long for positions 45-80 was written past position 80. The file now goes on a continuation line.
- Add Field, "More options...": pressing Esc when asked for the length didn't cancel. The field was added anyway with a length of 10.
- Add Field, "More options...": a message field (usage `M`) could be given any data type. DDS only allows character, so now only its length is asked, and the `M` usage isn't offered in a subfile record, where DDS doesn't allow it.
- Add Field, "More options...": a program-to-system field (usage `P`) offered date, time and timestamp types, which DDS doesn't allow for it.
- Add Field and Edit Field: a numeric field could be given up to 999 digits. The DDS maximum is 63.
- Schema Tree: hidden (`H`), message (`M`) and program-to-system (`P`) fields offered options that don't apply to a field that is never displayed: Center, Change Position, Colors, Attributes, validity checks, editing keywords and error messages. They are no longer offered for these fields. DDS only allows `ALIAS`, `INDTXT`, `OVRDTA`, `REFFLD` and `TEXT` on message and program-to-system fields, and a hidden field has no position and is neither input- nor output-capable.
- Resolving referenced fields: a `REF` coded at record level was used for the fields of that record. DDS only allows `REF` at file level, so it is now ignored there, as the compiler would reject it.

## [1.8.2] - 2026-09-26
### Fixed
- Resolving referenced fields on IBM i ([#90](https://github.com/christianlarsen/dspf-edit/issues/90)): a field's `REFFLD()` was only read when coded on the field's own definition line. If it was on a separate line below, the reference fell back to the field's own name and could not be found. `REFFLD()` is now read wherever it appears among the field's keywords.
- Resolving referenced fields on IBM i: a `REFFLD()` or `REF()` qualified with `*LIBL` (e.g. `REFFLD(ARTDESC *LIBL/ARTICLES)`) never found the field, because `*LIBL` was looked up as if it were a library name.
- Resolving referenced fields on IBM i: when no library was given, the file was looked up in every library on the system, so with the same file in several libraries (e.g. development and production) any of them could be used. It is now looked up only in the active Code for i connection's current library and then its library list, in that order, and the first library that has it is used, as the real library list does. `*LIBL` behaves the same as no library, and `*CURLIB` uses only the current library.
- Keywords continued onto the next source line with a plus sign (`+`) were not joined, only those using a minus sign (`-`) were. A `WDWBORDER((*COLOR WHT) (*DSPATR +` continued as `RI) ...` on the next line was split in two, so the Screen Preview showed the window border incorrectly. Both continuation characters are now handled as DDS defines them: `-` continues at position 45 of the next line, keeping its leading blanks, and `+` continues at its first non-blank character. This also applies to multi-line constants and to editing or removing keywords that span several lines.
- A trailing `-` followed by blanks was not always removed when joining a continued keyword.
- Screen Preview: a `DSPATR()` with more than one attribute, such as `DSPATR(UL HI)`, showed none of them. DDS allows it, and it is the same as coding `DSPATR(UL)` and `DSPATR(HI)` separately. Each attribute now shows.
- Add Attribute: the current attributes list, "Remove all" and "Replace all" ignored a `DSPATR()` with more than one attribute. It is now listed once per attribute and removed as a whole.
- Commands run from the tree that depend on the display size, such as Add Buttons, Center and Change Window Title, asked which size to use even when the Screen Preview was open with a size selected. They now use the preview's size and only ask when it's closed.
- When editing a keyword per display size (e.g. moving a window while previewing `*DS4`) splits it into one line per size, the unconditioned primary-size line is now always written first, followed by the secondary size's conditioned line, instead of the other way round. A shared line that already had a condition no longer carries it over to the primary-size line, where DDS doesn't allow it.
- Screen Preview: a window with two `WDWTITLE` keywords, for example a title centered on the top border and `*BOTTOM *RIGHT` for a function-key hint, showed only the first one. Both are now drawn, one per border. When more than one `WDWTITLE` targets the same border, their parameters are combined and the first one wins for a repeated parameter, as the DDS reference describes.

## [1.8.1] - 2026-09-22
### Fixed
- A constant with a color or display attribute (e.g. `COLOR(RED)`, `DSPATR(UL)`) written on the same source line as its own text could show incorrectly in the Screen Preview, and editing that constant's text could erase the color/attribute entirely. Fixed.
- Add Attribute / Add Color: "Remove all" and "Replace all" could leave that same kind of color/attribute in place on a constant instead of clearing it. Now detected and removed correctly.

## [1.8.0] - 2026-09-17
### Added
- Screen Preview: fields carrying `ERRMSGID()` are now recognized the same way as `ERRMSG()` — shown in reverse image while active, with the message line showing a placeholder naming the message ID and file (its real text lives in an external message file this extension can't read).
- Screen Preview: `HELP()`, `PAGEDOWN()`, and `PAGEUP()` now show in the function-key legend, labeled **Help**, **Page Up**, and **Page Down** — they're dedicated keyboard keys rather than a numbered `Fnn` slot, so they're listed after the numbered keys instead of trying to fit an `Fnn` label that doesn't apply to them.
- Screen Preview: a field with an active `DFTVAL('value')` now previews with that literal text instead of a generic placeholder, matching what IBM i itself displays on the first output operation.
- Screen Preview: a `T` (time) field now previews with its digit positions and separator laid out per its `TIMFMT()`/`TIMSEP()` (`*HMS`, `*ISO`, `*USA`, `*EUR`, `*JIS`) instead of a plain run of digits with no separators.

### Fixed
- Screen Preview: a field too long to fit between its start column and the record's (or window's) right edge, with no `CNTFLD()` of its own, now auto-wraps across multiple rows matching real DDS/STRSDA — filling out the rest of the starting line, then continuing at column 1 using the full line width — instead of rendering as a single run past the edge.

## [1.7.0] - 2026-09-16
### Added
- A **Change Input Default** command on records and at file level, managing the parameterless form of `CHGINPDFT` — removes the automatic underline input-capable fields otherwise get by default. If the file already has it at file level, the record-level command warns you before offering to add/remove its own. The Screen Preview already reads this keyword: an input-capable field no longer forces its underline on when `CHGINPDFT` is in effect for it, unless the field carries its own `DSPATR(UL)`, which always takes priority.
- Edit Field can now also change a field's kind — alphanumeric ↔ numeric — not just its name and size. Switching kind writes the type column the same way the quick "Add Field" flow does (blank for alphanumeric; `S`, or `Y` when it has decimals, for numeric). If the switch would leave keywords that no longer apply (`EDTCDE`/`EDTWRD`/`EDTMSK` need a numeric field; `CHECK(LC)`/`LOWER` need a character one), a confirmation lists exactly what will be removed before anything is changed.
- Screen Preview: pressing `Delete`/`Backspace` with one or more fields/constants selected deletes them directly — same confirmation dialog as the "⋮ Actions" menu's Delete, without having to open it first.
- Screen Preview: double-clicking a dimmed background record — an SFL/SFLCTL auto-paired header or detail, the manual overlay, or a shared window's owner — switches the preview to that record, the same as picking it in the tree. Works anywhere across the rows the background occupies, not just directly on one of its fields/constants.
- Screen Preview: right-clicking a field or constant now opens the same "⋮ Actions" menu instead of the browser's native context menu (Cut/Copy/Paste), which was never useful there. Right-clicking an item that isn't already selected selects it first (replacing the current selection); right-clicking one already part of a multi-selection keeps the whole group.

## [1.6.0] - 2026-09-12
### Added
- A **Preview (DSPF-edit)** CodeLens above each record's `R` line in the DDS source, opening DSPF-edit's own Screen Preview for that record — useful when another extension (e.g. IBM i Renderer) already contributes its own "Preview" CodeLens on the same line, since a CodeLens command from one extension can't be redirected to another's.
- Screen Preview: `SFLDROP`/`SFLFOLD` (the subfile fold/truncate toggle key) now shows in the function-key legend — synthesizing a description ("Expand/Collapse Subfile") when the key has none of its own, which real DDS doesn't require. Shown apart from the regular keys, after a `|` separator, in blue, filled when the subfile is currently folded.
  - Previewing the **subfile-control (header) record**: starts in whichever state the DDS keyword declares (`SFLDROP` → truncated, `SFLFOLD` → folded; both on the same key → folded wins, matching the reference), and the legend key is clickable to toggle between them, simulating the real 5250 behavior — including the truncated form correctly showing proportionally more subfile-page rows than `SFLPAG`, since each takes one line instead of several.
  - Previewing the **subfile detail record itself**: always shown fully folded, regardless of the keyword, so every field and constant stays visible and editable — the legend key is disabled there, since toggling it would make normally-hidden rows draggable without the same safety net the header's (non-interactive) view has.
  - Also fixed along the way: the function-key legend only ever looked at the record being previewed directly, so previewing a subfile detail record on its own showed none of its `SFLCTL` header's CA/CF keys, even though both preview together as one screen.
- A **Subfile Drop/Fold** command on subfile control (SFLCTL) records: right-click and pick it for a summary menu listing `SFLDROP`/`SFLFOLD` with their current command key and any conditioning indicator (or "not set"), each with its own change/remove buttons — same style as Editing Keywords and Validity Checks.
### Changed
- Schema Tree: icons now use VS Code's native codicons (`ThemeIcon`) instead of emoji, rendering consistently across color themes and platforms.
- Schema Tree: the "Indicators" and "Attributes" subnodes no longer appear — at any level (file, record, field, or constant) — when there's nothing under them, instead of showing as a non-expandable, empty node.
### Removed
- Schema Tree: the Move Field/Constant Left/Right (1)/(5) inline tree buttons — dragging a field or constant directly in the Screen Preview already covers the same repositioning, making the dedicated buttons redundant.
### Fixed
- Add Validity Check: `VALUES` accepted any text typed into it with no validation, allowing invalid DDS to be written — e.g. mixing a quoted character value with a bare number (`VALUES('A' 'B' 55)`) on a character field. Each value is now validated against the field's type and length as you type: character fields require single-quoted values no longer than the field itself, numeric fields require plain unquoted numbers, and `VALUES` is no longer offered on a floating-point field (not allowed in DDS).
- Add Field / Add Constant: adding a field or constant to a subfile detail (SFL) record never checked for overlap with its SFLCTL header's own content when done from the tree's "Add Field"/"Add Constant" commands (absolute position or relative to an existing element) — only the Screen Preview's click-to-place enforced it. Both now refuse a row that's occupied by the header, the same way the preview already did.
- Screen Preview: when a subfile pair sits in a shared `WINDOW()`, the header-overlap check was off by the window's own origin row — depending on the fix in between, this either wrongly blocked a row that was actually free right below the header, or let a field be dragged back up into the header. The check and the drag boundary now agree on the same coordinate frame.
- Parser: reverted a row/column swap that had been silently applied to every field and constant inside a subfile detail (SFL) record since v0.3.2. It was meant to correct a subfile positioning bug at the time, but actually misread the DDS reference — real DDS source has every field on one subfile line sharing the same row and differing only in column, exactly as the raw source columns already say, no swap needed. Left unnoticed, it corrupted the row/column read (not written) by Change Position, Center, Copy Field, Copy Constant, Sort Elements, Fill Constant, Window Resize, and the tree's own field/constant description text for any element inside a subfile — only the Screen Preview happened to keep rendering correctly, because it had separately grown its own local workaround for the same swap. Both the swap and that workaround are now gone.

## [1.5.0] - 2026-09-09
### Added
- Preview: an active `SFLMSG()` on a subfile control record (SFLCTL) is now shown on the message line during indicator simulation, the same way `ERRMSG()` already is — respecting ERRMSG's priority over SFLMSG and requiring `SFLDSP` to be in effect, per the DDS reference.
- Preview: selecting a field with a validity check now also shows it (e.g. `VALUES(0 2 4 5 7 8)`) in the selection bar, alongside its name and position.
- Add Validity Check: replaced with a summary menu showing all three mutually exclusive keywords (RANGE/COMP/VALUES) and whichever one is currently set, each with its own change (✏️) and remove (🗑️) button — instead of the old "Add more/Replace all/Remove all" flow, which allowed invalid DDS (e.g. a duplicate `VALUES`, or `VALUES` together with `RANGE`). Setting one now automatically replaces whichever of the three is already in effect; changing an existing one pre-fills its current value.
- Add Error Messages: replaced with a summary menu listing every existing `ERRMSG`, each with its own change/remove buttons, plus "Add error message..." and "Remove all" — unlike validity checks, a field can legitimately carry several `ERRMSG`s, each gated by its own indicator.
- Add Indicators: replaced the flat "Add AND/Add OR/Modify/Remove a group/Replace all/Remove all" picker with a summary menu listing every OR'd condition, each with its own modify/remove buttons, plus "Add OR condition..." and "Remove all".
### Fixed
- Remove/Replace All Attributes (and the equivalent commands for colors, keys, error messages, and validity checks): removing/replacing on one constant could also strip attributes off unrelated constants later in the same record — the scan used to find where an element's attributes end didn't recognize the next constant's own row/column as a boundary.

## [1.4.1] - 2026-09-05
### Fixed
- Preview: window title (`WDWTITLE`) and border (`WDWBORDER`) stopped rendering — a regression from 1.4.0's multi-keyword-per-line parsing fix. Its keyword tokenizer didn't handle keywords with nested parentheses, e.g. `WDWTITLE((*TEXT '...') *TOP)` or `WDWBORDER((*COLOR BLU) (*DSPATR RI))`, shredding them into fragments instead of keeping each as one attribute.

## [1.4.0] - 2026-09-04
### Added
- Preview: `EDTCDE(W)`/`EDTCDE(Y)` (date-slash editing) and `EDTCDE(X)`/`EDTCDE(Z)` are now recognized and rendered correctly, confirmed against real STRSDA — previously fell back to a generic, often wrong, numeric mask.
- Preview: the `DATE()` keyword (`*JOB`/`*SYS`, `*Y`/`*YY`) is now recognized as a system field, with or without `EDTCDE(Y)`/`EDTCDE(W)`.
- Preview: a floating currency symbol on `EDTCDE()` (e.g. `EDTCDE(J $)`) now adds its extra display position; asterisk fill now shows as `*` in place of the leading digit instead of a plain digit.
- Configuration: new "Date Separator" section (US `/` / European `-`) alongside Decimal Format, with "Fetch from IBM i" (reads `QDATSEP`) and reset.
### Fixed
- Preview: an `EDTCDE()`'s comma/sign/date/currency decoration only ever shows on an output field, confirmed against real STRSDA — an input-capable field now previews as if unedited instead of always applying the code's formatting.
- Parser: several keywords on one physical source line (e.g. `EDTCDE(3) DSPATR(HI) COLOR(RED)`) were read as a single combined value instead of separate keywords, breaking both the preview and Remove Color/Attribute/Editing Keywords for a field or constant written that way.
- Remove Colors / Remove Attributes / Remove Editing Keywords: removing one keyword sharing a line with others — or continued onto the next line via a trailing hyphen — could delete the sibling keywords too, or leave survivors stranded on a continuation line they no longer needed.

## [1.3.0] - 2026-09-02
### Added
- Preview: the "⋮ Actions" menu (single selection) now also offers Rename... (fields) / Edit Text... (constants), Indicators..., and — for fields — Validity Checks..., Editing Keywords..., and Error Messages..., delegating to the exact same tree commands (same prompts, validation, and confirmations as right-clicking the element in the tree). The preview now covers practically everything the tree's context menu offers for a single field or constant.
- Preview: a resizable constant now also gets a second drag handle on its *left* edge, growing/shrinking its leading blank padding (moving its start column back to keep the visible text in place) instead of only the trailing padding on the right — down to column 1, or a window's own left content edge. Not offered for a constant inside a subfile record.
- Add Editing Keywords: replaced with a single summary menu showing all three slots (EDTCDE/EDTWRD/EDTMSK) and their current value at a glance, each with its own set/change (✏️) and remove (🗑️) buttons — instead of the old "Replace/Remove, then pick a type" two-step flow. Picking EDTCDE/EDTWRD is now a flat, type-to-filter list (no more category separators). Changing an existing EDTWRD/EDTMSK pre-fills the input with its current value; starting a new EDTWRD pre-fills a blank template already sized to the field, satisfying the "N digit positions" rule from the start. Setting EDTCDE/EDTWRD automatically drops the other (they're mutually exclusive in DDS) while keeping any existing EDTMSK; removing the base takes its EDTMSK with it.

## [1.2.0] - 2026-08-31
### Added
- Preview: the decimal point and thousands-separator convention used for `EDTCDE()`-edited numeric fields is now configurable — US (`1,000.00`, the previous fixed behavior) or European (`1.000,00`) — from a new "Decimal Format" section in the "⚙ Configuration" panel. A "Fetch from IBM i" button reads it straight from the connected IBM i's `QDECFMT` system value (both `1` and `J` map to European); a "Reset to Default" button restores US. Saved in the extension's own storage, applying immediately to any open preview panel.
### Fixed
- Preview: a numeric field with no `EDTCDE`/`EDTWRD` (blank Type with decimal positions given, or explicit type `S`) didn't reserve the extra trailing position IBM i itself adds for the sign on an input-capable signed-numeric field — e.g. a 1,0 field showed as a single digit instead of digit + `-`, confirmed against real STRSDA. Input-capable `Y`/`N` fields with decimal positions now correctly get an extra position for the decimal point instead (never a sign); output-only fields are unaffected, matching the DDS reference.

## [1.1.1] - 2026-08-28
### Fixed
- Preview: the `EDTCDE` thousands-separator table had commas alternating per individual code instead of per pair (1&2, A&B, J&K, N&O should show separators; 3&4, C&D, L&M, P&Q should not) — `EDTCDE(K)` (and 2/3/B/C/L/P) rendered with no thousands separator at all. (Issue #77)
- Preview: `EDTCDE(N/O/P/Q)` weren't recognized at all, so no decimal point/comma/sign width was reserved for them. Now supported, with the minus sign correctly reserved leading (before the first digit), unlike J/K/L/M which reserve it trailing — confirmed against real STRSDA.
- Preview and Add Editing Keywords: a numeric field with a blank Type column (position 35) — the default, most common way to define a plain zoned-numeric field, without an explicit type letter — was misdetected as alphanumeric, showing letter placeholders instead of digit ones, and could be blocked from getting an edit code/word.
- Add Editing Keywords: the `EDTCDE` picker's descriptions mislabeled the comma/no-comma distinction between paired codes as a decimals/no-decimals distinction.

## [1.1.0] - 2026-08-26
### Added
- Preview: the "⋮ Actions" menu now offers Copy (click a spot in the preview to place a copy of the selected field/constant, keeping its attributes/colors/indicators, within the same record) and Delete, alongside Add Color/Add Attribute. With more than one element selected, Add Color/Add Attribute/Delete apply to all of them at once.
- Preview: toolbar buttons regrouped into a single row that moves together whenever something's selected, so the selection info has room; "Indicators" always stays on its own line.
- Preview: selecting a single field now shows its length/decimals inline instead of a generic "field selected".
### Fixed
- Add Editing Keywords: `EDTMSK` could be applied to an output-only field; it's now restricted to input-capable fields (usage I/B), matching DDS.
- Display-format conditioning (`*DS3`/`*DS4`) on a `WINDOW`/`WDWTITLE`/`SFLPAG`/`SFLSIZ` line was written one column too early, and could condition the primary display size explicitly — both invalid DDS (confirmed by CPD7410/CPD7606 at compile time). Fixed across window resize/move, window title, new record creation, and Add Buttons.
- Add Field / Add Constant (tree): position was validated against the whole file's declared size instead of a window record's own (usually smaller) content area.
- Field/record names starting with `@`, `#`, or `$` were rejected — DDS allows them as the first character.

## [1.0.1] - 2026-08-24
### Fixed
- Preview: window border/content positioning corrected to match real STRSDA.
- A window can no longer be positioned at row 1 and column 1 at the same time, matching STRSDA.
- Preview: fixed a case where a field/constant dragged inside a window couldn't be moved back to its original position.

## [1.0.0] - 2026-08-22
### Added
- Preview: background color, the 7 DDS `COLOR()` colors (blue, red, white, green, turquoise, yellow, pink), and the referenced-field marker color are now configurable, instead of being fixed — useful for personal color preferences and for contrast/accessibility. A new "⚙ Configuration" button in the preview toolbar (disabled while Focus mode is on) opens a small panel to pick each one visually (native color picker, no hex typing), with a reset-to-default button per color and one for all of them at once — also available as the "DSPF Edit: Configure Preview Colors..." / "...Reset Preview Colors to Default" commands. Saved in the extension's own storage (not a VS Code setting), so changes persist without cluttering Settings, and apply immediately to any open preview panel. Defaults match the previous fixed colors.
### Changed
- No longer marked as a Preview extension. After many releases, deep DDS/STRSDA-accuracy work, and real user feedback, DSPF-edit is stable enough to drop the label.
### Fixed
- Add Color: its color/action pickers and indicator input could close themselves immediately after opening — most noticeable on trackpads — instead of staying open like every other interactive command in the extension. They now set `ignoreFocusOut`, matching the rest.

## [0.18.0] - 2026-08-20
### Added
- Preview: single- and multiple-choice selection fields (`SNGCHCFLD`/`MLTCHCFLD`) now render their `CHOICE()` options as "`N.` text" next to the field itself, laid out per the field's own `*NUMCOL`/`*NUMROW`/`*GUTTER` parameters (defaulting to a single vertical column when none are coded) — confirmed against STRSDA.
- Preview: a window's border now reflects its actual `WDWBORDER()` keyword (file-level and/or record-level, combined per the DDS reference) — its real color, display attributes (reverse image, high intensity, underline, blink), and its 8 border characters — instead of a plain decorative rectangle. Falls back to DDS's own defaults (blue, `.`/`:`) when none is coded.
- Preview: a window's `WDWTITLE()` now inherits the border's color/display attributes when it doesn't specify its own, matching real DDS behavior.
- Preview: fields and constants can now be resized by dragging a small triangular handle on their right edge — a field's length is written directly; a constant grows/shrinks its trailing blank padding, never its visible text. Windows use the same handle shape for their own corner resize.
- Fill Constant with Characters: the total size can now be picked from another field/constant instead of typed by hand — aligned to end where a same-row one begins, or to match the width of one on another row (e.g. lining up a column of menu options).
### Fixed
- Preview: a window title's default alignment now follows the DDS reference (left-aligned in the bottom border, centered in the top) instead of always centering.
- Add Editing Keywords: adding `EDTCDE`/`EDTWRD` to a signed-numeric (S) field left it as type S, which DDS does not allow together with an edit code or edit word — the generated source failed to compile with CPD7554. The field's type is now automatically upgraded to numeric-only (Y) when the editing keyword is added, matching STRSDA's own behavior.
- Center Constant/Field On Screen: on a file declaring more than one display size, always centered against the default (first-declared) size's width, even while previewing a different one — e.g. always 80 columns on a *DS3/*DS4 file, even with *DS4 (132 columns) selected in the preview. Centering from the preview now uses the size actually being previewed; from the tree, it asks which declared size to use.
- Add Buttons: on a file declaring more than one display size, always laid buttons out for the default (first-declared) size, regardless of which one was intended, and wrote them unconditioned so they'd also show, mispositioned, on the other size(s). Now asks which declared size to lay the buttons out for, and conditions the generated lines on it.

## [0.17.1] - 2026-08-15
### Added
- Preview: new "Focus" button hides the source editor to work from the preview alone (tree view stays visible).
- Preview: toolbar reorganized into clearer rows (size/Focus, Format/Overlay/paging/selection, field/constant tools, Indicators).
- Preview: selecting a single field or constant now shows its position (and width, for constants).
- Tree view: records can be reordered by dragging one onto another — moves the whole record in the source. Blocked if it would break SFL/SFLCTL order.
### Fixed
- Error Message: adding several messages at once could produce invalid DDS when one of them needed a continuation line.
- Tree/preview could stop refreshing after an edit made while the preview panel had focus.
- Preview: some tree/preview actions could unintentionally undo "Focus" mode.
- Deleting a field/constant with indicators spanning multiple lines could leave invalid leftover lines behind; this also affected how existing indicators were read for Color/Attribute.
- Add Field: creating a numeric field with 0 decimal places could fail to compile (CPD7408).

## [0.17.0] - 2026-08-12
### Added
- Command Keys: adding a CAxx/CFxx now also checks the *other* level (the file, when adding to a record; every record, when adding at file level) and excludes any key number already used there from the picker, regardless of whether the type matches — prevents generating a record whose effective key set defines the same key number as both CA and CF (or twice), which DDS won't compile.
- Preview: a function-key legend now always shows below the toolbar — one green-bordered `Fnn` badge per key actually available to the record being previewed (file-level + record-level CAxx/CFxx, record overriding file per key number, narrowed to the active display format). A key still shows even when its own indicator condition isn't currently met, so you can see at a glance that it's *defined*; it switches to solid (inverted) styling when it's actually active right now — correctly handling more than one indicator-conditioned alternate per key number (AND/OR), and hovering shows its description.
- Preview: an active `ERRMSG()` on a `WINDOW` record now shows on the window's own reserved message line (its last content row) instead of always at the bottom of the physical screen — matching the DDS `WINDOW` keyword's `MSGLIN`/`*NOMSGLIN` parameter (a window reserves its own message line by default; `*NOMSGLIN` is what opts out and sends it to the display's normal message line instead).
- Preview: the "Indicators" toggle and the active display format (e.g. *DS3) now persist across switching which record is previewed in the same panel, instead of resetting back off/default every time.
### Fixed
- Command Keys / Preview: a CAxx/CFxx description longer than 25 characters — legitimately allowed by DDS, spilling onto a continuation line in the source — was silently dropped from both the "current key commands" list and the preview's function-key legend. The reading regex incorrectly reused the 25-character cap that's only meant to apply when this tool itself creates a *new* key command.
- Preview: the display-format dropdown (the *DS3/*DS4 selector) could end up blank instead of showing a real selection — it now keeps the previously-selected format across record switches, but wasn't falling back when that format no longer applied (e.g. after switching to a different file, or a live edit removed a DSPSIZ format from the current one).
- Preview: the panel went blank after being dragged to a different editor group — VS Code was tearing down its live content whenever it became hidden (which moving it briefly does) and nothing re-rendered it on return; the panel now keeps its content alive in the background (`retainContextWhenHidden`).

## [0.16.0] - 2026-08-11
### Added
- Multi-size (DSPSIZ) awareness across creation and editing: when a display file declares more than one screen size (e.g. `DSPSIZ(24 80 *DS3 27 132 *DS4)`), the extension now keeps every declared size correct instead of only ever acting on the first one.
  - New Record / Change Window Size: creating or resizing a WINDOW now generates one `WINDOW()` line per declared size — same rows/columns, position recalculated to fit each screen — instead of a single line silently reused (and often mispositioned) on every size.
  - Change Window Title: edits the title line that actually matches the size being worked on, asking which one when invoked from the tree and the record declares more than one.
  - Preview: dragging/resizing/centering a window, or adjusting a subfile's SFLPAG/SFLSIZ, while a specific size is selected in the preview's format switcher no longer silently changes the other declared size too — the first time a shared, unconditioned line is edited this way, it's split into one explicit line per declared size, and only the one being viewed changes.
  - New "Add Display Size" command (right-click the file in the tree) adds the second standard size (*DS3/*DS4) to a file that currently declares only one, rewriting its DSPSIZ specification in place. Existing windows/subfiles keep applying to the new size unchanged (DDS's own "unconditioned line applies everywhere" rule) until adjusted per size from the preview. Removing a declared size isn't supported yet.
  - Change Position: a field/constant's row/column bounds are now validated against the smallest declared size, not just the first one, so a position stays reachable regardless of which size is active.

## [0.15.0] - 2026-08-11
### Added
- Indicators: full support for DDS's AND/OR conditioning — previously only a single line's worth (up to 3 ANDed) was read or editable, and OR'd conditions were silently ignored.
  - Parser: reads indicator-only continuation lines (position 7 `A`/blank to extend an AND group beyond 3, `O` to start a new OR'd group), up to DDS's own limits (9 ANDed indicators per condition, 9 OR'd conditions).
  - Tree view: an OR'd condition is now shown grouped into its ANDed sub-conditions instead of one flat, misleading list; hovering a conditioned field/constant/attribute shows the full condition as a tooltip (e.g. `51 AND NOT 61 AND 53  OR  52`).
  - Preview: indicator simulation (on/off toggles) now evaluates AND/OR conditions correctly instead of treating every indicator as ANDed together.
  - "Indicators" command: add a 4th+ ANDed indicator (continuation lines are generated/removed automatically), add or remove a whole OR'd condition, or edit indicators within a specific one when there's more than one.

## [0.14.2] - 2026-08-09
### Fixed
- Tree view: a record created in a brand-new DSPF source (one that started out with zero records) didn't show up in the records list until the source was closed and reopened — the per-document record filter seeded itself empty on that first parse and never learned to include anything added afterward.
- Parser/Preview: subfile record formats generated by SDA/RDI often carry the `SFL` keyword on its own line, separate from the record format name line, instead of on the same line. The parser only recognized `SFL` when it was on the record's own line, so those subfiles' fields rendered stacked vertically in the preview instead of side-by-side as subfile columns.

## [0.14.1] - 2026-08-01
### Fixed
- Parser: `REFFLD()`'s field name can be qualified with a record format (`REFFLD(record-format-name/field-name [library-name/]file-name)`), needed to disambiguate a field name that exists in more than one format of the referenced file. This qualification wasn't parsed correctly — the whole "format/field" text was used as the field name, which then never matched an actual database column, breaking resolution against IBM i entirely. Add/Edit Field's "Referenced Field" flow now also has a dedicated (optional) step for the record format, separate from the field name.
- Add Editing Keywords: `EDTCDE`/`EDTWRD`/`EDTMSK` were always rejected as "not a numeric field" on a referenced field, even after its real type had been resolved from IBM i (via "Resolve Referenced Field") — the check only ever looked at the field's own DDS source type, which is blank for a referenced field. It now uses the resolved type/length/decimals when available, and the warning explains when it's the type that's still unresolved rather than the field genuinely being non-numeric.
- Preview: a field with `EDTCDE()` rendered as a plain, unformatted placeholder (e.g. `66666666`) instead of showing the thousands separators/decimal point/sign a real edited numeric field displays — only `EDTWRD` was accounted for. The preview now derives an equivalent mask from the standard DDS edit-code table (1-4, A-D, J-M).
- Parser: fixed incorrect handling of multi-line constants (text continued across several source lines with a `-`) — depending on how the source line was formatted, the continuation could be missed or left embedded in the resulting text instead of being stripped out cleanly.
- Delete Field/Constant: if the following field/constant in the record had its Line/Position coded relative to the deleted one (DDS's relative record format — a blank Line, or a Position written as `+n`), deleting it silently re-anchored that following element to whatever now precedes it, moving it on screen. It's now materialized to an explicit absolute position first, matching what Move Field/Constant already does for an inherited row.
- Preview: deleting the only field/constant in a record that carried any conditioning indicators left the indicator toggle buttons for those indicators showing in the preview's indicator bar, instead of clearing along with it — a stale-refresh bug in the webview's own script, not the parser.
- Preview: adjusted the `COLOR(BLU)` shade to match the IBM i Access Client Solutions (ACS) 5250 terminal more closely.

## [0.14.0] - 2026-07-30
### Added
- New "Resolve Referenced Field" action for referenced fields (`REFFLD`/position-29 `R`, which carry no type/length in the source): a button on the field — and a "Resolve All Referenced Fields" command, also reachable from a new status bar item — queries the connected IBM i, via the [Code for i](https://marketplace.visualstudio.com/items?itemName=HalcyonTechLtd.code-for-ibmi) extension, for the referenced database field's real type/length/decimals. Works for both native physical/logical files and SQL-created tables (which can have different long and short column names). Once resolved, the field shows its real type/length in both the tree and the preview (rendered like a normal field, tinted the reference color only when it carries no `COLOR()`/`DSPATR()` of its own). Cached per document until it's closed, or re-resolved on demand from the same button. Requires Code for i to be installed and connected; shows a clear message otherwise.
- A status bar item shows how many referenced fields in the current document are still pending resolution.
- Preview: support for the `CNTFLD(n)` keyword — a field too long to fit on one line now wraps across multiple rows, `n` characters each, all starting at the field's original column, matching how RDi previews it. Centering such a field (`Center`/"↔") now uses its per-line width instead of its full declared length.
### Fixed
- Performance: two O(n²) hotspots in the parser (linking fields/constants to their record, and duplicate-field detection) made re-parsing a document — e.g. after moving a field in the preview — get dramatically slower as it grew larger. Both are now linear.
- Performance: checking whether a file is read-only before applying an edit did a live round-trip to the IBM i on every single edit while connected via Code for i. It's now cached per document.
- Referenced fields were missing the usual field context menu/inline actions (delete, copy, rename, etc.), due to a stricter internal check that didn't account for their new "pending"/"resolved" state.
- Parser: a field/constant positioned relative (`+n`) right after a bare system keyword (`DATE`, `TIME`, `USER`, `SYSNAME`) landed several columns too far left in the preview, overlapping the keyword's own placeholder — the parser was tracking the keyword's raw source-text length instead of its actual on-screen width when resolving the following `+n` position.
- Preview: dragging a `CNTFLD`-wrapped field failed with "the document may be read-only" — its wrapped lines all share one source line, and each was independently written back on drop, producing overlapping edits VS Code rejected outright.
- Preview: selecting a `CNTFLD`-wrapped field showed "N fields selected" (one per wrapped line) instead of being treated as the single field it is, hiding the "↔ Center"/"⋮ Actions" buttons as a result.

## [0.13.6] - 2026-07-29
### Fixed
- Parser: fields and constants positioned using DDS's relative record format (`+n` in the Position field, or a blank Line/Row meaning "same row as the previous field/constant") were misparsed as attributes and silently dropped, instead of being resolved to their actual screen position relative to the preceding field/constant.
- Move Field/Constant Left/Right (tree buttons): when a field/constant's row was inherited via the relative record format above, moving it horizontally updated the column but left the row blank in the source instead of writing it explicitly — unlike dragging in the preview panel, which already materializes both. Moving with the tree buttons now writes the row too.

## [0.13.5] - 2026-07-28
### Added
- Preview: a referenced field (`REFFLD`/position-29 `R`) now renders as a single marker character in a distinct color with a dashed box, instead of a guessed-width placeholder — its real type/length live in the external database field, which dspf-edit has no way to read.
### Fixed
- Add/Edit Field: problems with fields with length of 100 or more.
- Parser: field length was read back from only the last 2 characters of the length column. It has been fixed.
- Add Field: a referenced field (library/file/field) generated an invalid `REFFLD(library/file.field)` specification. Now generates the correct `REFFLD(field [library/]file)` format.
- Add Field: referencing a field required a library name, even though DDS itself makes it optional (falls back to the library list, `*LIBL`, when omitted). The prompt now accepts an empty library.

## [0.13.4] - 2026-07-27
### Fixed
- Parser: DDS comment lines with column 6 left blank (e.g. decorative `***...` banner blocks — the more common comment style, as opposed to `A*...`) were not recognized as comments. Such a line was misparsed as a field, and any file-level keyword coming after it (most notably `DSPSIZ()`) got attached to that phantom field instead of the file, silently falling back to the default screen size (24x80/*DS3) instead of the one actually declared. The same comment-detection fix was applied everywhere else it was used: locating insertion points for key commands, error messages, and file-level attributes.

## [0.13.3] - 2026-07-26
### Added
- Preview: selecting a field or constant now shows a "Selection actions" bar in the toolbar strip (not floating over the canvas, so it never fights the drag gesture or gets cramped by a single-character constant) — a one-click "↔ Center" button and a "⋮ Actions" menu (Add Color..., Add Attribute...), reusing the tree's own commands against the selected element.
- Preview/Center: the DDS system keywords `DATE`, `TIME`, `USER`, and `SYSNAME` now render with their real on-screen appearance (`DD-DD-DD`, `TT:TT:TT`, `UUUUUUUUUU`, `SSSSSSSS`), whether coded as a field's name or bare (unquoted) in a constant's position; "Center" now centers them using that real display width instead of the raw, misleadingly short source length.
- Preview: fields and constants can now be multi-selected (Ctrl/Cmd+click) and dragged together as one group, writing every new position back in a single edit; the selection bar reads "N fields/constants selected", and only offers "↔ Center"/"⋮ Actions" when exactly one item is selected.
- "Add Field" now offers a quick flow — just kind+usage (Alphanumeric/Numeric × Output/Input-Output/Input) and a size — that generates the same field STRSDA itself would (including an automatic `EDTWRD()` for numeric fields with decimals), reusing the same name/position steps as before; the full usage/referenced-field/type flow is still available behind a "More options..." entry for anything else (Hidden/Message usage, a referenced field, or another data type).
### Fixed
- Editing a read-only DDS source (e.g. an IBM i member opened in browse mode, or a read-only file) silently let every edit command (add/rename/move/delete field, constant, attribute, indicator, key command, window resize/title, subfile page size, and more) report success and modify the in-memory buffer, only to fail later with no warning when actually saving. Edits are now checked against the file's read-only status upfront, showing an immediate error instead.
- Preview: an output field with no explicit usage code (DDS's own default when left blank) showed its field name instead of the correct repeated-`O` placeholder text.
- Preview: a Date/Time/Timestamp (`L`/`T`/`Z`) field with no explicit length (DDS determines it automatically for these types) collapsed to a single placeholder character instead of its real fixed width (10/8/26).
- Parser: a bare system keyword (`DATE`, `TIME`, `USER`, `SYSNAME`) coded in a constant's position without quotes had its first and last character corrupted, since quote-stripping was applied unconditionally instead of only to actually-quoted text.
- Parser: two or more constants sharing identical text at different screen positions (e.g. blank/space "pixel" blocks used to build a colored logo out of `DSPATR(RI)` blocks) were silently collapsed down to just the first one found, since duplicates were detected by text alone instead of by source line.
- Preview: `DSPATR(HI)` with no explicit `COLOR()` rendered in the default green instead of white, unlike a real 5250 display.
- Preview: an alphanumeric field with a blank data-type column (DDS's own default — e.g. from the quick "Add Field" flow) showed numeric placeholder digits (6/9/3) instead of the correct usage letter (O/B/I).
- Preview: a numeric field carrying an `EDTWRD()` edit word showed a plain run of digits instead of the mask's actual picture (e.g. `99999999.99` instead of `9999999999`).

## [0.13.2] - 2026-07-25
### Added
- New "Add Commands Record" command (record context menu, shown only on subfile control (SFLCTL) records): creates a record right after the subfile for its function-key legend (e.g. "F3=Exit"). For window subfiles, moves the SFLCTL's own `WINDOW()` (and `WDWTITLE()`/`WDWBORDER()`) onto the new record and leaves a `WINDOW(record)` reference behind, so the legend shares the subfile's window.
- New "Page rows" +/- control in the preview toolbar for SFLCTL records: adjusts `SFLPAG()`, always keeping `SFLSIZ()` one more than `SFLPAG()`.
### Fixed
- An SFL/SFLCTL pair sharing a window (the SFLCTL declaring `WINDOW()` directly) could hide the other half's content behind the window's own opaque background in the preview.
- Dragging a window in the preview left the paired SFL/SFLCTL record's dimmed content static until the mouse was released, instead of moving live with the window.

## [0.13.1] - 2026-07-24
### Added
- New "Grid Dots" toggle in the preview toolbar: marks every empty character cell with a dot, to see spacing between fields/constants (and around a window's border) while designing a screen.
- Indicator simulation now resolves `ERRMSG()`: when its conditioning indicator is on, the message shows on the display's message line (in white), and the field it's attached to is shown in reverse image.
### Fixed
- A `WINDOW()` keyword followed by an optional parameter (e.g. `*NOMSGLIN`, `*RESTORE`, `*PRINT`) was not recognized, so the window wasn't rendered in the preview; moving/resizing a window with such a parameter, or editing its title, no longer strips it.

## [0.13.0] - 2026-07-23
### Added
- New "Preview Screen Layout" option: shows a green-screen-style visual preview of a record on a canvas. Also available as an inline button on record tree items, in addition to the context-menu option.
  - Supports COLOR() and DSPATR() keywords (HI, RI, BL, UL, CS, ND); input-capable fields are shown underlined.
  - Fields/constants can be dragged to reposition them, writing the new position back into the source.
  - "+ Field" / "+ Constant" buttons: click, then click a point on the screen to place a new field/constant there, reusing the same name/type/position prompts as the tree's "Add field"/"Add constant" commands. Validated against the record's own area (a window's content frame, or the SFL detail area below its header).
  - WINDOW records are drawn at their real screen position and can be resized/moved with the mouse; WDWTITLE is shown. Windows shared via WINDOW(record-name) are supported.
  - Clicking a window's title edits it directly; a "⋮" actions menu and a one-click "center horizontally" icon are also available on the window frame — all three only appear while hovering over the window.
  - Subfile (SFL/SFLCTL) records show all SFLPAG rows, and automatically preview their paired header/detail record; the detail rows can't be dragged up over the header's own content.
  - Any other record can be overlaid (dimmed) behind the one being previewed, to see how they compose.
  - Indicator simulation: toggle indicators on/off to preview conditional fields, constants, and attributes.
  - Display format switcher: for DSPF files declaring more than one DSPSIZ format (e.g. *DS3/*DS4), lets you switch between them — window positions/sizes, SFLSIZ/SFLPAG, and conditioned fields/constants/attributes are resolved for whichever format is active. Locked when the file only declares one format.
  - The preview stays in sync with the schema tree selection in both directions.
  - The toolbar (size, display format, overlay, indicators, add buttons) is laid out as a single, compact row.
- New "Change Window Title" command (record context menu) to add, edit, or remove a window's WDWTITLE(), with horizontal alignment (*LEFT/*CENTER/*RIGHT) and vertical position (*TOP/*BOTTOM); also editable directly from the preview.
### Fixed
- Moving a field or constant left/right in a subfile (buttons in the schema view) wrote the new position into the wrong source columns.
- The "Add buttons" command placed buttons in column 1 for window records instead of column 2 (column 1 isn't usable inside a window).
- A line conditioned by a display format name (e.g. "*DS3") instead of indicators was misread as garbage indicator data.
- Without indicator simulation, mutually-exclusive fields/constants/attributes conditioned by complementary indicators (e.g. one on "61", the other on "N61") could show at once instead of resolving to a single, deterministic state.
- Switching between two open DSPF files could leak one file's second DSPSIZ format size into the other's display-format selector.
- The record filter could silently hide a newly-added record with no obvious cause; it's now disabled (with a warning message) whenever a new record appears while the filter is active.
- The record filter could reset unpredictably back to "show all" whenever any record became invalid (e.g. renamed/removed), instead of just pruning the stale entry.
- "Hide all" in the record filter menu didn't actually hide records, only fields/constants.

## [0.12.3] - 2025-11-30
### Fixed
- When creating a new field, the horizontal position was being saved incorrectly in the source.

## [0.12.2] - 2025-11-29
### Fixed
- The movement of fields and constants in subfiles is corrected.
- Changes in record filtering.

## [0.12.1] - 2025-11-29
### Fixed
- The movement of fields and constants in subfiles is corrected.
- Changes in record filtering.

## [0.12.0] - 2025-11-28
### Added
- Now you can move a constant or field, one or five positions to the right or left using a button directly from the schema view.
### Fixed
- Changes to the filter button. It now maintains the filter by file (you can have a different filter applied to another file while they remain open).

## [0.11.0] - 2025-11-15
### Added
- Now you can filter the records you want to work with using the filter button. Also you can select if you want to see the constants or fields, or both.

## [0.10.5] - 2025-11-04
### Fixed
- The parser wasn't reading the first line of the document.

## [0.10.4] - 2025-11-03
### Fixed
- Problems adding new field on column > 80 position.

## [0.10.3] - 2025-10-31
### Fixed
- Problems adding new field on column > 80 position.

## [0.10.2] - 2025-10-30
### Fixed
- Bad DSPSIZ parsing.

## [0.10.1] - 2025-10-03
### Fixed
- Record renaming was not working fine in all cases.

## [0.10.0] - 2025-10-03
### Added
- New rename option for fields and records (button and menu option).

## [0.9.1] - 2025-10-03
### Fixed
- The extension no longer validates whether a constant fits on the screen. Constants that don’t fit can now be viewed by resizing the window.

## [0.9.0] - 2025-09-28
### Added
- Ability to remove a constant or field attribute from the DDS.

## [0.8.0] - 2025-09-21
### Added
- Ability to remove a constant or a field from the DDS.

## [0.7.3] - 2025-09-20
### Fixed
- Corrected navigation when clicking on the attributes.

## [0.7.2] - 2025-09-20
### Fixed
- Issue inserting keyword WSFLRRN in subfile records.
- "Buttons" cannot be inserted in records with SFL keyword.

## [0.7.1] - 2025-09-19
### Refactored
- Internal refactoring and code cleanup.
### Fixed
- 3-digit rows/columns were not being parsed correctly.
### Changed
- Improved subfile record creation (both regular and window subfiles):
  - Every subfile is created with a control record (header), and the subfile record (detail).
  - The control record is created with: SFLSIZ, SFLPAG, OVERLAY, RTNCSRLOC, SFLCSRRRN, SFLDSP, SFLDSPCTL,
    SFLCLR and SFLEND. SFLDSP, SFLDSPCTL, SLFEND with N80 indicator, and SFLCLR with 80 indicator.
    Also some hidden fields are added: NRR, NBR, WSRECNAM, WSFLDNAM, and WSFLRRN.
    (all this will be configurable in future versions).

## [0.7.0] - 2025-09-14
### Added
- Ability to copy a Field/Constant to a different record or to a different position within the same record.  
  If copying a field, you must provide a new name if one with the same name already exists in the destination record.
### Fixed
- Fixed an issue when sorting items in a record that had hidden fields. These fields now appear first in the sort order.

## [0.6.2] - 2025-09-10
### Fixed
- Fixing resizing again.

## [0.6.1] - 2025-09-09
### Fixed
- Internal fixes. Refactoring.
- The resizing function was not working correctly.

## [0.6.0] - 2025-09-08
### Added
- New feature: Sort elements function for sorting constants/fields in a record by row, column or row/column, ascending or descending.
### Fixed
- You can add a new record from the "File" node, or from the "Records" node.

## [0.5.1] - 2025-09-08
### Fixed
- Field size validation is fixed when editing fields.

## [0.5.0] - 2025-09-06
### Added
- The extension can be launched from a separate icon in the activity bar.
- The extension remembers the last opened DDS display file source and allows you to use other extensions simultaneously (for example, you can use IBM i Renderer without losing the DDS structure on the screen).
### Fixed
- Problems adding a new field.

## [0.4.3] - 2025-09-04
### Fixed
- Now only the field length is requested when the type requires it.

## [0.4.2] - 2025-09-02
### Fixed
- Internal changes.

## [0.4.1] - 2025-08-31
### Fixed
- The WDWTITLE opcode was not split properly if the line exceeded column 80.

## [0.4.0] - 2025-08-30
### Added
- Possibility of window resizing.

## [0.3.4] - 2025-08-30
### Fixed
- If the field has no attributes, the first attribute is set on the same line in the DDS.
- If the field has no attributes, the first color is set on the same line in the DDS.
- If the field has no attributes, the first editing keyword is set on the same line in the DDS.
- The calculation of the position of the "buttons" in "add-buttons" has been modified.
- The function "isAttributeLine" has been improved.

## [0.3.3] - 2025-08-28
### Fixed
- Internal parser bug fixes.

## [0.3.2] - 2025-08-26
### Fixed
- SFL field column/rows bad configured.

## [0.3.1] - 2025-08-25
### Fixed
- WDWTITLE command fix.

## [0.3.0] - 2025-08-24
### Added
- Add fields in relative position to another field/constant on screen.

## [0.2.1] - 2025-08-23
### Added
- Fill constants with characters.

## [0.2.0] - 2025-08-23
### Added
- Add constants in relative position to another on screen.

## [0.1.1] - 2025-08-22
### Fixed
- When creating a new window record, it's not positioned in the correct row. It moves up two positions.
- When creating "buttons," in a window, the starting position should be 1. In records, it should be 2. 

## [0.1.0] - 2025-08-21
### Added
- Add / Modify / Remove indicators on constants/fields.
- Add / Modify / Remove indicators on constants/fields attributes.

## [0.0.1] - 2025-08-19
### Added
- Initial release of **DSPF-edit** (Preview).
- Visual schema explorer for DDS display files.
- Navigation between DDS file, records, fields and constants.
- Context menu actions:
  - Create/edit constants and fields.
  - Copy/delete records.
  - Apply colors, attributes, and indicators.
  - Add command keys and validity checks.
  - Add error messages.
- Support for display size and positioning of elements.
