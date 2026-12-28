---
title: Subfiles
description: Previewing SFL/SFLCTL records, their paired header/detail record, horizontal subfiles, subfile messages, changing a subfile's settings, and adding a commands record.
---

Subfile (`SFL`/`SFLCTL`) records are recognized and rendered specially in the [Screen Preview](/dspf-edit/guides/screen-preview/).

![A subfile preview with header and detail rows](/dspf-edit/screenshots/captura9.png)

## Creating a subfile

**New Record** creates the subfile record and its control record, asking for the control record's name, `SFLSIZ` and `SFLPAG`. The other keywords, indicators and hidden fields of the control record are set in the **⚙ Configuration** panel. See [New subfile records](/dspf-edit/guides/configuration/#new-subfile-records).

## Subfile settings

**Subfile Settings...** lists the subfile keywords and the hidden fields of a subfile control record (`SFLCTL`), each one checked if the record has it. Right-click the record in the tree, or use **⋮ Actions** in its preview with nothing selected.

![The Subfile Settings list of a subfile control record](/dspf-edit/screenshots/ui-subfile-settings.png)

- **Check** a keyword to add it, with the values and the indicator its row shows. They start from the ones set for [new subfile records](/dspf-edit/guides/configuration/#new-subfile-records). **Uncheck** it to take it out of the source.
- The **pencil** at the end of a row changes its values, one after another: `Enter` keeps the current one.
- **Hidden fields** has the ones that are for your program, such as `NRR` and `NBR`. The pencil renames them, and unchecking one removes it. To add one or change its size, use [Hidden Fields...](/dspf-edit/guides/fields/#hidden-fields).
- Nothing is written until you press `Enter` or **OK**, which makes all the changes at once: one undo takes them all back. `Escape` leaves the source as it was.
- In a file with [two display sizes](/dspf-edit/guides/display-sizes/), `SFLSIZ` and `SFLPAG` are those of the size selected in the [Screen Preview](/dspf-edit/guides/screen-preview/), which the title of the list says. Changing them leaves the other size as it was: if both sizes shared the line, each one gets its own. For the other size, select it in the preview and open the list again. Without a preview, it asks which size to use.
- `SFLSIZ`, `SFLPAG` and `SFLDSP` can be changed but not unchecked, as a subfile needs them.
- A new name for a keyword's field renames the field, also in the other keywords that use it. Adding a keyword creates its hidden fields, if the record doesn't have them.
- `SFLDROP` and `SFLFOLD` must use the same key: changing one's key changes the other's too.
- `SFLRCDNBR` can go on a field the record already has, if it's `S`, of up to 4 digits and with no decimals, or on a new one. Unchecking that field also unchecks `SFLRCDNBR`. To move it from one existing field to another, use **Subfile Record Number**.
- Taking out `RTNCSRLOC` or `SFLCSRRRN` asks whether to delete the hidden fields that are left unused, since your program may still use them.
- A keyword with a lock can only be changed in the source, and the list says why: one with several indicators, one written more than once, one other than `SFLSIZ` or `SFLPAG` that depends on the display size, or an `SFLSIZ` set by the program in a field.

## Subfile page rows

The preview shows all `SFLPAG` rows for the subfile (in several columns for a [horizontal subfile](#subfile-columns-sfllin)), and pairs the subfile detail record with its `SFLCTL` header record so both preview together as they'd actually appear on screen. The other half appears checked and locked in the [Overlay](/dspf-edit/guides/screen-preview/#overlay) list, and checking a subfile record as an overlay brings its other half too.

![A subfile control record with its 14 detail rows (Page rows in the toolbar) and a footer overlaid](/dspf-edit/screenshots/preview-subfile.png)

To preview one half without the other (for example, a header with a "no records" format instead of its detail rows), turn off **Show a subfile's detail and control records together** in the **⚙ Configuration** panel — see [Configuration](/dspf-edit/guides/configuration/#preview-overlay).

## Jumping between header and detail

Double-click anywhere on the dimmed counterpart — the header while previewing the detail record, or vice versa — to switch the preview to it. See [Overlay](/dspf-edit/guides/screen-preview/#overlay).

## Dragging detail rows

Detail rows can't be dragged up over the header record's own content, keeping the preview physically consistent with how the subfile actually renders. The same boundary applies when adding a new field or constant to the detail record — whether by clicking in the preview or via the tree's **Add field**/**Add constant** — so it can't be placed on top of the header either.

## Above or below the subfile

A subfile control record's fields and constants must be all above its subfile or all below it, never on both sides, even with free lines in between: CRTDSPF rejects it with `CPD7812` ("Subfile control record overlaps subfile record"). In the preview, they can't be dragged, added or pasted onto the subfile's lines or onto the other side of them from the rest of the record. Function keys below a subfile whose control record has a header above go in a record of their own, with `OVERLAY` — see [Adding a commands record](#adding-a-commands-record). A control record already on both sides is shown as an error in the **Problems** panel, and its elements can be moved to one side in the preview to fix it.

## Fold and truncate (SFLDROP/SFLFOLD)

When the `SFLCTL` record declares `SFLDROP(CAnn|CFnn)` or `SFLFOLD(CAnn|CFnn)` — the key that lets the workstation user switch a multi-line subfile record between a compact, one-line-per-record "truncated" form and its full "folded" form — that key shows in the preview's function-key legend on its own, after a `|` separator, in blue. Filled blue means the subfile is currently folded; outlined means truncated.

- **Previewing the `SFLCTL` header record**: the key is clickable and simulates the real 5250 toggle. It starts in whichever state the DDS keyword declares — truncated for `SFLDROP`, folded for `SFLFOLD` (folded wins if both are coded on the same key, per the DDS reference) — and switches on click. While truncated, the subfile shows proportionally more page rows than `SFLPAG`, since each record only takes one line instead of several — matching how DDS itself describes the truncated form.
- **Previewing the subfile detail record itself**: always shown fully folded, so every field and constant stays visible and editable at a glance. The key shows disabled here — toggling the detail's own preview to truncated would hide most of its fields, which isn't useful while actively editing it.

To see the truncated form or try the toggle, preview the header record rather than the detail record.

The key isn't offered when `SFLPAG` equals `SFLSIZ` for the display size being previewed: the system doesn't page such a subfile itself, and ignores `SFLDROP`/`SFLFOLD`.

### SFLPAG equal to SFLSIZ

CRTDSPF rejects `SFLDROP` and `SFLFOLD` on a subfile where `SFLPAG` equals `SFLSIZ` (`CPF7885`). DSPF-edit underlines the keyword as an error, also listed in the **Problems** panel, with two **Quick Fixes** (`Ctrl+.`/`Cmd+.`, or the light bulb):

- **Make SFLSIZ one more than SFLPAG**: the usual choice, and what the preview's `SFLPAG` buttons keep. The number keeps its digits, so `SFLSIZ(0010)` becomes `SFLSIZ(0011)`.
- **Remove SFLDROP** (or `SFLFOLD`): the whole line when nothing else is coded on it.

With several display sizes, each size is checked with its own `SFLPAG`/`SFLSIZ`, and the keyword is only flagged when they're equal on every size: equal on only one compiles cleanly, and the keyword is just ignored on that size.

### Assigning SFLDROP/SFLFOLD

Right-click a `SFLCTL` record and choose **Subfile Drop/Fold** for a summary menu listing `SFLDROP` and `SFLFOLD`, each showing its current command key (and any conditioning indicator) or "(not set)" — same menu style as [Editing Keywords](/dspf-edit/guides/fields/#editing-keywords). Pick a row (or its change button) to assign it to a `CAnn`/`CFnn` key, optionally conditioned by an indicator, or use its own remove button to take it off entirely.

![Setting SFLDROP or SFLFOLD on a subfile control record](/dspf-edit/screenshots/ui-subfile-fold.png)

## Subfile columns (SFLLIN)

`SFLLIN(spaces)` on the `SFLCTL` record makes it a horizontal subfile: its records are shown in several columns, `spaces` positions apart (attribute bytes included). They fill each column top to bottom before going on to the next one:

```
REC1     REC3
REC2     REC4
```

The preview lays them out the same way. As many records fit side by side as the display (or the window) width allows, and `SFLPAG` is rounded up to fill the last line, as the DDS reference describes: with `SFLPAG(0013)` and three records per line, 15 records are shown. A record too wide for a second column stays in a single column. With several display sizes, each size uses its own `SFLLIN`.

Right-click a `SFLCTL` record and choose **Subfile Columns** to add `SFLLIN`, giving the spaces between columns (5 by default). It's written with four digits, `SFLLIN(0005)`, like `SFLPAG` and `SFLSIZ`. On a record that already has it, the same command changes the spaces or removes it, showing the subfile in a single column again. When there's one `SFLLIN` per display size, each one is listed with its size.

It isn't offered on a message subfile, or when a field of the subfile record has `SFLCSRPRG`: the DDS reference doesn't allow `SFLLIN` there. Option indicators aren't valid on `SFLLIN` either, so it doesn't ask for any.

## Subfile messages (SFLMSG)

Right-click a `SFLCTL` record and choose **Subfile Messages** to manage its `SFLMSG` keywords: the messages the program shows on the message line by setting their indicators on an output to the control record, for an error it found in the subfile. Unlike `ERRMSG`, the program itself positions the cursor and reverses the image of the fields in error. `SFLDSP` must be in effect for them to show.

The window works like [Error messages](/dspf-edit/guides/fields/#error-messages) on a field: one row per message, with the indicators that show it and its response indicator. Select a row (or its ✏️ button) to change the text, use the indicators button to change its indicators, and the 🗑️ buttons to remove one or all of them. **Add subfile message...** asks for the text, the response indicator (usually the same indicator that shows it; DDS turns it off once the message is shown) and the indicators that show it. It isn't added without indicators, since it would show on every output of the record. The keyword is written after the record's other keywords, before its first field:

```
     A  40                                  SFLMSG('Option not valid' 40)
```

A record can have several; when more than one is selected, the first one shows.

## Subfile end (SFLEND)

![Changing how the subfile end shows, or its indicators](/dspf-edit/screenshots/ui-subfile-end.png)

Right-click a `SFLCTL` record and choose **Subfile End** to manage `SFLEND`, which shows the user that there are more records:

- **`*PLUS`**: a plus sign (`+`) at the bottom right of the subfile.
- **`*MORE`**: `More...` below the subfile, or `Bottom` on its last page. It takes one more line.
- **`*SCRBAR`**: a scroll bar on the last 3 columns of the subfile. It then asks what displays without graphics show instead: the scroll bar too (the default), `*PLUS` or `*MORE`.

The DDS reference requires an option indicator on `SFLEND`, so it asks for one after the type and doesn't add the keyword without it, for example `N80 SFLEND(*MORE)`. On a record that already has `SFLEND`, the same command changes how it shows (keeping its indicators), changes its indicators, or removes it. Changing its indicators never leaves it with none: when it has a single condition, that condition has no 🗑️ button, there's no **Remove all**, and removing its last indicator is refused. To take its indicators off, remove the keyword.

## Cursor and record number (SFLCSRRRN, SFLRCDNBR)

These two usually go with `RTNCSRLOC` in the `SFLCTL` record, all with hidden fields right after the record's keywords:

```
     A                                      RTNCSRLOC(&WSNOMREG &WSNOMCAM)
     A                                      SFLCSRRRN(&WSCURSOR01)
     A            WSNOMREG      10A  H
     A            WSNOMCAM      10A  H
     A            WSCURSOR01     5S 0H
     A            NBR01W         4S 0H      SFLRCDNBR(CURSOR)
```

- **`SFLCSRRRN`** returns the relative record number of the subfile record the cursor is on. It's managed from **Return Cursor Location**, whose menu on a `SFLCTL` record has a third row, **Subfile record the cursor is on**, along with `RTNCSRLOC` — see [Return Cursor Location](/dspf-edit/guides/records/#return-cursor-location). Its field (`5S 0 H`) is created, renamed or deleted along with the keyword.
- **`SFLRCDNBR`** goes on a field: the page shown is the one with the record whose relative record number is in that field. Right-click a `SFLCTL` record and choose **Subfile Record Number**:
  - To add it, give the field's name and pick the options: none, `CURSOR` (the cursor goes on that record), `*TOP` (that record is shown first on the page), or both. A name no field has yet creates a hidden `4S 0` field with the keyword on its line. An existing field must be signed numeric (`S`), up to 4 digits, with no decimals, used as output, both or hidden, and without `SFLROLVAL`.
  - On a record that already has it, **Change options...** changes the options, **Change field...** renames its field (with a name no field has) or moves the keyword to another field, and **Remove** takes it off. A hidden field left without it can then be deleted; it asks first.

## Adding a commands record

Right-click a `SFLCTL` record and choose **Add Commands Record** to create a new, empty record right after it for the subfile's function-key legend (e.g. "F3=Exit", "F12=Cancel") — conventionally kept separate from the `SFLCTL` itself.

If the `SFLCTL` declares its own window directly (`WINDOW(startRow startCol rows cols)`), that window — along with its `WDWTITLE()`/`WDWBORDER()` — is moved onto the new record, and the `SFLCTL` is left with a `WINDOW(newRecordName)` reference, since only the record that owns the window actually renders those keywords. See [Add Commands Record](/dspf-edit/guides/records/#add-commands-record) and [Windows](/dspf-edit/guides/windows/#shared-windows).

After the record is created, use **Add Constant** (or **Add Buttons**) on it to add the function-key texts.

## Subfile messages

A `SFLCTL` record's `SFLMSG('text' indicator)` is shown on the preview's message line when its indicator is toggled on in the [Indicators](/dspf-edit/guides/indicators/) simulation, the same way a field or record's `ERRMSG()` is — see [Error messages](/dspf-edit/guides/fields/#error-messages). Per the DDS reference, an active `ERRMSG()` always takes priority over `SFLMSG()`, and `SFLMSG()` only takes effect while `SFLDSP` is itself in effect.

## Multiple display sizes

A subfile's `SFLPAG`/`SFLSIZ` (and `SFLLIN`) can differ per `DSPSIZ` format. When previewing a file with more than one format, adjusting a subfile's page size only affects the format currently selected in the preview. See [Multiple Display Sizes](/dspf-edit/guides/display-sizes/).
