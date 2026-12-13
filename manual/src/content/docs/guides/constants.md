---
title: Constants
description: Adding, editing, positioning, conditioning, and styling constants.
---

Constants are shown under their record in the [Schema Tree](/dspf-edit/guides/schema-tree/), listing text, position (row/column), indicators, and attributes.

## Add a constant

Right-click a record and choose **New Constant**, or click **+ Constant** in the [Screen Preview](/dspf-edit/guides/screen-preview/) toolbar and click a point on the screen to place it there.

![Adding a constant to a record](/dspf-edit/screenshots/ui-add-constant.png)

## Edit / Remove

- **Edit Constant** — change the constant's text.
- **Remove constant** — delete it from the record.

![Changing the text of a constant](/dspf-edit/screenshots/ui-edit-constant.png)

To copy constants, select them in the [Screen Preview](/dspf-edit/guides/screen-preview/#copying-and-pasting-elements) and use **Copy** and **Paste** in **⋮ Actions**.

## Position

- **Change Position** — move it to an absolute row/column, or position it relative to an existing constant or field.
- **Center** — center it horizontally on the screen.
- You can also drag a constant directly in the [Screen Preview](/dspf-edit/guides/screen-preview/).

## Fill constant

**Fill Constant** repeats a character across a run of positions — useful for separator lines and underscores.

## Colors and attributes

**Colors** and **Attributes** apply `DSPATR`-style color/attribute keywords to the constant. See [Colors and Attributes](/dspf-edit/guides/colors-attributes/).

## Indicators

**Add / Remove / Change indicators** conditions the constant's visibility, including more than 3 ANDed indicators (up to DDS's limit of 9, spilling onto continuation lines automatically) and OR'd conditions — add/remove whole OR'd groups, or edit indicators within one. See [Indicators and Conditions](/dspf-edit/guides/indicators/).
