---
title: Multiple Display Sizes
description: Working with files that declare more than one DSPSIZ format (e.g. *DS3/*DS4), resolved side by side.
---

A display file's `DSPSIZ` can declare more than one screen format at once (e.g. `*DS3 *DS4`), so the same file adapts to different terminal sizes. DSPF-edit resolves and lets you work with every declared format.

## Choosing the display sizes

Right-click the **File** node in the [Schema Tree](/dspf-edit/guides/schema-tree/) and choose **Display Sizes...**. It lists both standard sizes, 24x80 (`*DS3`) and 27x132 (`*DS4`), like STRSDA's display size screen: check the ones the file declares, and use the arrows on each row to change their order. The first checked size is the **primary** one.

![Choosing the display sizes a file supports](/dspf-edit/screenshots/ui-display-size.png)

**Which size is primary matters when the program runs.** A display that can show both sizes shows the file in its primary size: a 27x132 session shows a file declared `DSPSIZ(24 80 *DS3 27 132 *DS4)` in 24x80, so windows and fields are where they are on `*DS3`, not on `*DS4`. The secondary size is only used on displays that can't show the primary one. Put first the size of the displays the file will run on.

From the same window you can:

- **Add a size**: check it. Everything keeps its place, and you can then move windows, `SFLPAG`/`SFLSIZ` and so on for each size from the preview.
- **Change the primary size**: move the other one up. Keywords with a line for each size keep their values: the line without a condition (which belongs to the primary size) gets the condition of the old primary, so both lines name their size, as STRSDA writes them:
  ```
       A  *DS3                                WINDOW(4 10 15 40)
       A  *DS4                                WINDOW(10 87 15 40)
  ```
- **Remove a size**: uncheck it. The lines for that size are deleted, and fields or constants shown only on it go with their keywords. Where the size that stays had its own line (`*DS4 WINDOW(10 87 15 40)`), it takes the place of the line without a condition and loses its condition. The lines to delete are listed first, to confirm.

All of it is undone at once.

Not supported yet: a field or constant with its own position for the other size, on a line of its own below it (`*DS4` with only a line and position). With one of those in the file, removing a size or changing the primary one does nothing and says so.

## Switching which format is previewed

The [Screen Preview](/dspf-edit/guides/screen-preview/) toolbar has a display-format selector. Window positions/sizes and conditioned elements are resolved specifically for the selected format.

## Editing per-format

When a record declares more than one display size:

- Dragging, resizing, or centering a window in the preview only affects the size currently being previewed.
- Adjusting a subfile's `SFLPAG`/`SFLSIZ` only affects the size currently being previewed.
- **Change Window Title** from the tree targets the size currently being worked on.
- **Change Window Size** resizes every declared display size together, keeping the record consistent across formats.
- Commands run from the tree that depend on the size, such as **Add Buttons**, **Center** or **Change Window Title**, use the size selected in the Screen Preview when it's open. They only ask which size to use when the preview is closed.

## How the source is written

In DDS, a keyword with no display size condition belongs to the **primary** size, the first one in `DSPSIZ`.

For example, moving a window while previewing `*DS4` in a file with `DSPSIZ(24 80 *DS3 27 132 *DS4)` leaves one line for each size, the primary one first:

```
     A                                      WINDOW(13 16 9 50)
     A  *DS4                                WINDOW(13 19 9 50)
```

The unconditioned line keeps the `*DS3` window unchanged, and the `*DS4` line holds the new position. When the `WINDOW` is on the record's own line (`R WIN01   WINDOW(8 20 6 36)`), the record line keeps it for `*DS3` and the `*DS4` one goes on a line of its own below.

## What persists across formats

The **Indicators** simulation toggle and the selected display format both persist when switching which *record* is being previewed in the same panel — you don't need to reselect them each time.
