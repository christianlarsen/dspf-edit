/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.preview.js
*/

// Record preview webview script. Loaded by RecordPreviewPanel.getHtml() (dspf-edit.record-preview-panel.ts),
// which defines PREVIEW_BG (the background color) before this file runs.
/* global acquireVsCodeApi, PREVIEW_BG */

const vscode = acquireVsCodeApi();
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const info = document.getElementById('info');
const notice = document.getElementById('notice');
const focusModeBtn = document.getElementById('focusModeBtn');
const configBtn = document.getElementById('configBtn');
const pendingRefsIcon = document.getElementById('pendingRefsIcon');
const formatBar = document.getElementById('formatBar');
const formatSelect = document.getElementById('formatSelect');
const toolbar = document.getElementById('toolbar');
const overlayBtn = document.getElementById('overlayBtn');
const overlayPopup = document.getElementById('overlayPopup');
const overlaySearch = document.getElementById('overlaySearch');
const overlayList = document.getElementById('overlayList');
const indicatorBar = document.getElementById('indicatorBar');
const indicatorsToggle = document.getElementById('indicatorsToggle');
const indicatorList = document.getElementById('indicatorList');
const indicatorMenuBtn = document.getElementById('indicatorMenuBtn');
indicatorMenuBtn.addEventListener('click', () => vscode.postMessage({ type: 'indicatorMenu' }));
const functionKeyList = document.getElementById('functionKeyList');
const sflpagBar = document.getElementById('sflpagBar');
const sflpagMinusBtn = document.getElementById('sflpagMinusBtn');
const sflpagPlusBtn = document.getElementById('sflpagPlusBtn');
const sflpagValue = document.getElementById('sflpagValue');
const addConstantBtn = document.getElementById('addConstantBtn');
const addFieldBtn = document.getElementById('addFieldBtn');
const menuCommandsBtn = document.getElementById('menuCommandsBtn');
menuCommandsBtn.style.display = 'none';
menuCommandsBtn.addEventListener('click', () => vscode.postMessage({ type: 'openMenuCommands' }));
const compileMenuBtn = document.getElementById('compileMenuBtn');
compileMenuBtn.style.display = 'none';
compileMenuBtn.addEventListener('click', () => vscode.postMessage({ type: 'compileMenu' }));
const menuBar = document.getElementById('menuBar');
const menuCmdLinSelect = document.getElementById('menuCmdLinSelect');
// On a menu, the last row its own text can go on (see drawMenuReservedArea); null otherwise
let menuTextLastRow = null;
const menuKeysToggle = document.getElementById('menuKeysToggle');
const gridDotsBtn = document.getElementById('gridDotsBtn');
const areaSelectBtn = document.getElementById('areaSelectBtn');
const hiddenBtn = document.getElementById('hiddenBtn');
const selectionLabel = document.getElementById('selectionLabel');
const selectionCenterBtn = document.getElementById('selectionCenterBtn');
const selectionMenuBtn = document.getElementById('selectionMenuBtn');

const CHAR_W = 9;
const CHAR_H = 18;
const BLINK_INTERVAL_MS = 600;
const HANDLE_SIZE = 8;
const MENU_ICON_SIZE = 16;

// A resize handle (window corner, field right edge) is a small triangle rather than a solid
// square — filling only the lower-right half of its own HANDLE_SIZE box, its outer corner
// sitting exactly in the corner being dragged.
function drawResizeHandleTriangle(boxX, boxY) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(boxX + HANDLE_SIZE, boxY);
    ctx.lineTo(boxX, boxY + HANDLE_SIZE);
    ctx.lineTo(boxX + HANDLE_SIZE, boxY + HANDLE_SIZE);
    ctx.closePath();
    ctx.fill();
}

// Mirror image of drawResizeHandleTriangle, for a constant's left-edge handle — fills the
// lower-left half of its box instead, so its outer corner sits at the box's bottom-left.
function drawResizeHandleTriangleLeft(boxX, boxY) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(boxX, boxY);
    ctx.lineTo(boxX + HANDLE_SIZE, boxY + HANDLE_SIZE);
    ctx.lineTo(boxX, boxY + HANDLE_SIZE);
    ctx.closePath();
    ctx.fill();
}

// Mirrors WINDOW_BORDER_* on the host: content sits 1 row inside the border top/bottom, and
// 2 columns inside the border left/right (verified against real STRSDA output).
const WINDOW_BORDER_TOP = 1;
const WINDOW_BORDER_BOTTOM = 1;
const WINDOW_BORDER_LEFT = 2;
const WINDOW_BORDER_RIGHT = 2;

let currentItems = [];
// Fields/constants hidden by their indicators right now (see PreviewItem.hiddenReason): never
// part of currentItems. Drawn as ghosts while "Hidden" is on, and only then can they be clicked,
// selected, dragged and edited (see selectableItems), but never picked up by "Area".
let currentHiddenItems = [];
let currentBackgroundItems = [];
let currentSize = null;
let currentWindowFrame = null;
let currentOuterFrame = null;
let currentWindowTitles = [];
let currentWindowBorder = null;
let currentErrorMessage = null;
let currentErrorMessageFrame = null;
let currentTitleRects = [];
let currentMenuIconRect = null;
let currentCenterIconRect = null;
let windowHovered = false;
let maxSize = null;
let minDetailRow = null;
// Where the record's own elements can't go: a window's message line, a control record's subfile
// and the other side of it (see placementRefusal on the host). Null until the first render.
let placementLimits = null;
let blinkOn = true;
let dragState = null;
let resizeState = null;
let moveWindowState = null;
let elementResizeState = null;
let currentElementHandleRect = null;
let currentElementHandleRectLeft = null;
let selectedLineIndices = new Set();
// True while previewing a menu image, which has no record actions
let isMenuImage = false;
// True when there are copied elements to paste (see "Copy"/"Paste" in Actions)
let canPaste = false;
// Set by a Ctrl+click toggle (see the canvas 'mousedown' handler), cleared by the next mousedown.
let suppressNextContextMenu = false;
let currentRecordName = null;
let placingKind = null; // null | 'constant' | 'field' | 'paste'
// While pasting: how many elements are being placed (for the canvas tooltip), what they take on
// the screen from the group's top-left corner ({ row, col, width }, from 0), and the cell under
// the cursor, where that corner would go.
let pasteCount = 0;
let pasteSpans = [];
let pasteHover = null;
let showGridDots = false;
let areaSelectMode = false;
let showHidden = false;
// Rectangle ("marquee") selection in progress: the anchor cell, the cell under the cursor, and
// the selection it started from — kept so a Ctrl/Cmd marquee adds to it, and Escape restores it.
let marqueeState = null;

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

// What a click can land on: the elements on the screen, then, while "Hidden" is on, the ones
// hidden by their indicators. In that order, so where a ghost shares cells with an element on
// the screen, the click always picks the one on the screen; the ghost is reached by moving that
// one out of the way.
function selectableItems() {
    return showHidden ? currentItems.concat(currentHiddenItems) : currentItems;
}

function resolveItemRowCol(item, moveDelta) {
    const dragged = dragState && dragState.items.find(d => d.item === item);
    let row = dragged ? dragged.startRow + dragState.rowDelta : item.row;
    let col = dragged ? dragged.startCol + dragState.colDelta : item.col;

    // A "sameWindow" background item (the other half of an SFL/SFLCTL pair, sharing this exact
    // window) must move along with the window being dragged, same as the foreground record's
    // own items — only a genuinely different background record (a different window, or none at
    // all) stays put.
    if (moveDelta && (!item.isBackground || item.sameWindow)) {
        row += moveDelta.row;
        col += moveDelta.col;
    }

    return { row, col };
}

// An element that isn't on the screen right now (DSPATR(ND), or hidden by its indicators), drawn
// only while "Hidden" is on: a dotted outline with its text faded way down. Where it shares
// cells with an element that *is* visible (typically the 61/N61 alternate at the same spot),
// only the outline is drawn, so the visible one's text stays readable.
function drawGhost(item, fontFamily, moveDelta) {
    const { row, col } = resolveItemRowCol(item, moveDelta);
    const width = Math.max(item.length, item.text.length, 1);
    const x = (col - 1) * CHAR_W;
    const y = (row - 1) * CHAR_H;
    const w = width * CHAR_W;

    const overlapsVisible = currentItems.some(other => {
        if (other === item || other.nonDisplay) {
            return false;
        }
        const otherPos = resolveItemRowCol(other, moveDelta);
        const otherWidth = Math.max(other.length, other.text.length, 1);
        return otherPos.row === row && otherPos.col < col + width && otherPos.col + otherWidth > col;
    });

    ctx.save();
    if (!overlapsVisible) {
        ctx.globalAlpha = 0.35;
        ctx.font = (CHAR_H - 4) + 'px ' + fontFamily;
        ctx.fillStyle = item.color;
        const text = item.text.length > item.length ? item.text.substring(0, item.length) : item.text;
        ctx.textAlign = 'center';
        for (let i = 0; i < text.length; i++) {
            ctx.fillText(text[i], x + i * CHAR_W + CHAR_W / 2, y + CHAR_H / 2);
        }
        ctx.textAlign = 'start';
    }
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#9a9a9a';
    ctx.setLineDash([1, 2]);
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, CHAR_H - 1);
    ctx.restore();

    // A ghost can be clicked (see findItemAt), so it keeps its selection box.
    if (selectedLineIndices.has(item.lineIndex)) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.strokeRect(x - 1.5, y - 1.5, w + 2, CHAR_H + 2);
        ctx.restore();
    }
}

function drawItem(item, fontFamily, moveDelta) {
    if (item.nonDisplay) {
        if (showHidden && !item.isBackground) {
            drawGhost(item, fontFamily, moveDelta);
        }
        return;
    }
    if (item.blink && !blinkOn) {
        return;
    }

    const isSelected = selectedLineIndices.has(item.lineIndex);
    const { row, col } = resolveItemRowCol(item, moveDelta);
    const isDragged = Boolean(item.isBeingResized || (dragState && dragState.items.some(d => d.item === item)));

    const x = (col - 1) * CHAR_W;
    const y = (row - 1) * CHAR_H;
    const w = Math.max(item.length, item.text.length, 1) * CHAR_W;

    ctx.font = (item.highIntensity ? 'bold ' : '') + (CHAR_H - 4) + 'px ' + fontFamily;

    if (item.reverseImage) {
        ctx.fillStyle = item.color;
        ctx.fillRect(x, y, w, CHAR_H);
        ctx.fillStyle = PREVIEW_BG;
    } else {
        ctx.fillStyle = item.color;
    }

    // Drawn one character at a time, centered in its own CHAR_W-wide cell — same cx formula
    // grid dots use — rather than a single fillText call left-padded by a flat 2px. Both fixes
    // the drift a whole-string fillText has from the font's own glyph advance width over a
    // long enough string, and keeps each character's visual center aligned with a grid dot's,
    // instead of a fixed left pad making wider glyphs (e.g. bold capitals) look shifted right
    // of where a dot in the same cell sits.
    const text = item.text.length > item.length ? item.text.substring(0, item.length) : item.text;
    ctx.textAlign = 'center';
    for (let i = 0; i < text.length; i++) {
        ctx.fillText(text[i], x + i * CHAR_W + CHAR_W / 2, y + CHAR_H / 2);
    }
    ctx.textAlign = 'start';

    if (item.underline || item.hasDefaultUnderline) {
        ctx.strokeStyle = item.reverseImage ? PREVIEW_BG : item.color;
        ctx.beginPath();
        ctx.moveTo(x, y + CHAR_H - 2.5);
        ctx.lineTo(x + w, y + CHAR_H - 2.5);
        ctx.stroke();
    }

    if (item.isReferenced) {
        ctx.save();
        ctx.strokeStyle = item.color;
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, CHAR_H - 1);
        ctx.restore();
    }

    if (item.columnSeparator) {
        ctx.strokeStyle = item.color;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y);
        ctx.lineTo(x + 0.5, y + CHAR_H);
        ctx.moveTo(x + w - 0.5, y);
        ctx.lineTo(x + w - 0.5, y + CHAR_H);
        ctx.stroke();
    }

    if (isSelected) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.setLineDash(isDragged ? [3, 2] : []);
        ctx.strokeRect(x - 1.5, y - 1.5, w + 2, CHAR_H + 2);
        ctx.restore();
    }
}

function drawGridDots(size, items, backgroundItems, moveDelta, outerFrame, windowFrame) {
    if (!showGridDots) {
        return;
    }

    // A "behind" background item covered by the window's own opaque frame fill (see the
    // fillRect over currentOuterFrame in draw()) is invisible there, so it must not blank out
    // a grid dot in that cell; outside the frame (or for "sameWindow" items, which are drawn
    // after the fill and do show through) it's still visibly occupying its cell.
    const isCoveredByFrame = (row, col) => {
        if (!outerFrame) {
            return false;
        }
        return row >= outerFrame.row && row < outerFrame.row + outerFrame.rows &&
            col >= outerFrame.col && col < outerFrame.col + outerFrame.cols;
    };

    // Cells where a field/constant could never actually go: the border itself (the outer frame
    // minus the content rect it wraps). windowFrame.col/.row already mark the first *writable*
    // content cell (WINDOW_BORDER_LEFT/TOP bake in the border inset — confirmed against real
    // STRSDA — so there's no separate column/row inside windowFrame left to exclude here.
    const isUnwritableCell = (row, col) => {
        if (!outerFrame || !isCoveredByFrame(row, col)) {
            return false;
        }
        if (!windowFrame) {
            return true;
        }
        const insideContent = row >= windowFrame.row && row < windowFrame.row + windowFrame.rows &&
            col >= windowFrame.col && col < windowFrame.col + windowFrame.cols;
        return !insideContent;
    };

    const occupied = new Set();
    const markOccupied = (item, respectFrameCover) => {
        if (item.nonDisplay || (item.blink && !blinkOn)) {
            return;
        }
        const { row, col } = resolveItemRowCol(item, moveDelta);
        const w = Math.max(item.length, item.text.length, 1);
        for (let c = 0; c < w; c++) {
            const cellCol = col + c;
            if (respectFrameCover && isCoveredByFrame(row, cellCol)) {
                continue;
            }
            occupied.add(row + ',' + cellCol);
        }
    };
    items.forEach(item => markOccupied(item, false));
    (backgroundItems || []).forEach(item => markOccupied(item, !item.sameWindow));

    // Drawn as an actual circle rather than the '⋅' glyph: a font's glyph bearing/advance box
    // isn't necessarily centered on the character it draws, which visibly threw the dot off
    // to one side of its cell; an arc is centered on (cx, cy) exactly, by construction.
    const DOT_RADIUS = 1.3;
    ctx.save();
    ctx.fillStyle = '#008800';
    for (let row = 1; row <= size.rows; row++) {
        for (let col = 1; col <= size.cols; col++) {
            if (occupied.has(row + ',' + col) || isUnwritableCell(row, col)) {
                continue;
            }
            const cx = (col - 1) * CHAR_W + CHAR_W / 2;
            const cy = (row - 1) * CHAR_H + CHAR_H / 2;
            ctx.beginPath();
            ctx.arc(cx, cy, DOT_RADIUS, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

// On a menu: the rows the created menu keeps for itself (its command line, function keys and
// messages; row 21 only for the "Selection or command" prompt) and row 1, column 1, hatched,
// since the menu's own text can't go there.
function hatch(x, y, w, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = 'rgba(128, 128, 128, 0.08)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(128, 128, 128, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let d = -h; d < w; d += 8) {
        ctx.moveTo(x + d, y + h);
        ctx.lineTo(x + d + h, y);
    }
    ctx.stroke();
    ctx.restore();
}

// A window's message line, its last line unless WINDOW has *NOMSGLIN, hatched: the record's own
// fields and constants can't go there. Moves with the window while it's dragged.
function drawWindowMessageLine(moveDelta) {
    if (!placementLimits || typeof placementLimits.lastElementRow !== 'number' || !currentWindowFrame) {
        return;
    }
    const rowDelta = moveDelta ? moveDelta.row : 0;
    const colDelta = moveDelta ? moveDelta.col : 0;
    hatch((currentWindowFrame.col - 1 + colDelta) * CHAR_W, (placementLimits.lastElementRow + rowDelta) * CHAR_H, currentWindowFrame.cols * CHAR_W, CHAR_H);
}

function drawMenuReservedArea(size) {
    if (typeof menuTextLastRow !== 'number') {
        return;
    }
    const top = menuTextLastRow * CHAR_H;
    hatch(0, top, size.cols * CHAR_W, size.rows * CHAR_H - top);
    hatch(0, 0, CHAR_W, CHAR_H);
}

function draw(size, items, backgroundItems, windowFrame, windowTitles, outerFrame) {
    currentItems = items;
    currentBackgroundItems = backgroundItems || [];
    currentSize = size;
    currentWindowFrame = windowFrame || null;
    currentOuterFrame = outerFrame || null;
    currentWindowTitles = windowTitles || [];
    canvas.width = size.cols * CHAR_W;
    canvas.height = size.rows * CHAR_H;

    const fontFamily = getComputedStyle(document.body).getPropertyValue('--vscode-editor-font-family').trim() || 'monospace';

    ctx.fillStyle = PREVIEW_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'middle';
    drawMenuReservedArea(size);

    // A "behind" background item (a genuinely different record positioned behind the window)
    // is drawn before the window's own opaque frame fill, so the frame physically covers it,
    // just like the real window would. A "same window" item (an auto-paired SFL/SFLCTL half,
    // or the window's owner record) is part of the window's own content and is drawn later,
    // after the frame fill, so it shows through instead of being hidden by it.
    const behindItems = currentBackgroundItems.filter(item => !item.sameWindow);
    const sameWindowItems = currentBackgroundItems.filter(item => item.sameWindow);

    if (behindItems.length) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        for (const item of behindItems) {
            drawItem(item, fontFamily, null);
        }
        ctx.restore();
    }

    // While the window is being dragged, its own fields/constants — and any "sameWindow"
    // background items, the other half of an SFL/SFLCTL pair sharing this exact window — move
    // along with its border. A genuinely different background record's items stay put, since
    // that record (and its own window, if any) isn't being moved.
    const moveDelta = (moveWindowState && currentOuterFrame)
        ? { row: currentOuterFrame.row - moveWindowState.startRow, col: currentOuterFrame.col - moveWindowState.startCol }
        : null;

    if (currentOuterFrame) {
        const fx = (currentOuterFrame.col - 1) * CHAR_W;
        const fy = (currentOuterFrame.row - 1) * CHAR_H;
        const fw = currentOuterFrame.cols * CHAR_W;
        const fh = currentOuterFrame.rows * CHAR_H;

        ctx.fillStyle = PREVIEW_BG;
        ctx.fillRect(fx, fy, fw, fh);

        // WDWBORDER: a real 5250 window border is one character thick on every side, drawn with
        // the record's/file's resolved color, display attributes, and its own 8 border
        // characters (top-left, top, top-right, left, right, bottom-left, bottom, bottom-right)
        // — not a plain decorative rectangle. A blinking border fully disappears during the off
        // phase, same as any other blinking item (see drawItem).
        if (currentWindowBorder && !(currentWindowBorder.blink && !blinkOn)) {
            const border = currentWindowBorder;
            const topRow = currentOuterFrame.row;
            const bottomRow = currentOuterFrame.row + currentOuterFrame.rows - 1;
            const leftCol = currentOuterFrame.col;
            const rightCol = currentOuterFrame.col + currentOuterFrame.cols - 1;
            const [tl, top, tr, left, right, bl, bottom, br] = border.chars;
            const fg = border.reverseImage ? PREVIEW_BG : border.color;
            const bg = border.reverseImage ? border.color : PREVIEW_BG;

            ctx.font = (border.highIntensity ? 'bold ' : '') + (CHAR_H - 4) + 'px ' + fontFamily;
            ctx.textAlign = 'center';

            const paintBorderCell = (row, col, ch) => {
                const x = (col - 1) * CHAR_W;
                const y = (row - 1) * CHAR_H;
                ctx.fillStyle = bg;
                ctx.fillRect(x, y, CHAR_W, CHAR_H);
                if (ch !== ' ') {
                    ctx.fillStyle = fg;
                    ctx.fillText(ch, x + CHAR_W / 2, y + CHAR_H / 2);
                }
                if (border.underline) {
                    ctx.strokeStyle = fg;
                    ctx.beginPath();
                    ctx.moveTo(x + 1, y + CHAR_H - 1.5);
                    ctx.lineTo(x + CHAR_W - 1, y + CHAR_H - 1.5);
                    ctx.stroke();
                }
            };

            for (let col = leftCol; col <= rightCol; col++) {
                paintBorderCell(topRow, col, col === leftCol ? tl : col === rightCol ? tr : top);
                if (bottomRow !== topRow) {
                    paintBorderCell(bottomRow, col, col === leftCol ? bl : col === rightCol ? br : bottom);
                }
            }
            for (let row = topRow + 1; row < bottomRow; row++) {
                paintBorderCell(row, leftCol, left);
                if (rightCol !== leftCol) {
                    paintBorderCell(row, rightCol, right);
                }
            }

            ctx.textAlign = 'start';
        } else if (!currentWindowBorder) {
            ctx.strokeStyle = '#666666';
            ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);
        }
    }
    drawWindowMessageLine(moveDelta);

    if (sameWindowItems.length) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        for (const item of sameWindowItems) {
            drawItem(item, fontFamily, moveDelta);
        }
        ctx.restore();
    }

    if (showHidden) {
        for (const item of currentHiddenItems) {
            drawGhost(item, fontFamily, moveDelta);
        }
    }

    for (const item of items) {
        // Field/constant resize preview: while dragging its handle, the element's own text
        // stretches/shrinks live to the currently-dragged length — nothing is actually written
        // back until the drag ends (mouseup). A field repeats its own placeholder character; a
        // constant has no such placeholder, so it grows/shrinks its own trailing (right handle)
        // or leading (left handle) blank padding instead, same as the actual edit applied on
        // mouseup (see resizeConstant/resizeConstantLeft on the host). The left handle also
        // moves the item's own start column live, since its right edge is the one staying fixed.
        if (elementResizeState && item === elementResizeState.item) {
            const newLength = elementResizeState.newLength;
            const isLeftDrag = elementResizeState.side === 'left';
            let ghostText, ghostCol;
            if (isLeftDrag) {
                // Only constants have a left handle; item.text is their text as shown ('' once).
                ghostText = newLength >= item.text.length
                    ? ' '.repeat(newLength - item.text.length) + item.text
                    : item.text.slice(item.text.length - newLength);
                ghostCol = item.col + item.length - newLength;
            } else {
                ghostText = item.kind === 'constant'
                    ? (newLength >= item.text.length ? item.text + ' '.repeat(newLength - item.text.length) : item.text.slice(0, newLength))
                    : (item.text.charAt(0) || ' ').repeat(newLength);
                ghostCol = item.col;
            }
            drawItem(Object.assign({}, item, { text: ghostText, length: newLength, col: ghostCol, isBeingResized: true }), fontFamily, moveDelta);
        } else {
            drawItem(item, fontFamily, moveDelta);
        }
    }

    drawGridDots(size, showHidden ? items.concat(currentHiddenItems) : items, currentBackgroundItems, moveDelta, currentOuterFrame, currentWindowFrame);

    // Element resize handles: shown only while exactly one resizable field/constant is selected —
    // a small grip just past its right edge (outside its own text, so it never overlaps it even
    // at width 1, addressing how cramped a narrow one would otherwise feel) that drags its length;
    // a constant can also get a second, mirrored grip just before its left edge, to grow/shrink
    // its leading padding instead (see PreviewItem.isResizableLeft). Only the handle matching the
    // side actually being dragged is shown while a drag is in progress — the other one's position
    // would otherwise go stale (it's computed from the item's un-dragged base length/column).
    currentElementHandleRect = null;
    currentElementHandleRectLeft = null;
    // None in "Area" mode, where the mouse only ever draws selection rectangles — a stray click
    // there must never resize (or move) an element.
    if (selectedLineIndices.size === 1 && !areaSelectMode) {
        const selectedLineIndex = [...selectedLineIndices][0];
        const isDraggingLeft = elementResizeState && elementResizeState.side === 'left';
        const isDraggingRight = elementResizeState && elementResizeState.side !== 'left';

        const handleCandidates = showHidden ? items.concat(currentHiddenItems) : items;
        const handleItem = handleCandidates.find(i => i.lineIndex === selectedLineIndex && (i.kind === 'field' || i.kind === 'constant') && i.isResizable);
        if (handleItem && !isDraggingLeft) {
            const { row, col } = resolveItemRowCol(handleItem, moveDelta);
            const width = isDraggingRight ? elementResizeState.newLength : Math.max(handleItem.length, handleItem.text.length, 1);
            // Bottom-anchored within the row, same corner convention as the window's own handle
            // (its outer tip sits exactly at the element's own bottom-right corner) — reads more
            // like a familiar resize grip than one centered on the row.
            const hx = (col - 1 + width) * CHAR_W;
            const hy = row * CHAR_H - HANDLE_SIZE;
            currentElementHandleRect = { x: hx, y: hy, width: HANDLE_SIZE, height: HANDLE_SIZE, item: handleItem };

            drawResizeHandleTriangle(hx, hy);
        }

        const handleItemLeft = handleCandidates.find(i => i.lineIndex === selectedLineIndex && i.kind === 'constant' && i.isResizableLeft);
        if (handleItemLeft && !isDraggingRight) {
            const { row, col } = resolveItemRowCol(handleItemLeft, moveDelta);
            const baseWidth = Math.max(handleItemLeft.length, handleItemLeft.text.length, 1);
            const width = isDraggingLeft ? elementResizeState.newLength : baseWidth;
            const rightEdgeCol = col + baseWidth - 1; // fixed anchor: unaffected by the live drag width
            const liveStartCol = rightEdgeCol - width + 1;
            const hx = (liveStartCol - 1) * CHAR_W;
            const hy = row * CHAR_H - HANDLE_SIZE;
            currentElementHandleRectLeft = { x: hx - HANDLE_SIZE, y: hy, width: HANDLE_SIZE, height: HANDLE_SIZE, item: handleItemLeft };

            drawResizeHandleTriangleLeft(hx - HANDLE_SIZE, hy);
        }
    }

    // A currently-active ERRMSG() shows on the message line, in white, overwriting whatever
    // would otherwise be there, same as a real 5250 error line. Where that line actually is
    // depends on the window's own WINDOW() keyword (DDS's MSGLIN parameter, see
    // findWindowAttribute's hasOwnMessageLine): by default a window reserves its own last
    // content line for this (currentErrorMessageFrame, set by the extension); only with
    // *NOMSGLIN coded (or when the record isn't a window at all) does it fall back to the
    // physical display's own bottom row, spanning the full canvas width.
    if (currentErrorMessage) {
        const frame = currentErrorMessageFrame;
        const rowY = frame ? (frame.row - 1) * CHAR_H : (size.rows - 1) * CHAR_H;
        const colX = frame ? (frame.col - 1) * CHAR_W : 0;
        const widthPx = frame ? frame.cols * CHAR_W : canvas.width;
        const maxChars = frame ? frame.cols : size.cols;

        ctx.fillStyle = PREVIEW_BG;
        ctx.fillRect(colX, rowY, widthPx, CHAR_H);
        ctx.fillStyle = '#ffffff';
        ctx.font = (CHAR_H - 4) + 'px ' + fontFamily;
        ctx.textAlign = 'center';
        const text = currentErrorMessage.text;
        for (let i = 0; i < text.length && i < maxChars; i++) {
            ctx.fillText(text[i], colX + i * CHAR_W + CHAR_W / 2, rowY + CHAR_H / 2);
        }
        ctx.textAlign = 'start';
    }

    if (currentOuterFrame) {
        const hx = (currentOuterFrame.col - 1 + currentOuterFrame.cols) * CHAR_W;
        const hy = (currentOuterFrame.row - 1 + currentOuterFrame.rows) * CHAR_H;
        drawResizeHandleTriangle(hx - HANDLE_SIZE, hy - HANDLE_SIZE);
    }

    currentTitleRects = [];

    // One title per border at most (WDWTITLE top and/or *BOTTOM) — see findWindowTitles.
    for (const currentWindowTitle of (currentOuterFrame ? currentWindowTitles : [])) {
        const fx = (currentOuterFrame.col - 1) * CHAR_W;
        const fy = (currentOuterFrame.row - 1) * CHAR_H;
        const fw = currentOuterFrame.cols * CHAR_W;
        const fh = currentOuterFrame.rows * CHAR_H;

        const titleY = currentWindowTitle.position === 'BOTTOM' ? fy + fh - CHAR_H : fy;

        // A title the program fills from a field, (*TEXT &FIELD): its text is only known at run
        // time, so a dotted box shows where it goes and how long it can be — the field's length,
        // at most the window's width.
        if (currentWindowTitle.field) {
            const maxChars = currentOuterFrame.cols - WINDOW_BORDER_LEFT - WINDOW_BORDER_RIGHT;
            const chars = Math.min(currentWindowTitle.fieldLength || maxChars, maxChars) + (currentWindowTitle.padded ? 2 : 0);
            const boxWidth = Math.min(chars * CHAR_W, fw - 4);
            const boxX = currentWindowTitle.align === 'LEFT' ? fx + 2
                : currentWindowTitle.align === 'RIGHT' ? fx + fw - boxWidth - 2
                : fx + (fw - boxWidth) / 2;

            // On a reverse-image border (a solid band of color) the box is transparent, so the
            // band shows through, with its outline in the screen's background color. On a border
            // of characters it covers them, as a real title would, with the outline in the
            // title's color.
            if (!currentWindowTitle.reverseImage) {
                ctx.fillStyle = PREVIEW_BG;
                ctx.fillRect(boxX, titleY, boxWidth, CHAR_H);
            }
            ctx.save();
            ctx.strokeStyle = currentWindowTitle.reverseImage ? PREVIEW_BG : currentWindowTitle.hexColor;
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.strokeRect(boxX + 2.5, titleY + 2.5, boxWidth - 5, CHAR_H - 5);
            ctx.restore();

            currentTitleRects.push({
                x: boxX, y: titleY, width: boxWidth, height: CHAR_H,
                tooltip: (currentWindowTitle.position === 'BOTTOM' ? 'Footer' : 'Title') + ' from field &' + currentWindowTitle.field +
                    (currentWindowTitle.fieldDefinition ? ' (' + currentWindowTitle.fieldDefinition + ')' : ' (not defined in the record)') +
                    ', filled by the program. Click to change the window title'
            });
            continue;
        }

        // WDWTITLE: padded with a space on each side only when it specifies its own *COLOR or
        // *DSPATR — otherwise the border characters flow right up to the title's own text
        // (DDS reference).
        const text = currentWindowTitle.padded ? ' ' + currentWindowTitle.text + ' ' : currentWindowTitle.text;

        ctx.font = (currentWindowTitle.highIntensity ? 'bold ' : '') + (CHAR_H - 4) + 'px ' + fontFamily;
        const textWidth = Math.min(ctx.measureText(text).width, fw - 4);

        let textX;
        if (currentWindowTitle.align === 'LEFT') {
            textX = fx + 2;
        } else if (currentWindowTitle.align === 'RIGHT') {
            textX = fx + fw - textWidth - 2;
        } else {
            textX = fx + (fw - textWidth) / 2;
        }

        currentTitleRects.push({ x: textX, y: titleY, width: textWidth, height: CHAR_H });

        // Defaults to the border's own color/attributes when the title doesn't specify its own
        // (see resolveTitleAppearance) — so a colored/reverse-image border carries through to
        // its embedded title instead of always showing plain white-on-black. A blinking title
        // fully disappears during the off phase, same as the border/any other blinking item.
        if (!(currentWindowTitle.blink && !blinkOn)) {
            const fg = currentWindowTitle.reverseImage ? PREVIEW_BG : currentWindowTitle.hexColor;
            const bg = currentWindowTitle.reverseImage ? currentWindowTitle.hexColor : PREVIEW_BG;

            ctx.fillStyle = bg;
            ctx.fillRect(textX, titleY, textWidth, CHAR_H);
            ctx.fillStyle = fg;
            ctx.fillText(text, textX, titleY + CHAR_H / 2);

            if (currentWindowTitle.underline) {
                ctx.strokeStyle = fg;
                ctx.beginPath();
                ctx.moveTo(textX + 1, titleY + CHAR_H - 1.5);
                ctx.lineTo(textX + textWidth - 1, titleY + CHAR_H - 1.5);
                ctx.stroke();
            }
        }
    }

    currentMenuIconRect = null;
    currentCenterIconRect = null;
    if (currentOuterFrame && windowHovered) {
        const drawIconButton = (x, y, glyph) => {
            ctx.fillStyle = '#dddddd';
            ctx.fillRect(x, y, MENU_ICON_SIZE, MENU_ICON_SIZE);
            ctx.strokeStyle = '#666666';
            ctx.strokeRect(x + 0.5, y + 0.5, MENU_ICON_SIZE - 1, MENU_ICON_SIZE - 1);

            ctx.fillStyle = PREVIEW_BG;
            ctx.font = (MENU_ICON_SIZE - 2) + 'px ' + fontFamily;
            const glyphWidth = ctx.measureText(glyph).width;
            ctx.fillText(glyph, x + (MENU_ICON_SIZE - glyphWidth) / 2, y + MENU_ICON_SIZE / 2);

            return { x, y, width: MENU_ICON_SIZE, height: MENU_ICON_SIZE };
        };

        // "Window actions" button in the frame's top-right corner: always available (even
        // before a title exists), and where future menu-based actions can be added.
        const menuX = (currentOuterFrame.col - 1 + currentOuterFrame.cols) * CHAR_W - MENU_ICON_SIZE - 2;
        const menuY = (currentOuterFrame.row - 1) * CHAR_H + (CHAR_H - MENU_ICON_SIZE) / 2;
        currentMenuIconRect = drawIconButton(menuX, menuY, '⋮');

        // "Center horizontally" button, a one-click action next to it (no menu needed). The
        // window's other alignments (left/right, top/center/bottom) are in the menu's "Align...".
        const centerX = menuX - MENU_ICON_SIZE - 2;
        const centerY = menuY;
        currentCenterIconRect = drawIconButton(centerX, centerY, '↔');
    }

    if (marqueeState) {
        const area = marqueeArea();
        const mx = (area.minCol - 1) * CHAR_W;
        const my = (area.minRow - 1) * CHAR_H;
        const mw = (area.maxCol - area.minCol + 1) * CHAR_W;
        const mh = (area.maxRow - area.minRow + 1) * CHAR_H;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(mx, my, mw, mh);
        ctx.strokeStyle = '#ffffff';
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);
        ctx.restore();
    }

    drawPasteOutline();
    updateSelectionBar();
}

/**
 * Whether the copied elements fit with their top-left corner at a cell: inside the record (or its
 * window), below a subfile's header, off a menu's reserved rows, and over no element of the record
 * (also one hidden by its indicators). The extension checks again when pasting.
 */
function pasteFits(hover) {
    let minRow = 1, maxRow = currentSize.rows, minCol = 1, maxCol = currentSize.cols;
    if (currentWindowFrame) {
        minRow = currentWindowFrame.row;
        maxRow = currentWindowFrame.row + currentWindowFrame.rows - 1;
        minCol = currentWindowFrame.col;
        maxCol = currentWindowFrame.col + currentWindowFrame.cols - 1;
    }
    if (minDetailRow !== null) {
        minRow = Math.max(minRow, minDetailRow);
    }
    if (placementLimits && typeof placementLimits.lastElementRow === 'number') {
        maxRow = Math.min(maxRow, placementLimits.lastElementRow);
    }
    const existing = [...currentItems, ...currentHiddenItems].filter(item => !item.isBackground);
    const existingRows = existing.filter(item => item.kind === 'field' || item.kind === 'constant').map(item => item.row);
    if (!fitsControlRecordSide(pasteSpans.map(span => hover.row + span.row), existingRows)) {
        return false;
    }
    return pasteSpans.every(span => {
        const row = hover.row + span.row;
        const col = hover.col + span.col;
        if (row < minRow || row > maxRow || col < minCol || col + span.width - 1 > maxCol) {
            return false;
        }
        if (typeof menuTextLastRow === 'number' && (row > menuTextLastRow || (row === 1 && col === 1))) {
            return false;
        }
        return !existing.some(item => {
            const width = Math.max(item.length, item.text.length, 1);
            return item.row === row && item.col < col + span.width && col < item.col + width;
        });
    });
}

/**
 * In a subfile control record: none of the rows on the subfile's lines, and all of them on the
 * same side of it as the record's other elements (all above or all below). Mirrors
 * placementRefusal on the host, which checks again.
 */
function fitsControlRecordSide(newRows, otherRows) {
    const subfile = placementLimits && placementLimits.subfileRows;
    if (!subfile) {
        return true;
    }
    if (newRows.some(row => row >= subfile.first && row <= subfile.last)) {
        return false;
    }
    const above = otherRows.some(row => row < subfile.first);
    const below = otherRows.some(row => row > subfile.last);
    if (above && below) {
        return true;
    }
    const rows = [...otherRows, ...newRows];
    return !(rows.some(row => row < subfile.first) && rows.some(row => row > subfile.last));
}

/** While pasting, what the copied elements take, under the cursor: red where they don't fit. */
function drawPasteOutline() {
    if (placingKind !== 'paste' || !pasteHover) {
        return;
    }
    const fits = pasteFits(pasteHover);
    ctx.save();
    ctx.fillStyle = fits ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 80, 80, 0.18)';
    ctx.strokeStyle = fits ? '#ffffff' : '#ff5050';
    ctx.setLineDash([3, 2]);
    for (const span of pasteSpans) {
        const x = (pasteHover.col + span.col - 1) * CHAR_W;
        const y = (pasteHover.row + span.row - 1) * CHAR_H;
        const w = span.width * CHAR_W;
        ctx.fillRect(x, y, w, CHAR_H);
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, CHAR_H - 1);
    }
    ctx.restore();
}

// Selected field/constant's actions live in the toolbar strip, not floating over the canvas:
// a constant can be a single character (narrower than an icon button), and hovering it is also
// how a drag starts, so icons drawn on top of it would fight the drag gesture. Kept in sync
// from draw() itself, so it never goes stale (selection cleared, item edited/removed, etc.)
// relative to whatever was last rendered.
function updateSelectionBar() {
    const items = selectableItems().filter(i => selectedLineIndices.has(i.lineIndex) && i.isInteractive);

    // A CNTFLD-wrapped field renders as several items sharing one lineIndex (one per wrapped
    // line) — it's still a single field for selection purposes, so count/act on distinct
    // lineIndexes, not raw rendered items.
    const uniqueByLine = [...new Map(items.map(i => [i.lineIndex, i])).values()];
    const hasSelection = uniqueByLine.length > 0;
    const multi = uniqueByLine.length > 1;

    if (!hasSelection) {
        selectionLabel.textContent = '';
    } else if (multi) {
        const kinds = new Set(uniqueByLine.map(i => i.kind));
        const noun = kinds.size === 1 ? uniqueByLine[0].kind + 's' : 'fields/constants';
        selectionLabel.textContent = uniqueByLine.length + ' ' + noun + ' selected';
    } else {
        const item = uniqueByLine[0];
        let label;
        if (item.kind === 'field' && item.dataLength !== undefined) {
            // Not shown for a referenced field (item.dataLength is unset then): its real
            // length lives in the external database field, dspf-edit has no way to read it,
            // so there's nothing true to display beyond the generic fallback below.
            const size = item.decimals ? item.dataLength + ',' + item.decimals : item.dataLength;
            label = item.name + ' (' + size + ') — Pos= ' + item.row + ', ' + item.col;
        } else if (item.kind === 'constant') {
            label = '1 constant selected — Pos= ' + item.row + ', ' + item.col + ', width ' + item.length;
        } else {
            label = item.name + ' — Pos= ' + item.row + ', ' + item.col;
        }
        if (item.kind === 'field' && item.validityChecks) {
            label += ' — ' + item.validityChecks;
        }
        // Whether a referenced field still depends on the database field it refers to
        if (item.reference === 'pending') {
            label += ' — referenced, not resolved';
        } else if (item.reference === 'defined') {
            label += ' — referenced, defined here';
        } else if (item.reference === 'resolved') {
            label += ' — referenced, resolved';
        }
        selectionLabel.textContent = label;
    }
    // The label lives on the Indicators row, which is never allowed to wrap (see #toolbarRow4),
    // so a long one gets cut short there — the tooltip keeps the full text reachable.
    selectionLabel.title = selectionLabel.textContent;

    // Center only makes sense for exactly one selected element; Actions applies to one or
    // several. Both stay visible but disabled rather than hidden when they don't apply, so the
    // button row never changes shape as the selection changes.
    // With nothing selected, Actions offers the record's own actions (not on a menu image).
    selectionCenterBtn.disabled = !hasSelection || multi;
    // On a menu image it's only for Paste then.
    selectionMenuBtn.disabled = !hasSelection && isMenuImage && !canPaste;
}

setInterval(() => {
    const anyBlinking = currentItems.some(item => item.blink) || currentBackgroundItems.some(item => item.blink);
    if (!anyBlinking) {
        return;
    }
    blinkOn = !blinkOn;
    draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
}, BLINK_INTERVAL_MS);

function cellAt(ev) {
    const rect = canvas.getBoundingClientRect();
    const col = Math.floor((ev.clientX - rect.left) / CHAR_W) + 1;
    const row = Math.floor((ev.clientY - rect.top) / CHAR_H) + 1;
    return { row, col };
}

// Hover tooltip: the element under the cursor's name — plus, while "Hidden" is on, every ghost
// there too and why it isn't on the screen, since a ghost may well share its cells with a
// visible element (or another ghost).
function hoverTitleAt(ev, hit) {
    const lines = [];
    // A ghost under the cursor is listed with the others below, with why it's hidden
    if (hit && !hit.hiddenReason) {
        lines.push(hit.nonDisplay && showHidden ? hit.name + ' — hidden (DSPATR(ND))' : hit.name);
        if (hit.menuCommand) {
            lines.push(hit.menuCommand);
        }
    }
    if (showHidden) {
        const { row, col } = cellAt(ev);
        for (const ghost of currentHiddenItems) {
            if (row === ghost.row && col >= ghost.col && col < ghost.col + Math.max(ghost.length, ghost.text.length, 1)) {
                lines.push(ghost.name + ' — hidden (' + ghost.hiddenReason + ')');
            }
        }
    }
    return lines.join('\n');
}

function findItemAt(ev) {
    // Only the real, interactive instance can be clicked/selected/dragged: an overlaid
    // background record is reference-only, and subfile page-repeat ghosts aren't real lines.
    const { row, col } = cellAt(ev);
    return selectableItems().find(item =>
        item.isInteractive &&
        row === item.row &&
        col >= item.col &&
        col < item.col + Math.max(item.length, item.text.length, 1)
    );
}

// Hit-tests the dimmed background record(s) for the double-click-to-switch gesture. A click
// right on an overlay's own field/constant text picks that record. Otherwise it goes by row
// range per source record rather than requiring the click to land exactly on a field/constant's
// own text, the way findItemAt does for the foreground: a background block (an SFLCTL header,
// an SFL detail area, a shared window's owner...) reads as one visual region to the user, blank
// cells included, so double-clicking anywhere across the rows it occupies — not just its actual
// characters — switches to it. Where several overlays share the spot, the one drawn on top wins
// (same order as draw(): behind-the-window items first, then same-window ones, each in the order
// the extension sent them — later records over earlier ones).
function findBackgroundItemAt(ev) {
    const { row, col } = cellAt(ev);
    const drawOrder = [
        ...currentBackgroundItems.filter(item => !item.sameWindow),
        ...currentBackgroundItems.filter(item => item.sameWindow)
    ].filter(item => item.sourceRecord);

    for (let i = drawOrder.length - 1; i >= 0; i--) {
        const item = drawOrder[i];
        if (row === item.row && col >= item.col && col < item.col + Math.max(item.length, item.text.length, 1)) {
            return { sourceRecord: item.sourceRecord };
        }
    }

    // Records in draw order (bottom first), each with the rows it spans.
    const ranges = new Map();
    for (const item of drawOrder) {
        const range = ranges.get(item.sourceRecord);
        if (range) {
            range.min = Math.min(range.min, item.row);
            range.max = Math.max(range.max, item.row);
        } else {
            ranges.set(item.sourceRecord, { min: item.row, max: item.row });
        }
    }
    const topmost = [...ranges].reverse().find(([, range]) => row >= range.min && row <= range.max);
    return topmost ? { sourceRecord: topmost[0] } : undefined;
}

function isOverResizeHandle(ev) {
    if (!currentOuterFrame) {
        return false;
    }
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const hx = (currentOuterFrame.col - 1 + currentOuterFrame.cols) * CHAR_W;
    const hy = (currentOuterFrame.row - 1 + currentOuterFrame.rows) * CHAR_H;
    return px >= hx - HANDLE_SIZE && px <= hx && py >= hy - HANDLE_SIZE && py <= hy;
}

function isOverElementResizeHandle(ev) {
    if (!currentElementHandleRect) {
        return false;
    }
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    return px >= currentElementHandleRect.x && px <= currentElementHandleRect.x + currentElementHandleRect.width &&
           py >= currentElementHandleRect.y && py <= currentElementHandleRect.y + currentElementHandleRect.height;
}

function isOverElementResizeHandleLeft(ev) {
    if (!currentElementHandleRectLeft) {
        return false;
    }
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    return px >= currentElementHandleRectLeft.x && px <= currentElementHandleRectLeft.x + currentElementHandleRectLeft.width &&
           py >= currentElementHandleRectLeft.y && py <= currentElementHandleRectLeft.y + currentElementHandleRectLeft.height;
}

function isOverWindowFrame(ev) {
    if (!currentOuterFrame) {
        return false;
    }
    const { row, col } = cellAt(ev);
    return row >= currentOuterFrame.row && row < currentOuterFrame.row + currentOuterFrame.rows &&
           col >= currentOuterFrame.col && col < currentOuterFrame.col + currentOuterFrame.cols;
}

// The window's writable content area only (inside the border), as opposed to isOverWindowFrame,
// which also counts the border itself.
function isOverWindowContent(ev) {
    if (!currentWindowFrame) {
        return false;
    }
    const { row, col } = cellAt(ev);
    return row >= currentWindowFrame.row && row < currentWindowFrame.row + currentWindowFrame.rows &&
           col >= currentWindowFrame.col && col < currentWindowFrame.col + currentWindowFrame.cols;
}

function marqueeArea() {
    return {
        minRow: Math.min(marqueeState.startRow, marqueeState.endRow),
        maxRow: Math.max(marqueeState.startRow, marqueeState.endRow),
        minCol: Math.min(marqueeState.startCol, marqueeState.endCol),
        maxCol: Math.max(marqueeState.startCol, marqueeState.endCol)
    };
}

// The marquee's selection: whatever it started from (only non-empty for a Ctrl/Cmd marquee) plus
// every interactive item the rectangle touches — touching is enough, it doesn't need to cover
// the whole item. Background (overlaid/dimmed) items are never picked up, same as a click, and
// neither are non-display (DSPATR(ND)) ones: nothing is drawn for them, so sweeping over what
// looks like empty space mustn't quietly select them.
function applyMarqueeSelection() {
    const area = marqueeArea();
    const selection = new Set(marqueeState.baseSelection);
    for (const item of currentItems) {
        if (!item.isInteractive || item.nonDisplay) {
            continue;
        }
        const lastCol = item.col + Math.max(item.length, item.text.length, 1) - 1;
        if (item.row >= area.minRow && item.row <= area.maxRow && item.col <= area.maxCol && lastCol >= area.minCol) {
            selection.add(item.lineIndex);
        }
    }
    selectedLineIndices = selection;
}

function titleRectAt(ev) {
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    return currentTitleRects.find(titleRect =>
        px >= titleRect.x && px < titleRect.x + titleRect.width &&
        py >= titleRect.y && py < titleRect.y + titleRect.height);
}

function isOverTitle(ev) {
    return !!titleRectAt(ev);
}

function isOverMenuIcon(ev) {
    if (!currentMenuIconRect) {
        return false;
    }
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    return px >= currentMenuIconRect.x && px < currentMenuIconRect.x + currentMenuIconRect.width &&
           py >= currentMenuIconRect.y && py < currentMenuIconRect.y + currentMenuIconRect.height;
}

function isOverCenterIcon(ev) {
    if (!currentCenterIconRect) {
        return false;
    }
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    return px >= currentCenterIconRect.x && px < currentCenterIconRect.x + currentCenterIconRect.width &&
           py >= currentCenterIconRect.y && py < currentCenterIconRect.y + currentCenterIconRect.height;
}

// Icons only show while the mouse is over the window (frame + content); redraw only happens
// when this actually flips, so hovering elsewhere doesn't repaint on every mousemove pixel.
function updateWindowHoverState(ev) {
    const hovering = isOverWindowFrame(ev);
    if (hovering !== windowHovered) {
        windowHovered = hovering;
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
}

// Drops any drag, resize or rectangle in progress: they hold items of the source as it was.
function cancelGestures() {
    dragState = null;
    resizeState = null;
    moveWindowState = null;
    elementResizeState = null;
    marqueeState = null;
}

function setPlacingKind(kind) {
    placingKind = kind;
    if (kind !== 'paste' && pasteHover) {
        pasteHover = null;
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
    addConstantBtn.classList.toggle('active', placingKind === 'constant');
    addFieldBtn.classList.toggle('active', placingKind === 'field');
    canvas.style.cursor = placingKind ? 'crosshair' : '';
    canvas.title = placingKind === 'paste'
        ? (pasteCount > 1 ? 'Click where the top-left corner of the copied elements goes' : 'Click where the copied element goes')
        : placingKind ? ('Click a point in the screen to place the new ' + placingKind) : '';
}

addConstantBtn.addEventListener('click', () => {
    setPlacingKind(placingKind === 'constant' ? null : 'constant');
});

addFieldBtn.addEventListener('click', () => {
    setPlacingKind(placingKind === 'field' ? null : 'field');
});

hiddenBtn.addEventListener('click', () => {
    showHidden = !showHidden;
    hiddenBtn.classList.toggle('active', showHidden);
    // Turned off, a selected ghost can't be seen any more, so it's no longer selected
    if (!showHidden) {
        cancelGestures();
        for (const ghost of currentHiddenItems) {
            selectedLineIndices.delete(ghost.lineIndex);
        }
    }
    if (currentSize) {
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
});

areaSelectBtn.addEventListener('click', () => {
    areaSelectMode = !areaSelectMode;
    areaSelectBtn.classList.toggle('active', areaSelectMode);
    // Turning it on starts from a clean slate: whatever was selected by clicking is dropped, so
    // only what the rectangles pick up counts. Turning it off keeps the rectangle's selection,
    // ready to be moved or acted on.
    if (areaSelectMode) {
        selectedLineIndices.clear();
    }
    // Also shows/hides the selected element's resize handles, which "Area" mode turns off.
    if (currentSize) {
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
});

gridDotsBtn.addEventListener('click', () => {
    showGridDots = !showGridDots;
    gridDotsBtn.classList.toggle('active', showGridDots);
    if (currentSize) {
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
});

focusModeBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'toggleFocusMode' });
});

configBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'openConfiguration' });
});

document.getElementById('manualBtn').addEventListener('click', () => {
    vscode.postMessage({ type: 'openManual' });
});

// Center is only shown (see updateSelectionBar) when exactly one item is selected.
selectionCenterBtn.addEventListener('click', () => {
    if (selectedLineIndices.size === 1) {
        vscode.postMessage({ type: 'centerElement', lineIndex: [...selectedLineIndices][0] });
    }
});

// Actions applies to the whole selection — one item or several — or, with nothing selected, to
// the record.
selectionMenuBtn.addEventListener('click', () => {
    if (selectedLineIndices.size > 0) {
        vscode.postMessage({ type: 'elementMenu', lineIndices: [...selectedLineIndices] });
    } else {
        vscode.postMessage({ type: 'recordMenu' });
    }
});

sflpagMinusBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'sflpagDecrement' });
});

sflpagPlusBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'sflpagIncrement' });
});

document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && placingKind) {
        setPlacingKind(null);
        return;
    }
    if (ev.key === 'Escape' && marqueeState) {
        selectedLineIndices = marqueeState.baseSelection;
        marqueeState = null;
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        return;
    }

    // Undo/redo act on the source: the preview has nothing of its own to undo. Except in a toolbar
    // text box, where they undo what was typed.
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.target !== overlaySearch) {
        const key = ev.key.toLowerCase();
        const command = key === 'z' ? (ev.shiftKey ? 'redo' : 'undo') : (key === 'y' && ev.ctrlKey ? 'redo' : null);
        if (command) {
            ev.preventDefault();
            ev.stopPropagation();
            vscode.postMessage({ type: command });
            return;
        }
    }

    // Ctrl/Cmd+C and Ctrl/Cmd+V: the Actions menu's "Copy" and "Paste". Not in a toolbar text box,
    // where they copy and paste its text, nor while the copied elements are being placed.
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && !placingKind && !isFormControl(ev.target)) {
        const key = ev.key.toLowerCase();
        if (key === 'c' && selectedLineIndices.size > 0) {
            ev.preventDefault();
            ev.stopPropagation();
            vscode.postMessage({ type: 'copySelection', lineIndices: [...selectedLineIndices] });
            return;
        }
        if (key === 'v') {
            ev.preventDefault();
            ev.stopPropagation();
            vscode.postMessage({ type: 'pasteShortcut' });
            return;
        }
    }

    // Delete/Backspace (Mac laptop keyboards only have the latter) removes the current
    // selection, same as "Actions... > Delete" — but only when focus isn't inside a text
    // input/select/checkbox in the toolbar, where the key should edit that control's own value
    // instead.
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedLineIndices.size > 0 && !isFormControl(ev.target)) {
        ev.preventDefault();
        vscode.postMessage({ type: 'deleteSelection', lineIndices: [...selectedLineIndices] });
    }
});

// A toolbar text box, list or checkbox: keys typed there edit that control, not the screen
function isFormControl(target) {
    return Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable));
}

canvas.addEventListener('mousedown', (ev) => {
    suppressNextContextMenu = false;
    // Only the main button selects, drags or draws a rectangle. A right-click is left entirely
    // to the 'contextmenu' handler: treating its mousedown as a click would collapse a
    // multi-selection to the item under the cursor on mouseup (or, in "Area" mode, start a new
    // rectangle that replaces it), right while its Actions menu is open for the whole group.
    if (ev.button !== 0) {
        return;
    }

    if (placingKind) {
        const { row, col } = cellAt(ev);
        const messageType = placingKind === 'field' ? 'addFieldAt'
            : placingKind === 'constant' ? 'addConstantAt'
            : 'pasteElementsAt';
        vscode.postMessage({ type: messageType, row, col });
        setPlacingKind(null);
        return;
    }

    if (isOverElementResizeHandle(ev)) {
        const item = currentElementHandleRect.item;
        // The element's left edge (item.col) stays fixed — only its right edge can move — so the
        // longest it can grow to is however many columns remain to the record/window's own
        // right edge from there.
        let maxRightCol = currentSize.cols;
        if (currentWindowFrame && !item.isBackground) {
            maxRightCol = currentWindowFrame.col + currentWindowFrame.cols - 1;
        }
        const maxLength = Math.max(maxRightCol - item.col + 1, item.minLength || 1);

        elementResizeState = {
            item,
            startLength: item.length,
            newLength: item.length,
            minLength: item.minLength || 1,
            maxLength,
            side: 'right'
        };
        return;
    }

    if (isOverElementResizeHandleLeft(ev)) {
        const item = currentElementHandleRectLeft.item;
        // The element's right edge (its last character) stays fixed — only its left edge can
        // move — so the longest it can grow to is however many columns remain to the
        // record/window's own left edge from there (mirrors the right handle's own boundary).
        let minLeftCol = 1;
        if (currentWindowFrame && !item.isBackground) {
            minLeftCol = currentWindowFrame.col;
        }
        const rightEdgeCol = item.col + item.length - 1;
        const maxLength = Math.max(rightEdgeCol - minLeftCol + 1, item.minLengthLeft || 1);

        elementResizeState = {
            item,
            startLength: item.length,
            newLength: item.length,
            minLength: item.minLengthLeft || 1,
            maxLength,
            side: 'left'
        };
        return;
    }

    if (isOverResizeHandle(ev)) {
        resizeState = {
            contentRows: currentOuterFrame.rows - WINDOW_BORDER_TOP - WINDOW_BORDER_BOTTOM,
            contentCols: currentOuterFrame.cols - WINDOW_BORDER_LEFT - WINDOW_BORDER_RIGHT
        };
        return;
    }

    if (isOverMenuIcon(ev)) {
        vscode.postMessage({ type: 'windowMenu' });
        return;
    }

    if (isOverCenterIcon(ev)) {
        vscode.postMessage({ type: 'alignWindow', axis: 'horizontal', alignment: 'center' });
        return;
    }

    if (isOverTitle(ev)) {
        vscode.postMessage({ type: 'editWindowTitle' });
        return;
    }

    // "Area" mode: the mouse only selects by rectangle — pressing anywhere (on an element or
    // on empty space alike) starts one, so an element is never clicked, selected or dragged by
    // accident. The window's border is the one exception: it's still how the window gets moved.
    if (areaSelectMode && currentSize && (isOverWindowContent(ev) || !isOverWindowFrame(ev))) {
        const { row, col } = cellAt(ev);
        const additive = ev.ctrlKey || ev.metaKey;
        marqueeState = {
            startRow: row,
            startCol: col,
            endRow: row,
            endCol: col,
            baseSelection: additive ? new Set(selectedLineIndices) : new Set()
        };
        applyMarqueeSelection();
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        return;
    }

    const hit = findItemAt(ev);

    // Ctrl/Cmd+click toggles an item in/out of a multi-selection, without starting a drag —
    // the standard desktop convention for building up a selection one item at a time.
    if (hit && (ev.ctrlKey || ev.metaKey)) {
        // On macOS, Ctrl+click also fires 'contextmenu' right after this — it's a selection
        // gesture here, so that menu must not open on top of it.
        suppressNextContextMenu = ev.ctrlKey;
        if (selectedLineIndices.has(hit.lineIndex)) {
            selectedLineIndices.delete(hit.lineIndex);
        } else {
            selectedLineIndices.add(hit.lineIndex);
        }
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        return;
    }

    if (hit) {
        // A plain click on an item already part of a multi-selection keeps the whole group
        // selected (in case this turns into a group drag); mouseup collapses it to just this
        // item if no drag actually happened. Clicking a different, unselected item replaces
        // the selection immediately, same as before multi-select existed.
        if (!selectedLineIndices.has(hit.lineIndex)) {
            selectedLineIndices = new Set([hit.lineIndex]);
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        }

        const { row, col } = cellAt(ev);
        const draggedItems = selectableItems().filter(i => selectedLineIndices.has(i.lineIndex) && i.isInteractive);
        dragState = {
            items: draggedItems.map(i => ({ item: i, startRow: i.row, startCol: i.col })),
            primaryLineIndex: hit.lineIndex,
            // The exact rendered item that was grabbed, not just its lineIndex: a CNTFLD-wrapped
            // field (or a selection field with its choices) is several items sharing one
            // lineIndex, each at its own row/col, and the grab offsets below are relative to
            // this one specifically.
            primaryItem: hit,
            grabRowOffset: row - hit.row,
            grabColOffset: col - hit.col,
            rowDelta: 0,
            colDelta: 0,
            moved: false
        };
        return;
    }

    selectedLineIndices.clear();
    draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);

    // Clicked empty space inside the window's own frame (not on a field/constant): drag the window itself.
    if (isOverWindowFrame(ev)) {
        const { row, col } = cellAt(ev);
        moveWindowState = {
            grabRowOffset: row - currentOuterFrame.row,
            grabColOffset: col - currentOuterFrame.col,
            startRow: currentOuterFrame.row,
            startCol: currentOuterFrame.col,
            moved: false
        };
    }
});

canvas.addEventListener('dblclick', (ev) => {
    // Double-clicking a foreground item is a no-op here (there's nothing background-specific
    // to do) — only a dimmed background item (e.g. an SFL/SFLCTL auto-paired counterpart, the
    // manual overlay, or a shared window's owner) responds, by retargeting the whole preview to
    // whichever record it belongs to, same as picking that record in the tree.
    if (findItemAt(ev)) {
        return;
    }
    const hit = findBackgroundItemAt(ev);
    if (hit) {
        vscode.postMessage({ type: 'switchToRecord', recordName: hit.sourceRecord });
    }
});

canvas.addEventListener('contextmenu', (ev) => {
    // Right-clicking a field/constant opens the same "⋮ Actions" menu instead of the browser's
    // native context menu (Cut/Copy/Paste...), which was never useful here — it comes up whether
    // or not something is selected first, matching how people naturally reach for a right-click
    // before noticing the Actions button. Right-clicking an item already part of the current
    // multi-selection keeps the whole group (same as a plain left-click there); right-clicking
    // any other item — selected or not — replaces the selection with just that one first.
    ev.preventDefault();
    if (suppressNextContextMenu) {
        suppressNextContextMenu = false;
        return;
    }
    const hit = findItemAt(ev);
    if (!hit) {
        return;
    }
    // In "Area" mode, a right-click can't change the selection either: it opens the Actions for
    // the rectangle's selection when made on one of its elements, and does nothing otherwise.
    if (areaSelectMode && !selectedLineIndices.has(hit.lineIndex)) {
        return;
    }
    if (!selectedLineIndices.has(hit.lineIndex)) {
        selectedLineIndices = new Set([hit.lineIndex]);
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
    vscode.postMessage({ type: 'elementMenu', lineIndices: [...selectedLineIndices] });
});

document.addEventListener('mouseleave', () => {
    // The mouse left the whole webview, so no more mousemove events will arrive to notice it —
    // hide the icons explicitly instead of leaving them stuck showing.
    if (windowHovered) {
        windowHovered = false;
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
});

window.addEventListener('mousemove', (ev) => {
    if (placingKind) {
        canvas.style.cursor = 'crosshair';
        if (placingKind === 'paste') {
            const rect = canvas.getBoundingClientRect();
            const inside = ev.clientX >= rect.left && ev.clientX < rect.right && ev.clientY >= rect.top && ev.clientY < rect.bottom;
            const hover = inside ? cellAt(ev) : null;
            if (hover?.row !== pasteHover?.row || hover?.col !== pasteHover?.col) {
                pasteHover = hover;
                draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
            }
        }
        return;
    }

    if (marqueeState) {
        const { row, col } = cellAt(ev);
        const endRow = clamp(row, 1, currentSize.rows);
        const endCol = clamp(col, 1, currentSize.cols);
        if (endRow !== marqueeState.endRow || endCol !== marqueeState.endCol) {
            marqueeState.endRow = endRow;
            marqueeState.endCol = endCol;
            applyMarqueeSelection();
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        }
        return;
    }

    if (resizeState) {
        const { row, col } = cellAt(ev);
        const limitRows = maxSize ? maxSize.rows : currentSize.rows;
        const limitCols = maxSize ? maxSize.cols : currentSize.cols;
        // Content top-left (currentWindowFrame) stays fixed; the corner being dragged maps to
        // content size, not the outer border's own size (see WINDOW_BORDER_* above).
        const newContentRows = clamp(row - currentWindowFrame.row - (WINDOW_BORDER_BOTTOM - 1), 1, limitRows);
        const newContentCols = clamp(col - currentWindowFrame.col - (WINDOW_BORDER_RIGHT - 1), 1, limitCols);

        if (newContentRows !== resizeState.contentRows || newContentCols !== resizeState.contentCols) {
            resizeState.contentRows = newContentRows;
            resizeState.contentCols = newContentCols;
            currentOuterFrame = Object.assign({}, currentOuterFrame, {
                rows: newContentRows + WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM,
                cols: newContentCols + WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT
            });
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        }
        return;
    }

    if (elementResizeState) {
        const { col } = cellAt(ev);
        const item = elementResizeState.item;
        // Right handle: distance from the fixed left edge (item.col) out to the cursor. Left
        // handle: distance from the cursor back to the fixed right edge instead.
        const desiredLength = elementResizeState.side === 'left'
            ? (item.col + item.length - 1) - col + 1
            : col - item.col + 1;
        const newLength = clamp(desiredLength, elementResizeState.minLength, elementResizeState.maxLength);

        if (newLength !== elementResizeState.newLength) {
            elementResizeState.newLength = newLength;
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        }
        return;
    }

    if (moveWindowState) {
        const { row, col } = cellAt(ev);
        const limitRow = Math.max(currentSize.rows - currentOuterFrame.rows + 1, 1);
        const limitCol = Math.max(currentSize.cols - currentOuterFrame.cols + 1, 1);
        let newRow = clamp(row - moveWindowState.grabRowOffset, 1, limitRow);
        let newCol = clamp(col - moveWindowState.grabColOffset, 1, limitCol);

        // STRSDA never allows a window at row 1 and column 1 at the same time - nudge off the corner.
        if (newRow === 1 && newCol === 1) {
            if (limitCol >= 2) {
                newCol = 2;
            } else if (limitRow >= 2) {
                newRow = 2;
            }
        }

        if (newRow !== currentOuterFrame.row || newCol !== currentOuterFrame.col) {
            currentOuterFrame = Object.assign({}, currentOuterFrame, { row: newRow, col: newCol });
            moveWindowState.moved = true;
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        }
        return;
    }

    if (!dragState) {
        updateWindowHoverState(ev);

        if (isOverElementResizeHandle(ev) || isOverElementResizeHandleLeft(ev)) {
            canvas.style.cursor = 'ew-resize';
            canvas.title = '';
            return;
        }

        const overHandle = isOverResizeHandle(ev);
        if (overHandle) {
            canvas.style.cursor = 'nwse-resize';
            canvas.title = '';
            return;
        }
        if (isOverMenuIcon(ev)) {
            canvas.style.cursor = 'pointer';
            canvas.title = 'Window actions';
            return;
        }
        if (isOverCenterIcon(ev)) {
            canvas.style.cursor = 'pointer';
            canvas.title = 'Center horizontally';
            return;
        }
        const hoveredTitle = titleRectAt(ev);
        if (hoveredTitle) {
            canvas.style.cursor = 'pointer';
            canvas.title = hoveredTitle.tooltip || 'Click to change the window title';
            return;
        }
        const hit = findItemAt(ev);
        if (!hit) {
            const backgroundHit = findBackgroundItemAt(ev);
            if (backgroundHit) {
                canvas.style.cursor = 'pointer';
                canvas.title = 'Double-click to switch to ' + backgroundHit.sourceRecord;
                return;
            }
        }
        if (areaSelectMode && (isOverWindowContent(ev) || !isOverWindowFrame(ev))) {
            canvas.style.cursor = 'crosshair';
            canvas.title = hoverTitleAt(ev, hit);
            return;
        }
        canvas.style.cursor = (!hit && isOverWindowFrame(ev)) ? 'move' : 'default';
        canvas.title = hoverTitleAt(ev, hit);
        return;
    }

    const { row, col } = cellAt(ev);
    const primary = dragState.items.find(d => d.item === dragState.primaryItem);
    const desiredRowDelta = (row - dragState.grabRowOffset) - primary.startRow;
    const desiredColDelta = (col - dragState.grabColOffset) - primary.startCol;

    // Every dragged item must stay within its own valid bounds (window frame vs. whole canvas,
    // an SFL detail record's rows below its header, and its own width for the column limit) —
    // computed per item, same as a single drag always did, then intersected so the group's
    // shared delta can never push any one of them out of bounds.
    let minRowDelta = -Infinity, maxRowDelta = Infinity, minColDelta = -Infinity, maxColDelta = Infinity;
    for (const { item, startRow, startCol } of dragState.items) {
        const width = Math.max(item.length, item.text.length, 1);
        let itemMinRow = 1, itemMaxRow = currentSize.rows, itemMinCol = 1, itemMaxCol = currentSize.cols - width + 1;
        if (currentWindowFrame && !item.isBackground) {
            itemMinRow = currentWindowFrame.row;
            itemMaxRow = Math.max(currentWindowFrame.row + currentWindowFrame.rows - 1, itemMinRow);
            // currentWindowFrame.col is already the first writable content column (the border
            // inset is baked into WINDOW_BORDER_LEFT/windowFrame, not added again here).
            itemMinCol = currentWindowFrame.col;
            itemMaxCol = Math.max(currentWindowFrame.col + currentWindowFrame.cols - width, itemMinCol);
        }
        // A subfile detail record's own rows can't be dragged up into its header's static content.
        if (minDetailRow !== null && !item.isBackground) {
            itemMinRow = Math.max(itemMinRow, minDetailRow);
        }
        if (!item.isBackground && placementLimits) {
            // Not onto a window's message line
            if (typeof placementLimits.lastElementRow === 'number') {
                itemMaxRow = Math.min(itemMaxRow, placementLimits.lastElementRow);
            }
            // A control record's element stays on its side of the subfile: the side the others
            // are on, or its own when they're on neither; free when they're already on both
            const subfile = placementLimits.subfileRows;
            if (subfile) {
                const moving = new Set(dragState.items.map(d => d.item.lineIndex));
                const others = [...currentItems, ...currentHiddenItems]
                    .filter(other => !other.isBackground && (other.kind === 'field' || other.kind === 'constant') && !moving.has(other.lineIndex))
                    .map(other => other.row);
                const above = others.some(row => row < subfile.first);
                const below = others.some(row => row > subfile.last);
                const side = above && below ? null : above ? 'above' : below ? 'below' : (startRow < subfile.first ? 'above' : 'below');
                if (side === 'above') {
                    itemMaxRow = Math.min(itemMaxRow, subfile.first - 1);
                } else if (side === 'below') {
                    itemMinRow = Math.max(itemMinRow, subfile.last + 1);
                }
            }
            if (itemMinRow > itemMaxRow) {
                itemMinRow = itemMaxRow = startRow;
            }
        }

        minRowDelta = Math.max(minRowDelta, itemMinRow - startRow);
        maxRowDelta = Math.min(maxRowDelta, itemMaxRow - startRow);
        minColDelta = Math.max(minColDelta, itemMinCol - startCol);
        maxColDelta = Math.min(maxColDelta, itemMaxCol - startCol);
    }

    const newRowDelta = clamp(desiredRowDelta, minRowDelta, maxRowDelta);
    const newColDelta = clamp(desiredColDelta, minColDelta, maxColDelta);

    if (newRowDelta !== dragState.rowDelta || newColDelta !== dragState.colDelta) {
        dragState.rowDelta = newRowDelta;
        dragState.colDelta = newColDelta;
        dragState.moved = true;
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    }
});

window.addEventListener('mouseup', () => {
    if (marqueeState) {
        marqueeState = null;
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        return;
    }

    if (elementResizeState) {
        const { item, newLength, startLength, side } = elementResizeState;
        elementResizeState = null;
        if (newLength !== startLength) {
            const messageType = side === 'left' ? 'resizeConstantLeft' : (item.kind === 'constant' ? 'resizeConstant' : 'resizeField');
            vscode.postMessage({ type: messageType, lineIndex: item.lineIndex, newLength });
        } else {
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        }
        return;
    }

    if (resizeState) {
        const { contentRows, contentCols } = resizeState;
        resizeState = null;
        vscode.postMessage({ type: 'resize', newRows: contentRows, newCols: contentCols });
        return;
    }

    if (moveWindowState) {
        const moved = moveWindowState.moved;
        const finalRow = currentOuterFrame.row;
        const finalCol = currentOuterFrame.col;
        moveWindowState = null;
        if (moved) {
            vscode.postMessage({ type: 'moveWindow', newRow: finalRow, newCol: finalCol });
        }
        return;
    }

    if (!dragState) {
        return;
    }

    if (dragState.moved) {
        // A CNTFLD-wrapped field renders as several items sharing one lineIndex (one per
        // wrapped line), all dragged together for a consistent visual — but the field has only
        // one source line to write back to. Collapse each lineIndex down to a single move, using
        // its topmost item (smallest startRow), which is the field's actual anchor row; the
        // wrapped lines below it are re-derived from that on reparse. Without this, duplicate
        // moves for the same line produce overlapping edits that VS Code rejects outright.
        const primaryMoveByLine = new Map();
        for (const d of dragState.items) {
            const existing = primaryMoveByLine.get(d.item.lineIndex);
            if (!existing || d.startRow < existing.startRow) {
                primaryMoveByLine.set(d.item.lineIndex, d);
            }
        }
        vscode.postMessage({
            type: 'move',
            moves: [...primaryMoveByLine.values()].map(d => ({
                lineIndex: d.item.lineIndex,
                newRow: d.startRow + dragState.rowDelta,
                newCol: d.startCol + dragState.colDelta,
                rowOffset: d.item.rowOffset,
                colOffset: d.item.colOffset
            }))
        });
    } else {
        // No drag happened: a plain click on an item from a multi-selection collapses it back
        // down to just that one (the group stayed selected during mousedown only in case this
        // turned into a group drag).
        selectedLineIndices = new Set([dragState.primaryLineIndex]);
        vscode.postMessage({ type: 'navigate', lineIndex: dragState.primaryLineIndex });
    }

    dragState = null;
    draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
});

function postMenuOptions() {
    vscode.postMessage({ type: 'setMenuOptions', commandLine: menuCmdLinSelect.value, functionKeys: menuKeysToggle.checked });
}
menuCmdLinSelect.addEventListener('change', postMenuOptions);
menuKeysToggle.addEventListener('change', postMenuOptions);

formatSelect.addEventListener('change', () => {
    vscode.postMessage({ type: 'setDisplayFormat', name: formatSelect.value || null });
});

function rebuildFormatOptions(availableFormats, selectedValue) {
    formatSelect.innerHTML = '';

    for (const format of availableFormats) {
        const opt = document.createElement('option');
        opt.value = format.name;
        opt.textContent = format.name + ' (' + format.rows + 'x' + format.cols + ')';
        formatSelect.appendChild(opt);
    }

    formatSelect.value = selectedValue;
}

// The filter box only earns its space once the list gets long enough to need scrolling.
const OVERLAY_SEARCH_THRESHOLD = 8;
let overlayAvailable = [];
let overlayChecked = new Set();
// Added by the preview itself (a subfile's other half, a WINDOW(record-name) owner): always
// shown alongside the record that brought them, so checked and disabled in the list.
let overlayLocked = new Set();

function setOverlayPopupOpen(open) {
    overlayPopup.classList.toggle('open', open);
    if (open) {
        overlaySearch.value = '';
        renderOverlayList();
        if (overlayAvailable.length > OVERLAY_SEARCH_THRESHOLD) {
            overlaySearch.focus();
        }
    }
}

overlayBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOverlayPopupOpen(!overlayPopup.classList.contains('open'));
});

// Clicks inside the popup (checkboxes, filter box) or on its button must not reach the document
// listener below, which closes it — for the button, it would close on mousedown and then reopen
// on click, so the button could never close it.
overlayBtn.addEventListener('mousedown', (ev) => ev.stopPropagation());
overlayPopup.addEventListener('mousedown', (ev) => ev.stopPropagation());
overlayPopup.addEventListener('click', (ev) => ev.stopPropagation());
document.addEventListener('mousedown', () => setOverlayPopupOpen(false));

overlaySearch.addEventListener('input', renderOverlayList);
overlaySearch.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
        setOverlayPopupOpen(false);
        overlayBtn.focus();
    }
});
overlayPopup.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
        ev.stopPropagation();
        setOverlayPopupOpen(false);
        overlayBtn.focus();
    }
});

function updateOverlayButton() {
    const checked = overlayAvailable.filter(name => overlayChecked.has(name));
    overlayBtn.textContent = (checked.length > 0 ? checked.join(', ') : '(none)') + ' ▾';
    overlayBtn.title = checked.length > 0
        ? 'Shown behind this record: ' + checked.join(', ')
        : 'Choose records to show dimmed behind this one';
}

function renderOverlayList() {
    overlaySearch.style.display = overlayAvailable.length > OVERLAY_SEARCH_THRESHOLD ? 'block' : 'none';
    const filter = overlaySearch.value.trim().toUpperCase();
    const visible = overlayAvailable.filter(name => !filter || name.toUpperCase().includes(filter));

    overlayList.innerHTML = '';
    if (visible.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'No matching records';
        overlayList.appendChild(empty);
        return;
    }
    for (const name of visible) {
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = overlayChecked.has(name);
        box.disabled = overlayLocked.has(name);
        if (box.disabled) {
            label.title = 'Always shown together with the record being previewed or an overlay (subfile pair or window)';
        }
        box.addEventListener('change', () => {
            if (box.checked) {
                overlayChecked.add(name);
            } else {
                overlayChecked.delete(name);
            }
            updateOverlayButton();
            vscode.postMessage({ type: 'setOverlay', recordName: name, checked: box.checked });
        });
        label.appendChild(box);
        label.appendChild(document.createTextNode(name));
        overlayList.appendChild(label);
    }
}

function rebuildOverlayOptions(availableRecords, checkedRecords, lockedRecords) {
    overlayAvailable = availableRecords;
    overlayLocked = new Set(lockedRecords);
    overlayChecked = new Set(checkedRecords);
    updateOverlayButton();
    // Re-rendered on every 'render' message (e.g. after an edit re-parses the source); keep the
    // popup and its filter text as they are if the user has it open.
    if (overlayPopup.classList.contains('open')) {
        renderOverlayList();
    }
}

indicatorsToggle.addEventListener('change', () => {
    vscode.postMessage({ type: 'setIndicatorsEnabled', enabled: indicatorsToggle.checked });
});

function rebuildIndicatorList(availableIndicators, activeIndicators) {
    indicatorList.innerHTML = '';

    for (const number of availableIndicators) {
        const btn = document.createElement('span');
        btn.className = 'indicator-btn' + (activeIndicators.includes(number) ? ' on' : '');
        btn.textContent = number;
        btn.addEventListener('click', () => {
            vscode.postMessage({ type: 'toggleIndicator', number });
        });
        indicatorList.appendChild(btn);
    }
}

function rebuildFunctionKeyList(functionKeys, subfileExpanded, subfileToggleEnabled) {
    functionKeyList.innerHTML = '';

    // The SFLDROP/SFLFOLD toggle isn't a real defined command key like the rest — it's this
    // preview's own fold/truncate simulation — so it's kept out of the regular sorted list and
    // appended after a "|" separator, in its own blue color, filled only while folded. Disabled
    // (greyed out, unclickable) while previewing the SFL detail record directly, since folding
    // it open there would make its normally-hidden rows draggable without any bounds keeping a
    // drag inside this one subfile record's own row span — see canToggleSubfileFold on the host.
    const regularKeys = functionKeys.filter(fk => !fk.isSflDrop);
    const sflToggleKey = functionKeys.find(fk => fk.isSflDrop);

    for (const fk of regularKeys) {
        const badge = document.createElement('span');
        badge.className = 'function-key-badge' + (fk.active ? ' active' : '');
        badge.textContent = fk.key;
        badge.title = fk.description;
        functionKeyList.appendChild(badge);
    }

    if (sflToggleKey) {
        const separator = document.createElement('span');
        separator.className = 'function-key-separator';
        separator.textContent = '|';
        functionKeyList.appendChild(separator);

        const badge = document.createElement('span');
        badge.className = 'function-key-badge sfl-toggle'
            + (subfileExpanded ? ' active' : '')
            + (subfileToggleEnabled ? '' : ' disabled');
        badge.textContent = sflToggleKey.key;
        if (subfileToggleEnabled) {
            badge.title = sflToggleKey.description + ' (' + (subfileExpanded ? 'folded — click to truncate' : 'truncated — click to fold') + ')';
            badge.style.cursor = 'pointer';
            badge.addEventListener('click', () => {
                vscode.postMessage({ type: 'toggleSubfileDrop' });
            });
        } else {
            badge.title = sflToggleKey.description + ' (always folded while previewing the detail record, so every field stays visible — preview the header record to see the truncated form)';
        }
        functionKeyList.appendChild(badge);
    }
}

window.addEventListener('message', (event) => {
    const message = event.data;
    if (message.type === 'render') {
        document.body.classList.remove('unavailable');
        if (message.recordName !== currentRecordName) {
            currentRecordName = message.recordName;
            selectedLineIndices.clear();
            dragState = null;
        }

        maxSize = message.maxSize || null;
        minDetailRow = typeof message.minDetailRow === 'number' ? message.minDetailRow : null;
        placementLimits = message.placementLimits || null;
        const availableFormats = message.availableFormats || [];
        // A menu image is always 24x80 (DSPMOD(*DS3)) and only takes constants, as in SDA
        formatBar.style.display = (availableFormats.length > 0 && !message.isMenu) ? 'inline-flex' : 'none';
        addFieldBtn.style.display = message.isMenu ? 'none' : '';
        isMenuImage = Boolean(message.isMenu);
        canPaste = Boolean(message.canPaste);
        menuTextLastRow = typeof message.menuTextLastRow === 'number' ? message.menuTextLastRow : null;
        menuCommandsBtn.style.display = message.isMenu ? '' : 'none';
        compileMenuBtn.style.display = message.isMenu ? '' : 'none';
        menuBar.style.display = message.menuOptions ? 'inline-flex' : 'none';
        if (message.menuOptions) {
            menuCmdLinSelect.value = message.menuOptions.commandLine;
            menuKeysToggle.checked = Boolean(message.menuOptions.functionKeys);
        }
        if (availableFormats.length > 0) {
            rebuildFormatOptions(availableFormats, message.activeDisplayFormat || '');
            // Locked (disabled) when the file only declares one display format — nothing to switch to.
            formatSelect.disabled = availableFormats.length <= 1;
        }

        const hasOverlayOptions = message.availableRecords && message.availableRecords.length > 0;
        toolbar.style.display = hasOverlayOptions ? 'inline-flex' : 'none';
        if (hasOverlayOptions) {
            rebuildOverlayOptions(message.availableRecords, message.overlayRecordNames || [], message.overlayLockedRecords || []);
        } else {
            setOverlayPopupOpen(false);
        }

        // indicatorBar (the "Indicators" checkbox) and indicatorList (the toggle buttons below
        // it) are separate sibling elements, not nested — indicatorList must be rebuilt/hidden
        // every render regardless of hasIndicators, or deleting the last element that carried
        // any indicator in the record leaves its stale buttons behind, still visible, since
        // hiding indicatorBar alone doesn't touch indicatorList at all.
        const hasIndicators = message.availableIndicators && message.availableIndicators.length > 0;
        indicatorBar.style.display = hasIndicators ? 'inline-flex' : 'none';
        indicatorsToggle.checked = Boolean(message.indicatorsEnabled);
        indicatorList.style.display = (hasIndicators && message.indicatorsEnabled) ? 'block' : 'none';
        rebuildIndicatorList(message.availableIndicators || [], message.activeIndicators || []);
        indicatorMenuBtn.style.display = (hasIndicators && message.indicatorsEnabled) ? 'inline-block' : 'none';
        indicatorMenuBtn.title = 'Saved indicator sets, and turning every indicator on or off'
            + (message.matchingIndicatorSet ? '. On now: ' + message.matchingIndicatorSet : '');

        // Always shown (no on/off toggle, unlike indicators) — a programmer benefits from
        // seeing which function keys are defined at a glance, without an extra click.
        const hasFunctionKeys = message.functionKeys && message.functionKeys.length > 0;
        functionKeyList.style.display = hasFunctionKeys ? 'block' : 'none';
        rebuildFunctionKeyList(message.functionKeys || [], Boolean(message.subfileExpanded), Boolean(message.subfileToggleEnabled));

        const hasSflPag = typeof message.sflPag === 'number';
        sflpagBar.style.display = hasSflPag ? 'inline-flex' : 'none';
        if (hasSflPag) {
            sflpagValue.textContent = String(message.sflPag);
            sflpagMinusBtn.disabled = message.sflPag <= 1;
            sflpagPlusBtn.disabled = message.sflPag >= 9998;
        }

        const baseInfo = message.size.rows + ' x ' + message.size.cols;
        info.textContent = message.windowFrame
            ? baseInfo + '  —  window ' + message.windowFrame.rows + 'x' + message.windowFrame.cols + ' ' +
              (message.windowPlacement || ('at (' + message.windowFrame.row + ',' + message.windowFrame.col + ')'))
            : baseInfo;

        // Warning icon ahead of the screen size, only while referenced fields are pending.
        const pendingCount = message.pendingReferencedCount || 0;
        pendingRefsIcon.style.display = pendingCount > 0 ? 'inline' : 'none';
        pendingRefsIcon.title = pendingCount + ' referenced field' + (pendingCount === 1 ? '' : 's') + ' not resolved';

        currentErrorMessage = message.errorMessage || null;
        currentErrorMessageFrame = message.errorMessageFrame || null;
        currentWindowBorder = message.windowBorder || null;
        currentHiddenItems = message.hiddenItems || [];
        draw(message.size, message.items, message.backgroundItems, message.windowFrame, message.windowTitles, message.outerFrame);
    } else if (message.type === 'notFound') {
        notice.textContent = message.text || 'Record no longer exists.';
        document.body.classList.add('unavailable');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // Nothing left to click, drag or delete
        currentItems = [];
        currentHiddenItems = [];
        currentBackgroundItems = [];
        cancelGestures();
        setPlacingKind(null);
        selectedLineIndices.clear();
        updateSelectionBar();
    } else if (message.type === 'linesShifted') {
        // The source lines moved: what is selected moves along (null: the line was removed)
        selectedLineIndices = new Set([...selectedLineIndices]
            .map(line => message.lines[line])
            .filter(line => typeof line === 'number'));
        cancelGestures();
    } else if (message.type === 'selectLine') {
        selectedLineIndices = new Set([message.lineIndex]);
        draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
    } else if (message.type === 'startPastePlacement') {
        pasteCount = message.count || 0;
        pasteSpans = Array.isArray(message.spans) ? message.spans : [];
        pasteHover = null;
        setPlacingKind('paste');
    } else if (message.type === 'copiedElementsChanged') {
        canPaste = Boolean(message.canPaste);
        updateSelectionBar();
    } else if (message.type === 'focusModeChanged') {
        focusModeBtn.textContent = message.active ? '🗗 Show code' : '🗖 Focus';
        focusModeBtn.classList.toggle('active', message.active);
        // Opening the Configuration panel "beside" this one forces VS Code to un-maximize
        // a maximized editor group to make room — silently dropping focus mode instead of
        // actually opening the panel maximized, which looks broken. Simplest fix: only allow
        // it once focus mode is off.
        configBtn.disabled = message.active;
        configBtn.title = message.active
            ? 'Turn off Focus mode first to configure the preview'
            : "Configure the preview (colors)";
        // Same for the menu's Commands panel, which also opens beside this one
        menuCommandsBtn.disabled = message.active;
        menuCommandsBtn.title = message.active
            ? 'Turn off Focus mode first to work with the menu commands'
            : 'The command each option of the menu runs (its MENUQQ member)';
    }
});
