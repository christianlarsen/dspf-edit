/*
    Christian Larsen, 2026
    "RPG structure"
    dspf-edit.record-preview-panel.ts
*/

import * as vscode from 'vscode';
import { FieldsPerRecord, FieldInfo, RefOverrides, DdsSize, DdsAttribute, AttributeWithIndicators, DdsIndicator, fieldsPerRecords, attributesFileLevel, records, getDefaultSize, getAvailableDisplayFormats, getSizeForFormat, SYSTEM_FIELD_PLACEHOLDER, groupIndicatorsByCondition } from '../dspf-edit.model/dspf-edit.model';
import { checkForEditorAndDocument, updateTreeProvider, applyWorkspaceEdit, applyDisplayFormatSplitEdit, isMenuImageDocument } from '../dspf-edit.utils/dspf-edit.helper';
import { getBackgroundColor, getDdsColorMap, getReferencedFieldColor } from '../dspf-edit.utils/dspf-edit.preview-colors';
import { getDecimalSeparators } from '../dspf-edit.utils/dspf-edit.decimal-format';
import { getDateSeparator } from '../dspf-edit.utils/dspf-edit.date-format';
import { UserEditDescription, getUserEditDescription } from '../dspf-edit.utils/dspf-edit.user-edit-codes';
import { getOverlaySubfilePair, getOverlayKeepOnSwitch } from '../dspf-edit.utils/dspf-edit.overlay-settings';
import { DdsTreeProvider, DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { ExtensionState } from '../dspf-edit.states/state';
import { HiddenGroups, PREVIEW_VIEW_TYPE, canHideGroups, hideOtherGroups, isHiddenTab, previewsInSeveralGroups, restoreGroups } from './dspf-edit.focus-layout';
import { isDefinedInSource } from '../dspf-edit.utils/dspf-edit.referenced-definition';
import { PositionedElement, planMoves, MIN_PLUS, MAX_PLUS } from '../dspf-edit.utils/dspf-edit.relative-move';
import { getMoveRelativeToFixed } from '../dspf-edit.utils/dspf-edit.move-settings';
import { LineChange, changesLines, shiftLine } from '../dspf-edit.utils/dspf-edit.line-shift';
import { getResolvedRef } from '../dspf-edit.ibmi/dspf-edit.ibmi-integration';
import { layoutSubfileInstances } from '../dspf-edit.utils/dspf-edit.subfile-layout';
import { parseChoiceText, choiceBlankLinesBefore } from '../dspf-edit.utils/dspf-edit.choice-text';
import { getDisplayType } from '../dspf-edit.utils/dspf-edit.display-type-settings';
import { FieldWidthInfo, resolveRecordSizeForFormat, filterForActiveFormat, pickForActiveFormat, parseWindowDefinition, rewriteWindowDefinition, describeRuntimeWindowPlacement, windowPositionFieldNames, WindowDefinition } from '../dspf-edit.parser/dspf-edit.parser';
import { editWindowTitleForRecord } from '../dspf-edit.commands/dspf-edit.window-title';
import { deleteUnusedWindowPositionFields } from '../dspf-edit.commands/dspf-edit.window-position-fields';
import { changeWindowPositionForRecord } from '../dspf-edit.commands/dspf-edit.window-resize';
import { describeFieldDefinition } from '../dspf-edit.commands/dspf-edit.hidden-fields';
import { getConstantTextFromUser, insertNewConstant, updateExistingConstant } from '../dspf-edit.commands/dspf-edit.edit-constant';
import { addFieldAtPosition } from '../dspf-edit.commands/dspf-edit.edit-field';
import { addColorToMultipleElements } from '../dspf-edit.commands/dspf-edit.add-color';
import { addAttributeToMultipleElements } from '../dspf-edit.commands/dspf-edit.add-attribute';
import { removeElements } from '../dspf-edit.commands/dspf-edit.remove-element';
import { copyFieldToPosition } from '../dspf-edit.commands/dspf-edit.copy-field';
import { copyConstantToPosition } from '../dspf-edit.commands/dspf-edit.copy-constant';
import { copyFormat, pasteFormat, getCopiedFormat } from '../dspf-edit.commands/dspf-edit.copy-format';
import { HorizontalAlignment, WindowAlignment, WINDOW_ALIGNMENTS, computeAlignedColumns, computeWindowAlignedPosition } from '../dspf-edit.utils/dspf-edit.alignment';
import { formatRowField, menuOptionOfConstant, findCmdPromptConstantLine, menuBottomLayout, menuLastTextRow } from '../dspf-edit.utils/dspf-edit.menu';
import { getMenuCommandsFor, getMenuCreateOptions, setMenuCreateOptions, menuPlacementRefusal } from '../dspf-edit.commands/dspf-edit.menu-members';
import { getIndicatorSets, saveIndicatorSet, deleteIndicatorSet } from '../dspf-edit.utils/dspf-edit.indicator-sets';

/**
 * Item sent to the webview for rendering (a single field or constant on the screen grid).
 */
/** The DSPF-edit manual, opened by the preview's "? Manual" button. */
const MANUAL_URL = 'https://christianlarsen.github.io/dspf-edit/';

interface PreviewItem {
    kind: 'field' | 'constant';
    name: string;
    text: string;
    row: number;
    col: number;
    length: number;
    lineIndex: number;
    color: string;
    highIntensity: boolean;
    reverseImage: boolean;
    blink: boolean;
    underline: boolean;
    columnSeparator: boolean;
    nonDisplay: boolean;
    /** Row/col offset that was added to place this item, so a drag-to-move can be converted back to record-local coordinates. */
    rowOffset: number;
    colOffset: number;
    /** True when this item belongs to the record overlaid *behind* a window, not the record being previewed. */
    isBackground: boolean;
    /** False for subfile page-repeat ghosts and background items: only the "real" instance can be clicked/dragged. */
    isInteractive: boolean;
    /** On a menu image, for an option number constant ("1.", "90. Sign Off"): its command, for the tooltip. */
    menuCommand?: string;
    /** True for input-capable fields (usage I or B), shown underlined instead of boxed. Always false for constants and output-only fields. */
    isInputCapable: boolean;
    /**
     * True when `isInputCapable`'s automatic underline actually applies. False only when a
     * CHGINPDFT keyword (with no parameters) coded on the field, its record, or the file — nearest
     * level wins — has suppressed that default; a field with its own DSPATR() naming UL is always
     * exempt from that suppression (see `isDefaultUnderlineSuppressed`), so this is otherwise always
     * true for an input-capable field.
     */
    hasDefaultUnderline: boolean;
    /**
     * True when this background item shares the *same* window as the record being previewed
     * (an auto-paired SFL/SFLCTL half, or the window's owner record) rather than belonging to a
     * genuinely different record positioned behind it. The window's own opaque frame is drawn over
     * "behind" background items (they're physically covered by the window), but same-window items
     * must be drawn on top of that frame fill, since they're part of the window's own content.
     */
    sameWindow?: boolean;
    /**
     * Which record this item belongs to — only set on a background item (see `isBackground`).
     * Drives the preview's double-click-to-switch gesture: double-clicking a dimmed background
     * item (e.g. an SFL detail record's own SFLCTL header, shown behind it automatically) retargets
     * the whole preview to that record, the same as picking it in the tree.
     */
    sourceRecord?: string;
    /**
     * True for a referenced field (REFFLD/position-29 `R`) not resolved yet, and not defined in the
     * source either (see isDefinedInSource): its real type/length live in the external database field. Rendered in a distinct color with a dashed box: as a
     * single placeholder character, or at the length coded in the source when there is one (see
     * hasCodedLength), instead of pretending to know its size.
     */
    isReferenced?: boolean;
    /**
     * True only for a field whose displayed width equals its raw DDS length one-to-one — a plain
     * alphanumeric or unedited numeric field, not referenced, not a system keyword (DATE, USER...),
     * and not carrying an editing mask (EDTCDE/EDTWRD widen the display beyond the raw length).
     * Drives whether the preview offers a drag handle on its right edge to resize it.
     */
    isResizable?: boolean;
    /** For a resizable field: the shortest length its own type allows (decimals + 1 for a numeric field with decimals, else 1). */
    minLength?: number;
    /**
     * True for a genuine constant literal (same gating as `isResizable` — not a system keyword).
     * Drives whether the preview offers a *second* drag handle, on the constant's left edge, to
     * grow/shrink its *leading* blank padding instead of its trailing one.
     */
    isResizableLeft?: boolean;
    /** For a left-resizable constant: the shortest length that doesn't eat into its own non-leading-blank text (mirrors `minLength`, from the other end). */
    minLengthLeft?: number;
    /**
     * A field's real DDS length/decimals, for display in the preview's selection bar — omitted
     * for constants and for a referenced field whose real length dspf-edit has no way to read
     * (see `isReferenced`), since there's nothing true to show there.
     */
    dataLength?: number;
    decimals?: number;
    /** For a referenced field, shown in the selection bar: resolved, defined in the source (see
     * isDefinedInSource) or still pending. Undefined for any other field, and for a constant. */
    reference?: 'resolved' | 'defined' | 'pending';
    /** A field's RANGE()/COMP()/VALUES() validity checks, formatted as they read in DDS source
     * (e.g. "VALUES(0 2 4 5 7 8)"), for display in the preview's selection bar. Undefined when the
     * field has none, or for a constant. */
    validityChecks?: string;
    /**
     * Only set on an item sent in the render message's `hiddenItems` list (one whose conditioning
     * indicators aren't satisfied right now, so it isn't on the screen): the condition it would
     * show on, as it reads in DDS (e.g. "shown on 61 N62", ORed groups joined by "or"). The preview
     * draws these as dotted, non-selectable "ghosts" only while its "Hidden" toggle is on.
     */
    hiddenReason?: string;
};

/** A rectangle in the coordinates of the canvas being drawn (the full display size). */
interface WindowFrame {
    row: number;
    col: number;
    rows: number;
    cols: number;
};

// A WINDOW(row col numRows numCols) keyword gives the *border's* corner and the *content* area's
// size. The content sits inset from the border: 1 row above/below, and 2 columns to the left and
// right (confirmed against real STRSDA output: the border sits at column 0, column 1 stays blank,
// and content starts at column 2 — symmetric on the right).
const WINDOW_BORDER_TOP = 1;
const WINDOW_BORDER_BOTTOM = 1;
const WINDOW_BORDER_LEFT = 2;
const WINDOW_BORDER_RIGHT = 2;

/** Placeholder character shown across a field's width, keyed by [isNumeric][usage]. */
const FIELD_USAGE_PLACEHOLDER: Record<'alpha' | 'numeric', Record<string, string>> = {
    alpha: { O: 'O', B: 'B', I: 'I' },
    numeric: { O: '6', B: '9', I: '3' }
};

/**
 * Whether a field is numeric, per DDS's own Type/decimal-positions default rules: 'A' is always
 * alphanumeric, anything else non-blank (Y, S, L, T, Z, ...) is always numeric. A blank Type is
 * ambiguous on its own — it's alphanumeric only when the decimal-positions column is also blank; a
 * blank Type with decimal positions given (even 0) is a plain zoned-numeric field.
 * @param type - DDS data type code (position 35), possibly blank
 * @param rawDecimals - The field's decimal positions as parsed, `undefined` when left blank
 */
function isNumericFieldType(type: string | undefined, rawDecimals: number | undefined): boolean {
    const trimmedType = (type || '').trim();
    return trimmedType !== '' ? trimmedType !== 'A' : rawDecimals !== undefined;
};

/**
 * Builds the placeholder text shown across a field's width, based on its data type and usage
 * (O=output, B=both, I=input), matching the classic screen-design-aid convention.
 * Falls back to the field name if the usage code isn't one of O/B/I.
 * @param name - Field name (used as a fallback label, and to detect a system keyword field)
 * @param type - DDS data type code; 'A' is always alphanumeric, anything else non-blank (Y, S, L,
 * T, Z, ...) is always numeric. A blank Type is DDS's own default and is ambiguous on its own —
 * it's alphanumeric only when the decimal-positions column is also blank; a blank Type with
 * decimal positions given (even 0) is a plain zoned-numeric field, so `decimals` disambiguates it.
 * @param usage - DDS usage code (O, B, I, H, ...)
 * @param length - Field length, i.e. how many placeholder characters to repeat
 * @param editWordMask - The field's EDTWRD() mask text, if any (e.g. '   .  ') — when present, its
 * blanks are filled with the placeholder character instead of just repeating it for `length`, so
 * an edited numeric field previews with its decimal point (or other insert characters) in place.
 * @param decimals - The field's decimal positions as parsed from the source, `undefined` when that
 * column was left blank — only consulted when `type` is blank (see above)
 */
function getFieldPlaceholderText(name: string, type: string | undefined, usage: string | undefined, length: number, editWordMask?: string | null, decimals?: number): string {
    const systemPlaceholder = SYSTEM_FIELD_PLACEHOLDER[name.trim().toUpperCase()];
    if (systemPlaceholder) {
        return systemPlaceholder;
    };

    const isNumeric = isNumericFieldType(type, decimals);
    // A blank usage column means Output — DDS's own default (see generateNewFieldLine, which
    // leaves it blank for that same reason) — not "no usage code".
    const usageCode = (usage || '').trim().toUpperCase() || 'O';
    const placeholderChar = FIELD_USAGE_PLACEHOLDER[isNumeric ? 'numeric' : 'alpha'][usageCode];

    if (!placeholderChar) {
        return name;
    };

    if (editWordMask) {
        return editWordMask.split('').map(ch => ch === ' ' ? placeholderChar : ch).join('');
    };

    return placeholderChar.repeat(Math.max(length, 1));
};

/**
 * Extracts a field's EDTWRD() mask (the text between its quotes), if it carries one.
 * @param attributes - The element's DDS attributes
 */
function getEditWordMask(attributes: AttributeWithIndicators[] | undefined): string | null {
    const attr = attributes?.find(a => /^EDTWRD\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    return attr.value.match(/^EDTWRD\(\s*'([^']*)'\s*\)$/i)?.[1] ?? null;
};

/**
 * Extracts a field's DFTVAL() default value text, if it carries one — confirmed against the manual:
 * on an output-capable (O/B) field, this is what IBM i itself displays on the first output
 * operation, before any program value overrides it, so the preview shows it instead of a guessed
 * placeholder. Mutually exclusive with DFT/EDTCDE/EDTWRD (the manual says so directly), so there's
 * never an editing mask to reconcile it with.
 * @param attributes - The field's active DDS attributes
 */
function getDefaultValueText(attributes: AttributeWithIndicators[] | undefined): string | null {
    const attr = attributes?.find(a => /^DFTVAL\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    return attr.value.match(/^DFTVAL\(\s*'([^']*)'\s*\)$/i)?.[1] ?? null;
};

/**
 * Fits a DFTVAL() value to a field's actual display width: DDS doesn't enforce the value to be
 * exactly the field's length, so a shorter one is padded (matching how the field's own blank
 * positions would show) and a longer one is truncated (all IBM i itself has room to store/display).
 * @param value - The raw DFTVAL() text
 * @param length - The field's display length
 */
function fitDefaultValueText(value: string, length: number): string {
    return value.length >= length ? value.slice(0, length) : value.padEnd(length, ' ');
};

/**
 * The standard DDS numeric edit codes: whether each inserts a thousands separator, and what (if
 * any) sign indicator it reserves room for. The separator/decimal-point characters themselves come
 * from the user's configured decimal format (see dspf-edit.utils/dspf-edit.decimal-format.ts,
 * driven by the IBM i's QDECFMT system value), not hardcoded here. Every edit code always inserts a
 * decimal point when the field has decimals and suppresses leading zeros — irrelevant to a generic
 * placeholder preview (there's no real value to format), which only needs the extra display
 * width/characters.
 * The DDS reference's own edit-code summary table (Table 6) shows N/O/P/Q as identical to
 * J/K/L/M in every column, including sign — but that table doesn't capture sign *position*, and
 * real STRSDA shows they differ there: J/K/L/M reserve the minus sign trailing (after the last
 * digit), N/O/P/Q reserve it leading (before the first digit) — confirmed against a real STRSDA
 * screenshot, not just the manual (see the mirror-STRSDA project guidance).
 */
const EDIT_CODE_INFO: Record<string, { comma: boolean; sign: '' | '-' | 'CR'; signLeading?: boolean }> = {
    '1': { comma: true, sign: '' },
    '2': { comma: true, sign: '' },
    '3': { comma: false, sign: '' },
    '4': { comma: false, sign: '' },
    A: { comma: true, sign: 'CR' },
    B: { comma: true, sign: 'CR' },
    C: { comma: false, sign: 'CR' },
    D: { comma: false, sign: 'CR' },
    J: { comma: true, sign: '-' },
    K: { comma: true, sign: '-' },
    L: { comma: false, sign: '-' },
    M: { comma: false, sign: '-' },
    N: { comma: true, sign: '-', signLeading: true },
    O: { comma: true, sign: '-', signLeading: true },
    P: { comma: false, sign: '-', signLeading: true },
    Q: { comma: false, sign: '-', signLeading: true }
};

/**
 * Extracts a field's EDTCDE() code, if it carries one. Recognizes every IBM i edit code: 1-4, A-D,
 * J-Q (the comma/decimal/sign codes), W and Y (the date-slash codes), and X and Z (see
 * getEditingMask for their masks, confirmed against real STRSDA) — plus the user-defined ones, 5-9
 * (see getUserEditCodeMask).
 * @param attributes - The element's DDS attributes
 */
function getEditCode(attributes: AttributeWithIndicators[] | undefined): string | null {
    const attr = attributes?.find(a => /^EDTCDE\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    return attr.value.match(/^EDTCDE\(\s*([1-9A-DJ-QWXYZ])/i)?.[1]?.toUpperCase() ?? null;
};

/**
 * Extracts a field's EDTCDE() floating currency symbol modifier, if it carries one — confirmed
 * against real STRSDA to add one extra display position (prefixed, to the left of the first digit),
 * unlike the asterisk-fill modifier which only substitutes a leading suppressed-zero digit without
 * changing the field's width at all. Only 1-4, A-D and J-Q support either modifier (see
 * getAvailableEditCodes in dspf-edit.add-editing-keywords.ts).
 * @param attributes - The element's DDS attributes
 */
function getEditCodeCurrencySymbol(attributes: AttributeWithIndicators[] | undefined): string | null {
    const attr = attributes?.find(a => /^EDTCDE\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    const modifier = attr.value.match(/^EDTCDE\(\s*[1-4A-DJ-Q]\s+(\S)\s*\)/i)?.[1];
    return modifier && modifier !== '*' ? modifier : null;
};

/** True when a field's EDTCDE() carries the asterisk-fill modifier (see getEditCodeCurrencySymbol). */
function hasEditCodeAsteriskFill(attributes: AttributeWithIndicators[] | undefined): boolean {
    const attr = attributes?.find(a => /^EDTCDE\(/i.test(a.value));
    return Boolean(attr && /^EDTCDE\(\s*[1-4A-DJ-Q]\s+\*\s*\)/i.test(attr.value));
};

/**
 * Digit-group sizes for EDTCDE(W) and EDTCDE(Y), keyed by the field's total digit length — per the
 * DDS reference's Table 6/7 footnotes, confirmed against real STRSDA. Unlike the comma/decimal codes
 * above, W/Y ignore decimal positions entirely: the grouping is based purely on total length, and a
 * '/' (or the configured date separator) is inserted between groups instead of a decimal point.
 * Lengths outside this table have no documented pattern and aren't previewed with a mask.
 */
const DATE_EDIT_CODE_DIGIT_GROUPS: Record<'W' | 'Y', Record<number, number[]>> = {
    W: { 5: [2, 3], 6: [4, 2], 7: [4, 3], 8: [4, 2, 2] },
    Y: { 3: [2, 1], 4: [2, 2], 5: [2, 2, 1], 6: [2, 2, 2], 7: [3, 2, 2], 8: [2, 2, 4] }
};

/**
 * Builds the slash-grouped mask for a field carrying EDTCDE(W) or EDTCDE(Y) — e.g. "  -  -  " for a
 * 6-digit field, matching STRSDA's "66-66-66" for EDTCDE(Y) and "6666-66" for EDTCDE(W).
 * @param length - The field's total digit length (decimals aren't used — see DATE_EDIT_CODE_DIGIT_GROUPS)
 * @param code - 'W' or 'Y'
 */
function getDateEditCodeMask(length: number, code: 'W' | 'Y'): string | null {
    const groups = DATE_EDIT_CODE_DIGIT_GROUPS[code][length];
    if (!groups) {
        return null;
    };

    return groups.map(size => ' '.repeat(size)).join(getDateSeparator());
};

/**
 * Resolves what a constant should render as, for the two forms of a DDS system keyword coded bare,
 * unquoted, in a constant's position: the plain word (DATE, TIME, USER, SYSNAME — via
 * SYSTEM_FIELD_PLACEHOLDER) and DATE's own parenthesized keyword-call form
 * (DATE([*JOB|*SYS] [*Y|*YY])). Confirmed against real STRSDA: unlike the plain word, DATE(...)
 * shows no separators by itself — "DDDDDD" for the default 2-digit year (*Y), "DDDDDDDD" for
 * *YY — only gaining them when the constant also carries EDTCDE(Y) or EDTCDE(W) on its own
 * attribute line, exactly like a numeric field's edit code (see getEditCodeMask). Returns
 * undefined when `name` is neither form, so the caller falls back to the literal constant text.
 * @param name - The constant's stored name/text (already quote-stripped)
 * @param attributes - The constant's own DDS attributes (for a possible EDTCDE)
 */
function getSystemConstantText(name: string, attributes: AttributeWithIndicators[] | undefined): string | undefined {
    const upper = name.trim().toUpperCase();
    const bare = SYSTEM_FIELD_PLACEHOLDER[upper];
    if (bare) {
        return bare;
    };

    const dateMatch = upper.match(/^DATE\(([^)]*)\)$/);
    if (!dateMatch) {
        return undefined;
    };

    const length = /\*YY\b/.test(dateMatch[1]) ? 8 : 6;
    const code = getEditCode(attributes);
    const mask = code ? getEditCodeMask(length, 0, code) : null;
    return (mask ?? ' '.repeat(length)).split('').map(ch => ch === ' ' ? 'D' : ch).join('');
};

/**
 * Builds an EDTWRD-mask-shaped string (blanks mark digit positions, everything else is literal)
 * for a field carrying EDTCDE(code), from the standard DDS edit-code table above — the same extra
 * width (commas, decimal point, sign) SDA/RDi reserve when previewing an edited numeric field.
 * @param length - The field's digit length
 * @param decimals - The field's decimal positions
 * @param code - The EDTCDE code (1-4, A-D, J-Q, W, Y)
 */
function getEditCodeMask(length: number, decimals: number, code: string): string | null {
    if (code === 'W' || code === 'Y') {
        return getDateEditCodeMask(length, code);
    };

    const info = EDIT_CODE_INFO[code];
    if (!info) {
        return null;
    };

    const { thousands, decimal } = getDecimalSeparators();
    const intDigits = Math.max(length - decimals, 1);
    let mask = '';
    for (let i = 0; i < intDigits; i++) {
        const remaining = intDigits - i;
        if (info.comma && i > 0 && remaining % 3 === 0) {
            mask += thousands;
        };
        mask += ' ';
    };
    if (decimals > 0) {
        mask += decimal + ' '.repeat(decimals);
    };
    mask = info.signLeading ? info.sign + mask : mask + info.sign;

    return mask;
};

/** A literal blank inside a mask — a plain space there would mean "digit position" instead. */
const MASK_LITERAL_BLANK = '\u00a0';

/**
 * Cuts a CRTEDTD integer or fraction mask down to the given number of digit positions, keeping the
 * insert characters between them: an integer mask is consumed from its right end (so only the
 * separators that fall between the field's own digits survive), a fraction mask from its left. In
 * these masks a blank or a '0' is a digit position ('0' only marks where zero suppression stops,
 * which a placeholder preview doesn't simulate), '&' is a literal blank and anything else is
 * inserted as is. A field with more digits than the mask covers just gets plain digits beyond it.
 * @param mask - The mask as defined in the edit description, null for *NONE
 * @param digits - How many digit positions the field has on this side of the decimal point
 * @param fromRight - True for an integer mask, false for a fraction mask
 */
function fitUserEditMask(mask: string | null, digits: number, fromRight: boolean): string {
    const chars = (mask ?? '').split('');
    const ordered = fromRight ? chars.reverse() : chars;
    const fitted: string[] = [];
    let remaining = digits;
    for (const ch of ordered) {
        if (remaining === 0) {
            break;
        };
        const isDigit = ch === ' ' || ch === '0';
        fitted.push(isDigit ? ' ' : ch === '&' ? MASK_LITERAL_BLANK : ch);
        remaining -= isDigit ? 1 : 0;
    };
    fitted.push(...' '.repeat(remaining));

    return (fromRight ? fitted.reverse() : fitted).join('');
};

/**
 * Builds an EDTWRD-mask-shaped string for a field carrying a user-defined edit code, EDTCDE(5)
 * through EDTCDE(9), from its edit description as fetched from the IBM i. Unlike the IBM i edit
 * codes, these ignore QDECFMT: confirmed against real STRSDA, a 6,2 field with the IBM-supplied
 * QEDIT5 shows "9,999.99CR" on a system where EDTCDE(A) shows "9.999,99CR".
 * @param length - The field's digit length
 * @param decimals - The field's decimal positions
 * @param description - The edit description for this field's edit code
 */
function getUserEditCodeMask(length: number, decimals: number, description: UserEditDescription): string {
    const literal = (text: string) => text.replace(/ /g, MASK_LITERAL_BLANK);
    const statusWidth = Math.max(description.negativeStatus.length, description.positiveStatus.length);

    let mask = literal(description.leftConstant) + literal(description.currencySymbol);
    mask += fitUserEditMask(description.integerMask, Math.max(length - decimals, 1), true);
    if (decimals > 0) {
        mask += literal(description.decimalPoint) + fitUserEditMask(description.fractionMask, decimals, false);
    };
    mask += literal(description.negativeStatus.padEnd(statusWidth, ' ')) + literal(description.rightConstant);

    return mask;
};

/**
 * Determines the extra width IBM i itself reserves for an *unedited* numeric field (no EDTCDE/
 * EDTWRD) — confirmed against real STRSDA and the DDS reference's own "Default (blank)" and
 * per-keyboard-shift display-length rules:
 * - Blank Type with decimal positions given (even 0) defaults to signed numeric (S) when no editing
 *   keyword is present (an editing keyword would instead default it to numeric-only (Y), but then
 *   `editingMask` wouldn't be null and this function wouldn't run).
 * - An input-capable (I/B) signed numeric (S) field always reserves one extra trailing position for
 *   a minus sign, regardless of decimal positions — and never shows a decimal point on screen (the
 *   manual is explicit that IBM i performs no decimal alignment for S fields).
 * - An input-capable numeric-only (Y) or numeric-shift (N) field instead reserves one extra position
 *   for the decimal point, but only when it actually has decimal positions — no sign position at all.
 * - An output-only field never gets an extra position, whatever its shift.
 * @param type - DDS data type code (position 35), possibly blank
 * @param usage - DDS usage code (O, B, I, H, ...)
 * @param length - The field's digit length
 * @param rawDecimals - The field's decimal positions as parsed, `undefined` when left blank
 */
function getUneditedNumericMask(type: string | undefined, usage: string | undefined, length: number, rawDecimals: number | undefined): string | null {
    if (!isNumericFieldType(type, rawDecimals)) {
        return null;
    };

    const usageCode = (usage || '').trim().toUpperCase() || 'O';
    if (usageCode !== 'I' && usageCode !== 'B') {
        return null;
    };

    const shift = (type || '').trim().toUpperCase() || 'S';
    if (shift === 'S') {
        return ' '.repeat(Math.max(length, 1)) + '-';
    };

    const decimals = rawDecimals ?? 0;
    if ((shift === 'Y' || shift === 'N') && decimals > 0) {
        const intDigits = Math.max(length - decimals, 1);
        return ' '.repeat(intDigits) + getDecimalSeparators().decimal + ' '.repeat(decimals);
    };

    return null;
};

/**
 * Fixed separator for every TIMFMT() format except *HMS, which is the only one TIMSEP() can override
 * — the manual is explicit that *ISO/*USA/*EUR/*JIS "have fixed separators" and reject TIMSEP.
 * *USA's own "hh:mm AM/PM" doesn't fit the plain hh-sep-mm-sep-ss shape (see getTimeFormatMask), but
 * still needs its fixed ':' between hours and minutes.
 */
const FIXED_TIME_FORMAT_SEPARATOR: Record<string, string> = { '*ISO': '.', '*USA': ':', '*EUR': '.', '*JIS': ':' };

/**
 * Resolves a Type-T field's TIMFMT() format name, defaulting to *ISO per the manual ("If you do not
 * specify the TIMFMT keyword, the default is *ISO") — applies even with no TIMFMT() at all, matching
 * how an unedited numeric field still gets a default mask (see getUneditedNumericMask).
 * @param attributes - The field's active DDS attributes
 */
function getTimeFormat(attributes: AttributeWithIndicators[] | undefined): string {
    const attr = attributes?.find(a => /^TIMFMT\(/i.test(a.value));
    const format = attr?.value.match(/^TIMFMT\(\s*(\*\w+)\s*\)$/i)?.[1]?.toUpperCase();
    return format ?? '*ISO';
};

/**
 * Resolves the separator character for a Type-T field under the given TIMFMT() format: only *HMS
 * allows TIMSEP() to override it (a custom character, or *JOB — which the manual says the HLL/
 * application treat as a colon, there being no real job attribute to read here). Every other format
 * uses its own fixed separator (see FIXED_TIME_FORMAT_SEPARATOR).
 * @param attributes - The field's active DDS attributes
 * @param format - This field's resolved TIMFMT() format (see getTimeFormat)
 */
function getTimeSeparator(attributes: AttributeWithIndicators[] | undefined, format: string): string {
    if (format !== '*HMS') {
        return FIXED_TIME_FORMAT_SEPARATOR[format] ?? ':';
    };

    const attr = attributes?.find(a => /^TIMSEP\(/i.test(a.value));
    const sepMatch = attr?.value.match(/^TIMSEP\(\s*'(.)'\s*\)$/i);
    return sepMatch?.[1] ?? ':';
};

/**
 * Builds an EDTWRD-mask-shaped string (blanks mark digit positions, everything else is literal) for
 * a Type-T (time) field, per its resolved TIMFMT()/TIMSEP() — e.g. "  :  :  " for *HMS with the
 * default colon. *USA's "hh:mm AM/PM" has no real data to preview for the AM/PM half (this is a
 * placeholder, not a live value), so those two positions are left as ordinary blanks like the digits
 * around them — only the fixed ':' between hours and minutes is shown.
 * @param attributes - The field's active DDS attributes
 */
function getTimeFormatMask(attributes: AttributeWithIndicators[] | undefined): string {
    const format = getTimeFormat(attributes);
    const separator = getTimeSeparator(attributes, format);
    return format === '*USA' ? `  ${separator}     ` : `  ${separator}  ${separator}  `;
};

/**
 * Resolves the mask that determines a numeric field's placeholder text and extra display width
 * beyond its raw DDS length — an explicit EDTWRD (takes precedence, since DDS doesn't allow both on
 * the same field), a standard EDTCDE code, or — when neither is present — the extra sign/decimal-
 * point position IBM i itself reserves for an unedited numeric field (see getUneditedNumericMask).
 * @param attributes - The element's DDS attributes
 * @param type - DDS data type code (position 35), possibly blank
 * @param usage - DDS usage code (O, B, I, H, ...)
 * @param length - The field's digit length (post REFFLD resolution, if applicable)
 * @param decimals - The field's decimal positions (post REFFLD resolution, if applicable)
 * @param rawDecimals - The field's decimal positions as parsed, `undefined` when left blank
 */
function getEditingMask(attributes: AttributeWithIndicators[] | undefined, type: string | undefined, usage: string | undefined, length: number, decimals: number, rawDecimals: number | undefined): string | null {
    // A time field's separators show regardless of usage (unlike an unedited numeric's sign/decimal
    // point, which is an input-only convention) — DDS itself never allows EDTWRD/EDTCDE on Type T, so
    // this always wins outright rather than needing to fall through the checks below.
    if ((type || '').trim().toUpperCase() === 'T') {
        return getTimeFormatMask(attributes);
    };

    const wordMask = getEditWordMask(attributes);
    if (wordMask) {
        return wordMask;
    };

    const code = getEditCode(attributes);
    if (code) {
        // Confirmed against real STRSDA: an EDTCDE previews the same on an input-capable (I/B)
        // field as on an output one — a 6,2 B field shows "9.999,99" with EDTCDE(1), "9.999,99-"
        // with EDTCDE(J), "9.999,99CR" with EDTCDE(A), "-9.999,99" with EDTCDE(N), "$9.999,99-"
        // with EDTCDE(J $) and "99-99-99" with EDTCDE(Y).
        if (code === 'W' || code === 'Y') {
            return getDateEditCodeMask(length, code);
        };
        // Z adds no comma, sign or decimal point regardless of decimals or usage — confirmed
        // against real STRSDA: a 6,2 field shows "666666" as output and "999999" as B. X is treated
        // the same way; STRSDA itself rejects it as a nonexistent code, so there's nothing to
        // mirror there.
        if (code === 'X' || code === 'Z') {
            return null;
        };

        // A user-defined code's editing only exists as an object on the IBM i (QEDIT5-QEDIT9), so
        // until it's been fetched from there the field previews as unedited, under the Y shift.
        if (/[5-9]/.test(code)) {
            const description = getUserEditDescription(code);
            return description
                ? getUserEditCodeMask(length, decimals, description)
                : getUneditedNumericMask('Y', usage, length, rawDecimals);
        };

        const baseMask = getEditCodeMask(length, decimals, code);
        // Asterisk fill (confirmed against real STRSDA) substitutes the leading suppressed-zero
        // digit with a literal '*' rather than adding width — replacing the mask's first blank
        // (its first digit position, skipping past any fixed leading sign character) does that.
        const withAsterisk = baseMask && hasEditCodeAsteriskFill(attributes) ? baseMask.replace(' ', '*') : baseMask;
        const currency = getEditCodeCurrencySymbol(attributes);
        return currency && withAsterisk ? currency + withAsterisk : withAsterisk;
    };

    return getUneditedNumericMask(type, usage, length, rawDecimals);
};

/**
 * How many positions a field takes on the screen, as the preview draws it: for the parser, so that a
 * "+n" after it counts from its end (see setFieldWidthResolver). Only for an edited or input-capable
 * numeric field, the ones wider than their length; undefined for any other, whose length is counted.
 * A referenced field counts only once resolved.
 * @param field - The field, with its keywords
 */
export function displayedFieldWidth(field: FieldWidthInfo): number | undefined {
    const attributes = field.keywords.map(value => ({ value, lineIndex: 0, lastLineIndex: 0 }));
    // A field wrapped on several lines, or a selection field, isn't drawn as one run of characters
    if (getContinuedFieldWidth(attributes) !== null || isChoiceField(attributes) || getDefaultValueText(attributes) !== null) {
        return undefined;
    };

    const documentUri = ExtensionState.lastDdsDocument?.uri.toString();
    const resolved = field.referenced && documentUri
        ? getResolvedRef(documentUri, field.recordName, field.name, field.refOverrides)
        : undefined;
    // Until resolved, only a length of its own in the source tells how wide it is
    if (field.referenced && !resolved && !hasCodedLength(field.refOverrides)) {
        return undefined;
    };

    const length = resolved?.length ?? field.length;
    const rawDecimals = resolved?.decimals ?? field.decimals;
    const type = resolved?.type ?? field.type;
    const mask = getEditingMask(attributes, type, field.usage, length, rawDecimals ?? 0, rawDecimals);
    return mask ? mask.length : undefined;
};

/**
 * Whether a referenced field has a length of its own in the source (positions 30-34): a plain number
 * replaces the referenced field's length, so it's known before resolving. A +n/-n change isn't.
 * @param overrides - The field's overrides of the referenced field
 */
function hasCodedLength(overrides: RefOverrides | undefined): boolean {
    return overrides?.length !== undefined;
};

/**
 * Extracts a field's CNTFLD() continuation width, if it carries one — the number of characters
 * shown per line before wrapping to the next row (same column) for a field too long to fit on one line.
 * @param attributes - The element's DDS attributes
 */
function getContinuedFieldWidth(attributes: AttributeWithIndicators[] | undefined): number | null {
    const attr = attributes?.find(a => /^CNTFLD\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    const width = attr.value.match(/^CNTFLD\(\s*(\d+)\s*\)$/i)?.[1];
    return width ? Number(width) : null;
};

/** True when a field carries SNGCHCFLD or MLTCHCFLD (a single- or multiple-choice selection field). */
function isChoiceField(attributes: AttributeWithIndicators[] | undefined): boolean {
    return Boolean(attributes?.some(attr => /^(SNGCHCFLD|MLTCHCFLD)\b/i.test(attr.value)));
};

/** A selection field's choice-list arrangement: how many choices per row/column, the gap between columns, and whether it shows selection indicators. */
interface ChoiceLayout {
    numCols?: number;
    numRows?: number;
    gutter: number;
    /** Radio buttons (SNGCHCFLD) or check boxes (MLTCHCFLD) on a graphical display: *SLTIND, the default for both. */
    selectionIndicators: boolean;
    multiple: boolean;
};

/**
 * Extracts a SNGCHCFLD/MLTCHCFLD field's layout parameters — *NUMCOL (n choices per row, filling
 * row by row) or *NUMROW (n choices per column, filling column by column); DDS treats the two as
 * mutually exclusive. *GUTTER sets the blank space between columns (DDS default: 3). With neither
 * *NUMCOL nor *NUMROW coded, the field's own default is a single vertical column.
 * @param attributes - The field's DDS attributes
 */
function getChoiceLayout(attributes: AttributeWithIndicators[] | undefined): ChoiceLayout {
    const attr = attributes?.find(a => /^(SNGCHCFLD|MLTCHCFLD)\b/i.test(a.value));
    if (!attr) { return { gutter: 3, selectionIndicators: true, multiple: false }; };

    const numCols = attr.value.match(/\*NUMCOL\s+(\d+)/i)?.[1];
    const numRows = attr.value.match(/\*NUMROW\s+(\d+)/i)?.[1];
    const gutter = attr.value.match(/\*GUTTER\s+(\d+)/i)?.[1];

    return {
        numCols: numCols ? Number(numCols) : undefined,
        numRows: numRows ? Number(numRows) : undefined,
        gutter: gutter ? Number(gutter) : 3,
        selectionIndicators: !/\*NOSLTIND\b/i.test(attr.value),
        multiple: /^MLTCHCFLD\b/i.test(attr.value)
    };
};

/** One CHOICE() option belonging to a SNGCHCFLD/MLTCHCFLD field, in source order. */
interface ChoiceOption {
    number: string;
    /** The text as shown, without the mnemonic's `>` (see parseChoiceText). */
    text: string;
    /** Position of the mnemonic character in `text`, if the choice has one. */
    mnemonicIndex?: number;
    /** CHOICE(... *SPACEB): a blank line before it. */
    spaceBefore: boolean;
    lineIndex: number;
};

/**
 * Extracts a selection field's CHOICE() options, in source order — the same order a real 5250
 * lists them in (confirmed against STRSDA), one per line as "N. text", below/right of the field's
 * own input box. Only a literal 'text' choice can be shown; a program-to-system field reference
 * (&fieldname) has no compile-time value, so it falls back to showing the field name itself.
 * @param attributes - The field's DDS attributes
 */
function getChoiceOptions(attributes: AttributeWithIndicators[] | undefined): ChoiceOption[] {
    if (!attributes) { return []; };

    const options: ChoiceOption[] = [];
    for (const attr of attributes) {
        const match = attr.value.match(/^CHOICE\(\s*(\d+)\s+(.+?)\)\s*;?$/i);
        if (!match) { continue; };

        const [, number, rest] = match;
        const quoted = rest.match(/^'((?:[^']|'')*)'/);
        const spaceBefore = /\*SPACEB\b/i.test(quoted ? rest.substring(quoted[0].length) : rest);
        if (quoted) {
            const { text, mnemonicIndex } = parseChoiceText(quoted[1].replace(/''/g, "'"));
            options.push({ number, text, mnemonicIndex, spaceBefore, lineIndex: attr.lineIndex });
        } else {
            const text = rest.replace(/\*SPACEB\b/i, '').replace(/^&/, '').trim();
            options.push({ number, text, spaceBefore, lineIndex: attr.lineIndex });
        };
    };
    return options;
};

/**
 * Determines the display color for a field/constant based on its COLOR() DDS keyword, if any —
 * falling back to white (not the default green) when DSPATR(HI) is set without an explicit color,
 * matching a real 5250 display.
 * @param attributes - The element's DDS attributes
 * @param highIntensity - Whether the element also carries DSPATR(HI)
 * @returns A CSS color string
 */
function getDisplayColor(attributes: AttributeWithIndicators[] | undefined, highIntensity: boolean): string {
    const ddsColorMap = getDdsColorMap();
    const colorAttr = attributes?.find(attr => /^COLOR\([A-Z]{3}\)$/.test(attr.value));
    if (!colorAttr) {
        return highIntensity ? ddsColorMap.WHT : ddsColorMap.GRN;
    };

    const code = colorAttr.value.match(/^COLOR\(([A-Z]{3})\)$/)?.[1];
    return (code && ddsColorMap[code]) || (highIntensity ? ddsColorMap.WHT : ddsColorMap.GRN);
};

/**
 * Checks whether a field/constant carries a given display attribute in any of its DSPATR()
 * keywords. DDS allows several attributes in one keyword — DSPATR(RI HI) is the same as coding
 * DSPATR(RI) and DSPATR(HI) separately (DDS reference, DSPATR keyword).
 * @param attributes - The element's DDS attributes
 * @param code - The two-letter DSPATR code to look for (HI, RI, BL, UL, ND, CS)
 */
function hasDisplayAttribute(attributes: AttributeWithIndicators[] | undefined, code: string): boolean {
    return Boolean(attributes?.some(attr => {
        const codes = attr.value.match(/^DSPATR\(\s*([^)&]*?)\s*\)$/i)?.[1];
        return codes !== undefined && codes.toUpperCase().split(/\s+/).includes(code);
    }));
};

/**
 * Groups an attribute's DDS keyword for the "no indicator simulation" fallback: all COLOR() lines
 * are alternatives for the same thing (only one color can apply), while each distinct DSPATR()
 * code is its own independent flag.
 * @param value - The attribute's raw keyword text (e.g. "COLOR(BLU)", "DSPATR(HI)")
 */
function attributeGroupKey(value: string): string {
    const upper = value.toUpperCase();
    return upper.startsWith('COLOR(') ? 'COLOR' : upper;
};

/**
 * Finds the record's WINDOW() keyword, if any. When the record is conditioned by more than one
 * display format (one WINDOW() line per format), picks the one matching activeFormat.
 * @param recordName - Name of the record to inspect
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function findWindowAttribute(recordName: string, activeFormat?: string): (WindowDefinition & { lineIndex: number; hasOwnMessageLine: boolean }) | undefined {
    const record = fieldsPerRecords.find(r => r.record === recordName);
    const candidates = record?.attributes?.filter(a => a.value.toUpperCase().startsWith('WINDOW(')) ?? [];
    const attr = pickForActiveFormat(candidates, activeFormat);
    if (!attr) {
        return undefined;
    };

    const definition = parseWindowDefinition(attr.value);
    if (!definition) {
        return undefined;
    };

    // Per the DDS reference (WINDOW keyword, "MSGLIN parameter"): a window's own last content line
    // is reserved as its message line by default — *NOMSGLIN is what opts OUT of that, moving error
    // messages back to the bottom of the physical display (or MSGLOC) instead.
    const hasOwnMessageLine = !/\*NOMSGLIN\b/i.test(definition.options);

    return {
        ...definition,
        lineIndex: attr.lineIndex,
        hasOwnMessageLine
    };
};

/** A window's title, extracted from its WDWTITLE() keyword. */
interface WindowTitle {
    /** The text to show; empty for a title taken from a field */
    text: string;
    /** The P field the program fills the title with, (*TEXT &FIELD): drawn as a dotted box, since its text is only known at run time */
    field?: string;
    /** That field's length, for the box's width (the window's width when the field isn't defined) */
    fieldLength?: number;
    /** How that field is defined, e.g. "20A P", for the box's tooltip */
    fieldDefinition?: string;
    position: 'TOP' | 'BOTTOM';
    align: 'LEFT' | 'CENTER' | 'RIGHT';
    /** The title's own *COLOR code (e.g. "GRN"), if coded — defaults to the border's color otherwise. */
    color?: string;
    /** The title's own *DSPATR codes, if coded — defaults to the border's display attributes otherwise. */
    dspatr?: string[];
};

/**
 * Parses one WDWTITLE(...) keyword's raw value — whichever parameters it specifies (at least one is
 * required, so any of these may be missing).
 * Handles the form WDWTITLE([(*TEXT 'title text')] [(*COLOR c)] [(*DSPATR a...)]
 * [*LEFT|*CENTER|*RIGHT] [*TOP|*BOTTOM]).
 * @param value - The raw WDWTITLE(...) keyword text
 */
function parseWdwTitleParams(value: string): {
    text?: string;
    field?: string;
    position: 'TOP' | 'BOTTOM';
    align?: 'LEFT' | 'CENTER' | 'RIGHT';
    color?: string;
    dspatr?: string[];
} {
    const upperValue = value.toUpperCase();
    // A quote in the text is written twice (''); a P field (*TEXT &FIELD) has no text to show,
    // and STRSDA shows nothing in the border for it either.
    const text = value.match(/\(\s*\*TEXT\s+'((?:[^']|'')*)'\s*\)/i)?.[1]?.replace(/''/g, "'");
    const field = value.match(/\(\s*\*TEXT\s+&([A-Za-z@#$][A-Za-z0-9@#$_]*)\s*\)/i)?.[1]?.toUpperCase();
    const position = upperValue.includes('*BOTTOM') ? 'BOTTOM' : 'TOP';
    const align = upperValue.includes('*RIGHT') ? 'RIGHT'
        : upperValue.includes('*LEFT') ? 'LEFT'
        : upperValue.includes('*CENTER') ? 'CENTER'
        : undefined;
    const color = upperValue.match(/\(\s*\*COLOR\s+(\w+)\s*\)/)?.[1];
    const dspatrList = upperValue.match(/\(\s*\*DSPATR((?:\s+\w+)+)\s*\)/)?.[1];
    const dspatr = dspatrList ? dspatrList.trim().split(/\s+/) : undefined;

    return { text, field, position, align, color, dspatr };
};

/**
 * Finds and parses the record's WDWTITLE() keyword(s), if any — at most one title per border (top
 * and bottom), since a window can carry e.g. its name centered on top and a function-key hint on
 * the bottom border. DDS allows more than one WDWTITLE on a record, combining the parameters of
 * those in effect; when two specify the *same* parameter, the first one wins — applied here per
 * border. When the record shares its window with another record (WINDOW(other-record-name), or an
 * SFL/SFLCTL pair where only one side declares the window), the titles are commonly only present
 * on that owner record — falls back to it if the record itself has none. When a border's title is
 * conditioned by more than one display format (one WDWTITLE() per format), keeps the one(s)
 * matching activeFormat.
 * @param recordName - Name of the record to inspect
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function findWindowTitles(recordName: string, activeFormat?: string): WindowTitle[] {
    const ownerName = getEffectiveSize(recordName, activeFormat)?.sharedFromRecord;

    for (const name of ownerName ? [recordName, ownerName] : [recordName]) {
        const rec = fieldsPerRecords.find(r => r.record === name);
        const candidates = (rec?.attributes?.filter(a => a.value.toUpperCase().startsWith('WDWTITLE(')) ?? [])
            .map(attr => ({ displayFormat: attr.displayFormat, params: parseWdwTitleParams(attr.value) }));

        const titles: WindowTitle[] = [];
        for (const position of ['TOP', 'BOTTOM'] as const) {
            const forPosition = candidates.filter(c => c.params.position === position);
            // Same selection as pickForActiveFormat, but keeping every candidate of the chosen
            // format rather than just the first, so they can be combined below.
            const chosenFormat = pickForActiveFormat(forPosition, activeFormat)?.displayFormat;
            const inEffect = forPosition.filter(c => c.displayFormat === chosenFormat).map(c => c.params);

            const text = inEffect.find(p => p.text !== undefined)?.text;
            const field = text === undefined ? inEffect.find(p => p.field)?.field : undefined;
            if (text === undefined && !field) {
                continue;
            };
            const fieldInfo = field ? rec?.fields.find(f => f.name.toUpperCase() === field) : undefined;

            // Per the DDS reference: centered by default when embedded in the top border, left-aligned
            // by default in the bottom border — *LEFT/*RIGHT/*CENTER always overrides either default.
            const align = inEffect.find(p => p.align)?.align ?? (position === 'BOTTOM' ? 'LEFT' : 'CENTER');
            const color = inEffect.find(p => p.color)?.color;
            const dspatr = inEffect.find(p => p.dspatr)?.dspatr;

            titles.push({
                text: text ?? '',
                field,
                fieldLength: fieldInfo?.length,
                fieldDefinition: fieldInfo ? describeFieldDefinition(fieldInfo) : undefined,
                position, align, color, dspatr
            });
        };

        if (titles.length > 0) {
            return titles;
        };
    };

    return [];
};

/**
 * Resolves a window title's final on-screen appearance: its own *COLOR/*DSPATR when coded on the
 * WDWTITLE() keyword itself, defaulting to the border's own otherwise (per the DDS reference) — and
 * whether it gets a padding space on each side, which DDS only adds when the title specifies a
 * color or display attribute of its own; otherwise the border characters flow right up to the
 * title's first/last character.
 * @param title - The parsed WDWTITLE() info
 * @param border - The window's resolved border (see `resolveWindowBorder`)
 */
function resolveTitleAppearance(title: WindowTitle, border: WindowBorder): WindowTitle & {
    hexColor: string;
    reverseImage: boolean;
    highIntensity: boolean;
    underline: boolean;
    blink: boolean;
    padded: boolean;
} {
    const dspatr = title.dspatr;
    return {
        ...title,
        hexColor: (title.color && getDdsColorMap()[title.color]) || border.color,
        reverseImage: dspatr ? dspatr.includes('RI') : border.reverseImage,
        highIntensity: dspatr ? dspatr.includes('HI') : border.highIntensity,
        underline: dspatr ? dspatr.includes('UL') : border.underline,
        blink: dspatr ? dspatr.includes('BL') : border.blink,
        padded: Boolean(title.color || dspatr)
    };
};

/** A window's resolved border: color, display attributes, and its 8 border characters (WDWBORDER). */
interface WindowBorder {
    color: string;
    reverseImage: boolean;
    highIntensity: boolean;
    underline: boolean;
    blink: boolean;
    chars: string[];
};

// WDWBORDER's own default when no *CHAR is coded at any level (DDS reference): period for the top
// border/corners, colon for the sides/bottom corners. Order: top-left, top, top-right, left, right,
// bottom-left, bottom, bottom-right.
const DEFAULT_WDWBORDER_CHARS = ['.', '.', '.', ':', ':', ':', '.', ':'];

/** WDWBORDER's own default color when none is coded at any level. */
const DEFAULT_WDWBORDER_COLOR = 'BLU';

/**
 * Parses the *COLOR/*DSPATR/*CHAR parameters out of one WDWBORDER(...) keyword's raw value —
 * whichever subset it specifies (at least one is required, but never all three).
 * @param value - The raw WDWBORDER(...) keyword text
 */
function parseWdwBorderParams(value: string): { color?: string; dspatr?: string[]; chars?: string[] } {
    const color = value.match(/\(\s*\*COLOR\s+(\w+)\s*\)/i)?.[1]?.toUpperCase();
    const dspatrList = value.match(/\(\s*\*DSPATR((?:\s+\w+)+)\s*\)/i)?.[1];
    const dspatr = dspatrList ? dspatrList.trim().toUpperCase().split(/\s+/) : undefined;
    const charText = value.match(/\(\s*\*CHAR\s+'([^']*)'\s*\)/i)?.[1];
    const chars = charText !== undefined ? [...charText.padEnd(8, ' ')].slice(0, 8) : undefined;

    return { color, dspatr, chars };
};

/**
 * Combines every active WDWBORDER() candidate at one level (the file's, or one record's) into a
 * single set of parameters — DDS allows more than one WDWBORDER at the same level, combining
 * whichever parameters each one specifies; when two specify the *same* parameter, the first wins.
 * @param values - Raw WDWBORDER(...) keyword texts, in source order
 */
function combineWdwBorderLevel(values: string[]): { color?: string; dspatr?: string[]; chars?: string[] } {
    let color: string | undefined;
    let dspatr: string[] | undefined;
    let chars: string[] | undefined;

    for (const value of values) {
        const parsed = parseWdwBorderParams(value);
        color = color ?? parsed.color;
        dspatr = dspatr ?? parsed.dspatr;
        chars = chars ?? parsed.chars;
    };

    return { color, dspatr, chars };
};

/** A single function-key command: CAxx/CFxx (numbered), or HELP/PAGEDOWN/PAGEUP (a dedicated
 * keyboard key rather than an Fnn slot — PAGEDOWN/PAGEUP are DDS's own names for ROLLUP/ROLLDOWN,
 * which the manual says "function like CF keys"), as relevant to the preview's legend. */
interface FunctionKeyCommand {
    type: 'CA' | 'CF' | 'HELP' | 'PAGEDOWN' | 'PAGEUP';
    /** For CA/CF, the 2-digit key number; for HELP/PAGEDOWN/PAGEUP, the type name itself, since
     * there's at most one of each per record and it needs no numeric slot to stay unique. */
    keyNumber: string;
    description: string;
    /** The response indicator IBM i turns on when the key is pressed at runtime (the first `nn` in
     * `HELP(nn 'text')`/`PAGEDOWN(nn 'text')`/`PAGEUP(nn 'text')`) — only captured for these three,
     * whose Fnn-less label has nowhere else to show it (see getVisibleFunctionKeys). */
    responseIndicator?: string;
    indicators?: DdsIndicator[];
    displayFormat?: string;
};

/**
 * Parses CAxx()/CFxx() key command lines out of an arbitrary attribute list (a record's own, or the
 * file's) — same format `dspf-edit.add-keys.ts` generates/reads, kept independent since this also
 * needs each command's own indicators/display-format condition, which that command's own model
 * doesn't carry (it's only used there for a flat "current commands" summary). Also picks up
 * HELP()/PAGEDOWN()/PAGEUP(), which the manual documents with the identical `(nn 'text')` form (e.g.
 * "HELP(01 'HELP KEY PRESSED')") but no dedicated key-command tooling generates/reads elsewhere in
 * this extension, so they're matched here directly instead of reusing the CA/CF regex.
 * @param attributes - Attribute lines to scan
 */
function extractFunctionKeyCommands(attributes: DdsAttribute[] | undefined): FunctionKeyCommand[] {
    const commands: FunctionKeyCommand[] = [];

    (attributes ?? []).forEach(attr => {
        // No length cap on the description here: DDS allows text longer than fits on one source
        // line (spilling onto a continuation line, already reassembled into `attr.value` by the
        // parser) — capping the match would silently drop keys with a longer description, e.g. one
        // that had to wrap (see dspf-edit.add-keys.ts's extractKeyCommandsFromAttributes for the
        // matching read-side fix, and validateKeyCommandDescription for where 25 legitimately still
        // applies: only when this tool itself creates a new one).
        //
        // The response indicator and the text are both optional in DDS: `CF03`, `CF03(03)` and
        // `CF03(03 'Exit')` are all valid, and the key is just as available in each.
        const caCfMatch = attr.value.trim().match(/^(CA|CF)(\d{2})(?:\(\s*(?:\d{2})?\s*(?:'([^']*)')?\s*\))?$/i);
        if (caCfMatch) {
            commands.push({
                type: caCfMatch[1].toUpperCase() as 'CA' | 'CF',
                keyNumber: caCfMatch[2],
                description: caCfMatch[3] ?? '',
                indicators: attr.indicators,
                displayFormat: attr.displayFormat
            });
            return;
        };

        // Captures the response indicator (the first `nn`) too: unlike CA/CF, whose Fnn label
        // already names their key number, HELP/PAGEDOWN/PAGEUP have no numbered slot to show it —
        // it only surfaces in the preview's legend tooltip (see getVisibleFunctionKeys).
        // Same optional forms as CA/CF: `HELP`, `HELP(83)` and `HELP(83 'text')`. ROLLUP/ROLLDOWN are
        // the older names of PAGEDOWN/PAGEUP (same keys), still common in existing source.
        const namedMatch = attr.value.trim().match(/^(HELP|PAGEDOWN|PAGEUP|ROLLUP|ROLLDOWN)(?:\(\s*(\d{2})?\s*(?:'([^']*)')?\s*\))?$/i);
        if (namedMatch) {
            const keyword = namedMatch[1].toUpperCase();
            const type = (keyword === 'ROLLUP' ? 'PAGEDOWN' : keyword === 'ROLLDOWN' ? 'PAGEUP' : keyword) as 'HELP' | 'PAGEDOWN' | 'PAGEUP';
            commands.push({
                type,
                keyNumber: type,
                description: namedMatch[3] ?? '',
                responseIndicator: namedMatch[2],
                indicators: attr.indicators,
                displayFormat: attr.displayFormat
            });
        };
    });

    return commands;
};

/**
 * Parses a subfile-control record's own SFLDROP(CAnn|CFnn) or SFLFOLD(CAnn|CFnn) keyword, if any,
 * into a synthetic function-key legend entry — DDS itself doesn't require (or generate) any
 * on-screen text for this key, since the fold/truncate toggle is handled entirely by the system,
 * not the program; a programmer who wants the end user to know the key exists has to separately
 * code a plain CAnn/CFnn(nn 'text') for it. When they don't, this fills that gap in the preview's
 * own legend so the key isn't invisible. Only synthesized when `existingKeyNumbers` doesn't already
 * have a real, described definition for the same key number — that one wins, matching DDS's own key
 * resolution. When both keywords are coded (legitimately, on the same key), whichever is found first
 * is enough; the description doesn't depend on which.
 * @param attributes - The record's own attributes (both keywords are only valid on the SFLCTL record)
 * @param existingKeyNumbers - Key numbers already carrying a real CAxx/CFxx(nn 'text') description
 */
function extractSflFoldToggleCommand(attributes: DdsAttribute[] | undefined, existingKeyNumbers: Set<string>): FunctionKeyCommand | undefined {
    for (const attr of attributes ?? []) {
        const match = attr.value.match(/^SFL(?:DROP|FOLD)\(\s*(CA|CF)(\d{2})\s*\)$/i);
        if (match && !existingKeyNumbers.has(match[2])) {
            return {
                type: match[1].toUpperCase() as 'CA' | 'CF',
                keyNumber: match[2],
                description: 'Expand/Collapse Subfile',
                indicators: attr.indicators,
                displayFormat: attr.displayFormat
            };
        };
    };
    return undefined;
};

/**
 * Resolves the candidate function-key commands (CAxx/CFxx) for a record, for the preview's
 * function-key legend: the record's own, its subfile pair's (an SFL detail record has none of its
 * own — its SFLCTL header carries them all, e.g. SFLDROP and most CAxx/CFxx keys — and the two
 * always preview together as one screen, see findSubfilePairRecordName), plus the file-level ones
 * (which apply to every record format) — except for any key number a more specific level already
 * defines, which entirely overrides a less specific one for that number (own record, then its pair,
 * then file-level), matching how DDS actually resolves it at runtime. A key number can still yield
 * more than one candidate here (e.g. two indicator-conditioned alternates, "CA03 cond. on 50" /
 * "CA03 cond. on N50") — narrowing that down to the one that currently applies (by display format,
 * then by indicator state) is the caller's job, the same way it's already done for every other
 * conditionable item in the preview (see `isItemDisplayed`/`filterForActiveFormat`).
 * The SFLDROP/SFLFOLD key is left out when SFLPAG equals SFLSIZ, since the system ignores it then.
 * @param recordName - Name of the record being previewed
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function getEffectiveFunctionKeyCommands(recordName: string, activeFormat?: string): FunctionKeyCommand[] {
    const record = fieldsPerRecords.find(r => r.record === recordName);
    const recordCommands = extractFunctionKeyCommands(record?.attributes);

    const pairName = findSubfilePairRecordName(recordName);
    const pairRecord = pairName ? fieldsPerRecords.find(r => r.record === pairName) : undefined;
    const recordKeyNumbers = new Set(recordCommands.map(cmd => cmd.keyNumber));
    const pairCommands = extractFunctionKeyCommands(pairRecord?.attributes)
        .filter(cmd => !recordKeyNumbers.has(cmd.keyNumber));

    const overriddenNumbers = new Set([...recordKeyNumbers, ...pairCommands.map(cmd => cmd.keyNumber)]);
    const fileCommands = extractFunctionKeyCommands(attributesFileLevel)
        .filter(cmd => !overriddenNumbers.has(cmd.keyNumber));

    // SFLDROP/SFLFOLD are only ever valid on the SFLCTL record — whichever of `record`/`pairRecord` that is.
    const sflToggleExcluded = new Set([...overriddenNumbers, ...fileCommands.map(cmd => cmd.keyNumber)]);
    const sflToggleCommand = subfilePageEqualsSize(recordName, activeFormat)
        ? undefined
        : extractSflFoldToggleCommand(record?.attributes, sflToggleExcluded)
            ?? extractSflFoldToggleCommand(pairRecord?.attributes, sflToggleExcluded);

    return [...recordCommands, ...pairCommands, ...fileCommands, ...(sflToggleCommand ? [sflToggleCommand] : [])];
};

/** Whether a record's attributes include the SFL keyword (i.e. it's a subfile detail record). */
function isSflRecordInfo(recordInfo: FieldsPerRecord): boolean {
    return recordInfo.attributes?.some(attr => attr.value === 'SFL') ?? false;
};

/** Whether a record's attributes include an SFLCTL() keyword (i.e. it's a subfile control record). */
function isSflCtlRecordInfo(recordInfo: FieldsPerRecord): boolean {
    return recordInfo.attributes?.some(attr => attr.value.toUpperCase().startsWith('SFLCTL(')) ?? false;
};

/**
 * Finds the control record for a subfile (SFL) record, i.e. the one carrying SFLCTL(sflRecordName).
 * @param sflRecordName - Name of the subfile (SFL) record
 */
function findSflControlRecord(sflRecordName: string): FieldsPerRecord | undefined {
    return fieldsPerRecords.find(r =>
        r.attributes?.some(attr => {
            const match = attr.value.match(/^SFLCTL\(\s*([A-Za-z0-9@#$]+)\s*\)$/i);
            return Boolean(match && match[1].toUpperCase() === sflRecordName.toUpperCase());
        })
    );
};

/**
 * The SFLCTL attributes relevant to a subfile's fold/truncate toggle, for a record name that could
 * be either the SFL detail record or its SFLCTL pair — both keywords are only ever valid on the
 * control record, so this always resolves to that one's own attributes regardless of which name
 * was passed.
 * @param recordName - Name of the record being previewed (SFL or SFLCTL)
 */
function sflControlAttributesFor(recordName: string): DdsAttribute[] | undefined {
    const record = fieldsPerRecords.find(r => r.record === recordName);
    if (!record) {
        return undefined;
    };
    return isSflRecordInfo(record) ? findSflControlRecord(recordName)?.attributes : record.attributes;
};

/**
 * Whether a subfile's SFLPAG equals its SFLSIZ for the active display format. The system then
 * doesn't page the subfile itself, and SFLDROP/SFLFOLD are ignored (DDS reference; CRTDSPF rejects
 * them with CPF7885 — see dspf-edit.subfile-keywords.ts).
 * @param recordName - Name of an SFL record or its SFLCTL record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function subfilePageEqualsSize(recordName: string, activeFormat?: string): boolean {
    const attributes = sflControlAttributesFor(recordName) ?? [];
    const read = (keyword: string): number | undefined => {
        const candidates = attributes.filter(a => a.value.toUpperCase().startsWith(`${keyword}(`));
        const match = pickForActiveFormat(candidates, activeFormat)?.value.match(/^\w+\(\s*(\d+)\s*\)$/);
        return match ? parseInt(match[1], 10) : undefined;
    };
    const pag = read('SFLPAG');
    return pag !== undefined && pag === read('SFLSIZ');
};

/**
 * The key number (e.g. "10") that toggles a subfile's fold/truncate state — from either SFLDROP or
 * SFLFOLD, whichever the SFLCTL record declares — if the given record (an SFL detail record or its
 * SFLCTL pair, either name works) has one. Used both to gate the truncation row filter (see
 * `subfileExpanded`/buildSubfileDisplayItems) and to identify which function-key legend entry should
 * behave as the toggle (see getVisibleFunctionKeys), whether its shown description came from an
 * explicit CAxx/CFxx(...) or was synthesized because there wasn't one (see
 * extractSflFoldToggleCommand). Per the DDS reference, both keywords are ignored entirely when the
 * whole record already fits on one display line — the row filter itself already handles that as a
 * no-op (there's nothing to truncate), so no extra check for it is needed here. They're also
 * ignored when SFLPAG equals SFLSIZ (see subfilePageEqualsSize): then there's no toggle at all.
 * @param recordName - Name of the record being previewed (SFL or SFLCTL)
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function findSflFoldToggleKeyNumber(recordName: string, activeFormat?: string): string | undefined {
    if (subfilePageEqualsSize(recordName, activeFormat)) {
        return undefined;
    };
    for (const attr of sflControlAttributesFor(recordName) ?? []) {
        const match = attr.value.match(/^SFL(?:DROP|FOLD)\(\s*(?:CA|CF)(\d{2})\s*\)$/i);
        if (match) {
            return match[1];
        };
    };
    return undefined;
};

/**
 * Whether a subfile's *initial* toggle state (before the user has touched it) should be folded
 * rather than truncated, per the DDS reference: SFLFOLD alone starts folded; SFLDROP alone starts
 * truncated; when both are coded (legitimately, on the same key), SFLFOLD's initial state wins. Only
 * consulted for the header (SFLCTL) record's own view — the detail record's own view always forces
 * folded regardless (see resolveSubfileExpanded), so this never applies there.
 * @param recordName - Name of the record being previewed (SFL or SFLCTL)
 */
function sflInitiallyFolded(recordName: string): boolean {
    return sflControlAttributesFor(recordName)?.some(attr => /^SFLFOLD\(/i.test(attr.value)) ?? false;
};


/**
 * Finds an SFLCTL record's own SFLPAG() attribute (the candidate matching activeFormat, when
 * conditioned by more than one display format).
 * @param recordInfo - The SFLCTL record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function findOwnSflPagAttribute(recordInfo: FieldsPerRecord, activeFormat?: string): DdsAttribute | undefined {
    const candidates = recordInfo.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLPAG(')) ?? [];
    return pickForActiveFormat(candidates, activeFormat);
};

/**
 * Finds the SFLPAG (page size, i.e. number of subfile rows shown at once) for a subfile record,
 * by locating its control record (the one with SFLCTL(sflRecordName)) and reading SFLPAG() from it.
 * When conditioned by more than one display format (one SFLPAG() per format), picks the one
 * matching activeFormat.
 * @param sflRecordName - Name of the subfile (SFL) record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function findSubfilePageSize(sflRecordName: string, activeFormat?: string): number | undefined {
    const controlRecord = findSflControlRecord(sflRecordName);
    if (!controlRecord) {
        return undefined;
    };

    const pagAttr = findOwnSflPagAttribute(controlRecord, activeFormat);
    const match = pagAttr?.value.match(/SFLPAG\(\s*(\d+)\s*\)/i);
    return match ? parseInt(match[1], 10) : undefined;
};

/**
 * Finds the SFLLIN(spaces) value for a subfile record, read from its control record (SFLLIN is a
 * record-level keyword on the SFLCTL record). When present, the subfile is a horizontal subfile:
 * its records are laid out in several columns, `spaces` positions apart (attribute bytes
 * included). When conditioned by more than one display format, picks the one matching activeFormat.
 * @param sflRecordName - Name of the subfile (SFL) record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function findSubfileLineSpacing(sflRecordName: string, activeFormat?: string): number | undefined {
    const candidates = findSflControlRecord(sflRecordName)?.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLLIN(')) ?? [];
    const match = pickForActiveFormat(candidates, activeFormat)?.value.match(/SFLLIN\(\s*(\d+)\s*\)/i);
    return match ? parseInt(match[1], 10) : undefined;
};

/**
 * Finds the "other half" of a subfile pair: given the SFL detail record, its control record
 * (SFLCTL); given the control record, the SFL detail record it controls. Used to automatically
 * show the header (SFLCTL) alongside the detail rows (SFL), or vice versa, since neither preview
 * is complete on its own.
 * @param recordName - Name of an SFL or SFLCTL record
 */
function findSubfilePairRecordName(recordName: string): string | undefined {
    const record = fieldsPerRecords.find(r => r.record === recordName);
    if (!record) {
        return undefined;
    };

    if (isSflRecordInfo(record)) {
        return findSflControlRecord(recordName)?.record;
    };

    const sflctlAttr = record.attributes?.find(attr => attr.value.toUpperCase().startsWith('SFLCTL('));
    const match = sflctlAttr?.value.match(/^SFLCTL\(\s*([A-Za-z0-9@#$]+)\s*\)$/i);
    return match?.[1];
};

/**
 * Finds the record that actually owns a shared window, i.e. the one named by
 * WINDOW(other-record-name) (or, transitively, the SFL/SFLCTL pair that inherited it). Used to
 * automatically show that owner as background too, since it commonly carries the WDWTITLE and
 * other static text (e.g. function-key footers) that belong to the window as a whole.
 * @param recordName - Name of the record to inspect
 */
function findWindowOwnerRecordName(recordName: string, activeFormat?: string): string | undefined {
    const owner = getEffectiveSize(recordName, activeFormat)?.sharedFromRecord;
    return owner && owner.toUpperCase() !== recordName.toUpperCase() ? owner : undefined;
};

/**
 * Identifies which window a record's own content belongs to, for comparing whether two records
 * share the exact same window (as opposed to one merely being positioned behind the other): the
 * record's own name if it defines a window directly, or the name of the record it borrows one
 * from (WINDOW(other-record-name), or an inherited SFL/SFLCTL pair). Undefined for non-window records.
 * @param recordName - Name of the record to inspect
 */
function windowOwnerOf(recordName: string, activeFormat?: string): string | undefined {
    const size = getEffectiveSize(recordName, activeFormat);
    if (size?.source !== 'window') {
        return undefined;
    };
    return size.sharedFromRecord ?? recordName;
};

/**
 * Resolves a record's effective size: the live, display-format-aware resolution
 * (resolveRecordSizeForFormat) when a display format is actively selected in the preview, else the
 * cached parse-time size — unchanged behavior for files that don't declare multiple DSPSIZ formats.
 * @param recordName - Name of the record to resolve
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
function getEffectiveSize(recordName: string, activeFormat?: string): DdsSize | undefined {
    if (activeFormat) {
        return resolveRecordSizeForFormat(recordName, activeFormat);
    };
    return fieldsPerRecords.find(r => r.record === recordName)?.size;
};

/**
 * The indicators turned on in the preview for each record (keyed by the source's URI and the
 * record), so coming back to a record shows it as it was left: another record's indicators are
 * usually different ones. Kept for the session only, also after closing the preview.
 */
const activeIndicatorsPerRecord = new Map<string, Set<number>>();

/** The indicators on for a record of the current source: the same Set every time, so changing it is remembered. */
function activeIndicatorsFor(recordName: string): Set<number> {
    const key = `${ExtensionState.lastDdsDocument?.uri.toString() ?? ''}|${recordName}`;
    let active = activeIndicatorsPerRecord.get(key);
    if (!active) {
        active = new Set();
        activeIndicatorsPerRecord.set(key, active);
    };
    return active;
};

/**
 * Read-only visual preview panel for a single DDS record.
 * Shows fields/constants positioned on a monospace grid matching the record's screen size.
 * WINDOW records are drawn at their real screen position, on a canvas sized to the full display,
 * optionally with another record overlaid behind them to see how the window sits on top of it.
 * Refreshes automatically whenever the DDS source is re-parsed.
 */
export class RecordPreviewPanel {

    /** Every open preview panel. */
    private static readonly panels: Set<RecordPreviewPanel> = new Set();
    /** The main preview panel, the one that follows the tree selection. */
    private static main: RecordPreviewPanel | undefined;
    /** The panel last opened, shown or clicked: its display format is the one tree commands use. */
    private static active: RecordPreviewPanel | undefined;
    /** The source line a click in a preview is selecting in the tree: that selection isn't the user's
     * own, so no preview follows it. Kept for a moment, as the tree reports it later. */
    private static treeSyncLine: number | undefined;
    private static treeSyncTimeout: NodeJS.Timeout | undefined;
    /** The editor group maximized by "focus mode", while it's on. Shared by every panel: VS Code
     * maximizes a whole group, whichever of its tabs is shown. */
    private static focusColumn: vscode.ViewColumn | undefined;
    /** What focus mode has hidden, while it's on with previews in several groups: nothing is maximized
     * then (see dspf-edit.focus-layout.ts). */
    private static hiddenGroups: HiddenGroups | undefined;
    /** Set while the groups are being hidden or put back. */
    private static changingFocus = false;
    private static focusSubscription: vscode.Disposable | undefined;

    private readonly panel: vscode.WebviewPanel;
    private recordName: string;
    private treeSubscription: vscode.Disposable | undefined;
    private treeProvider: DdsTreeProvider | undefined;
    /** Records the user has checked in the Overlay list, drawn dimmed behind the previewed record.
     * Kept when switching records within the same DDS file (see documentUri), unless the
     * "keep overlays" setting is off. */
    private overlayRecordNames: Set<string> = new Set();
    /** The DDS document the previewed record belongs to. While another one is being worked with, the
     * panel shows and edits nothing (see isForCurrentDocument): the parsed model is always the
     * current document's, so its lines and records would be taken for this one's. */
    private documentUri: string | undefined = ExtensionState.lastDdsDocument?.uri.toString();
    private indicatorsEnabled = false;
    /** The indicators on for the previewed record (see activeIndicatorsFor): the rest are off. */
    private activeIndicators: Set<number>;
    /** Simulates a subfile's SFLDROP/SFLFOLD toggle, once the user has actually clicked it — only
     * meaningful while previewing the SFLCTL (header) record, since the detail record's own preview
     * always forces folded regardless (see resolveSubfileExpanded/canToggleSubfileFold), so editing
     * it always shows every field/constant. undefined (the default) means "not yet touched", in
     * which case the header's own DDS-declared initial state applies instead (see
     * sflInitiallyFolded). true shows every row of the subfile's template ("folded"); false shows
     * only its first row ("truncated"). */
    private subfileExpandedOverride: boolean | undefined = undefined;
    private activeDisplayFormat: string | undefined;
    private lastRecordInfo: FieldsPerRecord | undefined;
    private lastSize: DdsSize | undefined;
    /** The previewed record's own items as last sent to the webview, so actions on a selection
     * (see `alignElements`) work from the exact positions and widths the user is looking at. */
    private lastItems: PreviewItem[] = [];
    /** The field/constant node armed by the Actions menu's "Copy...", waiting for the webview to
     * report a canvas click (`copyElementAt`) to actually place it. Cleared once consumed. */
    private pendingCopySource: DdsNode | undefined;
    /** The field/constant last clicked in the preview while the tree view was hidden: its tree
     * selection is synced only once the tree is shown again (see syncTreeSelection), since revealing
     * a node in a hidden tree would bring the whole Side Bar back on its own. */
    private pendingTreeSyncLine: number | undefined;
    private treeVisibilitySubscription: vscode.Disposable | undefined;
    /** Edits that moved source lines since the webview was last refreshed: what it has selected is
     * moved along with them on the next refresh, at the same time as it gets the new items. */
    private pendingLineEdits: LineChange[][] = [];
    private documentChangeSubscription: vscode.Disposable;

    /**
     * @param recordName - Name of the record to preview
     * @param ownTab - Whether it's a "Preview in New Tab" panel: always this record's, whatever is
     * selected in the tree
     */
    private constructor(recordName: string, private readonly ownTab: boolean) {
        this.recordName = recordName;
        this.activeIndicators = activeIndicatorsFor(recordName);

        this.panel = vscode.window.createWebviewPanel(
            PREVIEW_VIEW_TYPE,
            RecordPreviewPanel.titleFor(recordName, ownTab),
            // Next to the previews there are already, as another tab of their group
            { viewColumn: RecordPreviewPanel.previewsColumn() ?? vscode.ViewColumn.Beside, preserveFocus: true },
            // retainContextWhenHidden: without it, VS Code tears down the webview's live page
            // (canvas, drag state, everything) whenever it's hidden — which moving/dragging the
            // panel to a different editor group briefly does — and only reloads the static HTML on
            // return, with nothing to trigger a fresh 'render' message; the canvas just stays blank
            // until some unrelated state change (editing the document, switching records...) happens
            // to call render() again. Keeping the page alive in the background avoids that entirely.
            { enableScripts: true, retainContextWhenHidden: true }
        );

        if (ownTab) {
            // A pin on its tab, to tell it from the main preview
            const icon = (theme: string) =>
                vscode.Uri.joinPath(ExtensionState.context.extensionUri, 'assets', `preview-pin-${theme}.svg`);
            this.panel.iconPath = { light: icon('light'), dark: icon('dark') };
        };

        this.panel.webview.html = this.getHtml();

        this.panel.webview.onDidReceiveMessage(message => this.onDidReceiveMessage(message));

        RecordPreviewPanel.panels.add(this);
        this.postFocusMode();
        this.makeActive();
        this.panel.onDidChangeViewState(() => {
            if (this.panel.active) {
                this.makeActive();
            };
        });

        this.documentChangeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
            if (event.document.uri.toString() === this.documentUri && changesLines(event.contentChanges)) {
                this.pendingLineEdits.push([...event.contentChanges]);
            };
        });

        this.panel.onDidDispose(() => {
            this.documentChangeSubscription.dispose();
            this.treeSubscription?.dispose();
            this.treeVisibilitySubscription?.dispose();
            RecordPreviewPanel.panels.delete(this);
            if (RecordPreviewPanel.main === this) {
                RecordPreviewPanel.main = undefined;
            };
            if (RecordPreviewPanel.active === this) {
                RecordPreviewPanel.active = undefined;
                ExtensionState.previewDisplayFormat = undefined;
                // Whichever preview is in sight now
                const others = [...RecordPreviewPanel.panels];
                (others.find(other => other.panel.visible) ?? others[0])?.makeActive();
            };
            if (RecordPreviewPanel.panels.size === 0) {
                if (RecordPreviewPanel.hiddenGroups) {
                    void RecordPreviewPanel.showHiddenGroups();
                } else {
                    RecordPreviewPanel.setFocusColumn(undefined);
                };
            };
        });
    }

    /** The editor group the open previews are in: the active one's, or any other's. */
    private static previewsColumn(): vscode.ViewColumn | undefined {
        return (RecordPreviewPanel.active ?? [...RecordPreviewPanel.panels][0])?.panel.viewColumn;
    };

    /** Makes this the panel whose display format tree commands use. */
    private makeActive(): void {
        RecordPreviewPanel.active = this;
        ExtensionState.previewDisplayFormat = this.isForCurrentDocument() ? this.activeDisplayFormat : undefined;
    };

    /** The record's own tab ("Preview in New Tab") in the current document, if it has one. */
    private static ownTabOf(recordName: string): RecordPreviewPanel | undefined {
        return [...RecordPreviewPanel.panels].find(panel =>
            panel.ownTab && panel.recordName === recordName && panel.isForCurrentDocument());
    };

    /** Brings the panel to the front of its group, wherever that is, without taking the focus. */
    private show(): void {
        this.panel.reveal(undefined, true);
        this.makeActive();
    };

    /**
     * Shows the record's own tab, if it has one.
     * @returns Whether it has
     */
    static showOwnTab(recordName: string): boolean {
        const ownTab = RecordPreviewPanel.ownTabOf(recordName);
        ownTab?.show();
        return ownTab !== undefined;
    };

    /**
     * Opens a tab of its own for the record, leaving the other previews as they are.
     * @param recordName - Name of the record to preview
     * @param treeProvider - The tree provider, used to force a re-parse right after a drag/resize edit
     */
    static createOwnTab(recordName: string, treeProvider: DdsTreeProvider): RecordPreviewPanel {
        const created = new RecordPreviewPanel(recordName, true);
        created.treeProvider = treeProvider;
        return created;
    };

    /** Whether a tree selection comes from a click in a preview, which no preview has to follow. */
    static isTreeSync(lineIndex: number): boolean {
        return RecordPreviewPanel.treeSyncLine === lineIndex;
    };

    /**
     * Whether the main preview panel is currently open (used to decide whether tree selection changes
     * should retarget it to a different record).
     */
    static isOpen(): boolean {
        return RecordPreviewPanel.main !== undefined;
    };

    /**
     * Name of the record currently shown in the open preview panel, if any. Used to tell whether
     * a tree selection needs to retarget the panel or just highlight an item already shown in it.
     * None while the panel belongs to another document, where the same name is another record.
     */
    static getCurrentRecordName(): string | undefined {
        const main = RecordPreviewPanel.main;
        return main?.isForCurrentDocument() ? main.recordName : undefined;
    };

    /**
     * Whether the previews' "focus mode" is on (source editor's group
     * maximized away). Commands that jump the source editor to a line after an edit — normally
     * triggered from the tree view — need this to avoid undoing the maximize.
     */
    static isFocusModeActive(): boolean {
        return RecordPreviewPanel.focusColumn !== undefined || RecordPreviewPanel.hiddenGroups !== undefined;
    };

    /**
     * Moves the source editor's cursor/selection to `position` and reveals it — the "jump to what
     * was just edited" step used after tree-driven commands (move field/constant, delete, add...).
     * When the preview's focus mode is on, this deliberately skips vscode.window.showTextDocument
     * (which would surface the source editor's hidden group and undo the maximize) and just updates
     * the editor object directly instead, so the source is at the right spot whenever focus mode
     * gets turned off. Otherwise behaves as a normal "reveal and focus" jump.
     * @param editor - The source editor to reveal the position in
     * @param position - The position to move the cursor to and reveal
     */
    static async revealInSourceEditor(editor: vscode.TextEditor, position: vscode.Position): Promise<void> {
        if (RecordPreviewPanel.isFocusModeActive()) {
            editor.selection = new vscode.Selection(position, position);
            editor.revealRange(
                new vscode.Range(position, position),
                vscode.TextEditorRevealType.InCenterIfOutsideViewport
            );
            return;
        };

        await vscode.window.showTextDocument(editor.document, {
            viewColumn: editor.viewColumn,
            preserveFocus: false
        });
        editor.selection = new vscode.Selection(position, position);
        editor.revealRange(
            new vscode.Range(position, position),
            vscode.TextEditorRevealType.InCenterIfOutsideViewport
        );
        await vscode.commands.executeCommand('cursorRight');
        await vscode.commands.executeCommand('cursorLeft');
    };

    /**
     * Highlights the given source line in the record's own tab, or in the main preview panel (the persistent selection box
     * shown when clicking a field/constant), without navigating the editor or changing the
     * previewed record. Used to mirror a tree selection into the preview. No-op if no panel is open.
     * @param recordName - Record the line belongs to
     * @param lineIndex - Zero-based source line index to highlight
     */
    static selectLineIfOpen(recordName: string, lineIndex: number): void {
        (RecordPreviewPanel.ownTabOf(recordName) ?? RecordPreviewPanel.main)?.panel.webview.postMessage({ type: 'selectLine', lineIndex });
    };

    /**
     * Rebuilds and re-renders the HTML of every open preview panel — used after a preview color
     * changes (see dspf-edit.utils/dspf-edit.preview-colors.ts), since `getHtml()` only runs
     * once at construction otherwise. No-op if no panel is open.
     */
    static refreshTheme(): void {
        for (const panel of RecordPreviewPanel.panels) {
            panel.panel.webview.html = panel.getHtml();
            panel.postFocusMode();
            panel.render();
        };
    };

    /**
     * Re-renders every open preview panel after an overlay setting or the display type changes (see
     * dspf-edit.utils/dspf-edit.overlay-settings.ts and dspf-edit.display-type-settings.ts). No-op
     * if no panel is open.
     */
    static refreshOverlays(): void {
        for (const panel of RecordPreviewPanel.panels) {
            panel.render();
        };
    };

    /**
     * Gets the main preview panel, retargeting it to the given record if it already exists,
     * or creates a new one.
     * @param recordName - Name of the record to preview
     * @param treeProvider - The tree provider, used to force a re-parse right after a drag/resize edit
     */
    static getOrCreate(recordName: string, treeProvider: DdsTreeProvider): RecordPreviewPanel {
        const existing = RecordPreviewPanel.main;
        if (existing) {
            existing.recordName = recordName;
            existing.treeProvider = treeProvider;
            const fileUri = ExtensionState.lastDdsDocument?.uri.toString();
            if (fileUri !== existing.documentUri || !getOverlayKeepOnSwitch()) {
                existing.overlayRecordNames = new Set();
                existing.documentUri = fileUri;
            };
            // indicatorsEnabled (the "Indicators" toggle checkbox) and activeDisplayFormat (the
            // selected DSPSIZ format, e.g. *DS3) are deliberately NOT reset here — they're panel-wide
            // view preferences (formats are file-level, not per-record) that should stay as the user
            // left them when switching which record is previewed.
            // Each record keeps its own indicators (see activeIndicatorsFor): another record
            // usually has different ones, and coming back shows it as it was left.
            existing.activeIndicators = activeIndicatorsFor(recordName);
            existing.panel.title = RecordPreviewPanel.titleFor(recordName, false);
            // Reveal without forcing a column: the user may have moved the panel elsewhere
            // (e.g. to a bottom group), and switching records shouldn't snap it back to "Beside".
            existing.show();
            return existing;
        };

        const created = new RecordPreviewPanel(recordName, false);
        created.treeProvider = treeProvider;
        RecordPreviewPanel.main = created;
        return created;
    };

    /**
     * Registers the listener that keeps this panel in sync with tree refreshes (i.e. re-parses of the DDS source).
     * Only one subscription is kept per panel; callers may call this again safely.
     * @param onRefresh - Callback invoked whenever the tree/model is refreshed
     */
    setRefreshSource(event: vscode.Event<any>, onRefresh: () => void): void {
        this.treeSubscription?.dispose();
        this.treeSubscription = event(onRefresh);
    };

    /**
     * Receives the current record's data and (re-)renders the preview.
     * @param recordInfo - The record's fields/constants, or undefined if the record no longer exists
     * @param size - The record's screen size (rows/cols; window origin when it's a WINDOW record)
     */
    update(recordInfo: FieldsPerRecord | undefined, size: DdsSize | undefined): void {
        this.lastRecordInfo = recordInfo;
        this.lastSize = size;
        this.postLineShift();
        this.render();
    };

    /** Whether the previewed record belongs to the DDS document being worked with. */
    private isForCurrentDocument(): boolean {
        return ExtensionState.lastDdsDocument?.uri.toString() === this.documentUri;
    };

    /**
     * Tells the webview where the source lines are after the edits made since its last refresh, so
     * what it has selected stays the same field/constant instead of whatever is on that line now.
     * Drops a "Copy..." waiting to be placed, as its source may have moved too.
     */
    private postLineShift(): void {
        const edits = this.pendingLineEdits;
        this.pendingLineEdits = [];
        if (edits.length === 0) {
            return;
        };

        this.pendingCopySource = undefined;
        const move = (line: number) => edits.reduce<number | undefined>(
            (current, changes) => current === undefined ? undefined : shiftLine(current, changes), line);

        // Every line there was before the edits (at most)
        const removed = edits.flat().reduce((total, change) => total + change.range.end.line - change.range.start.line, 0);
        const lineCount = (ExtensionState.lastDdsDocument?.lineCount ?? 0) + removed;
        this.panel.webview.postMessage({
            type: 'linesShifted',
            lines: Array.from({ length: lineCount }, (_, line) => move(line) ?? null)
        });
        if (this.pendingTreeSyncLine !== undefined) {
            this.pendingTreeSyncLine = move(this.pendingTreeSyncLine);
        };
    };

    /**
     * Resolves the previewed record's current geometry (size, whether it's a window, and the
     * row/col offset that places its record-local coordinates on the screen canvas), honoring the
     * active display format. Shared by `render()` and by anything that needs to convert a screen
     * click back to a record-local position (e.g. placing a new constant).
     */
    private resolveActiveGeometry(): {
        recordInfo: FieldsPerRecord;
        size: DdsSize;
        isWindow: boolean;
        rowOffset: number;
        colOffset: number;
        minDetailRow: number | null;
    } | null {
        const recordInfo = this.lastRecordInfo;
        if (!recordInfo || !this.lastSize) {
            return null;
        };

        const availableFormats = getAvailableDisplayFormats();

        // A previously-selected format can stop being valid for what's being previewed now — the
        // panel is reused across documents (switching which record is shown doesn't recreate it), so
        // a format kept from a different file, or one a live edit just dropped from DSPSIZ, must be
        // let go too. Left in place, the format dropdown would try to select a value with no matching
        // <option>, which a <select> just renders blank instead of falling back to any real choice.
        if (this.activeDisplayFormat && !availableFormats.some(f => f.name === this.activeDisplayFormat)) {
            this.activeDisplayFormat = undefined;
        };

        // Default to the first declared format so a record's WINDOW()/attributes conditioned per
        // format resolve consistently from the very first render, instead of showing every
        // candidate at once. The selector itself stays locked to it when the file only declares one.
        if (availableFormats.length > 0 && !this.activeDisplayFormat) {
            this.activeDisplayFormat = availableFormats[0].name;
        };
        if (RecordPreviewPanel.active === this) {
            ExtensionState.previewDisplayFormat = this.activeDisplayFormat;
        };

        // With a format actively selected, re-resolve the record's size live (it may be
        // conditioned differently per format, e.g. a WINDOW() line per format); otherwise use the
        // cached, parse-time size exactly as before.
        const size = this.activeDisplayFormat
            ? resolveRecordSizeForFormat(this.recordName, this.activeDisplayFormat)
            : this.lastSize;

        const isWindow = size.source === 'window';

        // A window is drawn at its real screen position, on a canvas sized to the full display,
        // so its own fields/constants (which are stored record-local, 1-based) need shifting by
        // its origin plus the border inset (see WINDOW_BORDER_* above): local col 1 must land on
        // originCol + WINDOW_BORDER_LEFT, so the offset itself is one less than that.
        const rowOffset = isWindow ? size.originRow + (WINDOW_BORDER_TOP - 1) : 0;
        const colOffset = isWindow ? size.originCol + (WINDOW_BORDER_LEFT - 1) : 0;

        // A subfile detail (SFL) record's own rows shouldn't be draggable up into the area already
        // occupied by its SFLCTL header's static content (labels, titles...) — that's not a valid
        // screen layout, the repeating detail area has to start below wherever the header ends.
        // Kept in absolute canvas coordinates (item.row already includes rowOffset — see buildItems'
        // `row: trueRow + rowOffset`) since that's the frame the drag-clamp code (below, and in the
        // webview) compares it against; resolveClickPosition converts its own screen click back to
        // this same absolute frame for the comparison instead of the other way around.
        let minDetailRow: number | null = null;
        if (isSflRecordInfo(recordInfo)) {
            const pairName = findSubfilePairRecordName(this.recordName);
            const headerItems = pairName ? this.buildBackgroundItemsFor(pairName) : undefined;
            if (headerItems && headerItems.length > 0) {
                minDetailRow = Math.max(...headerItems.map(item => item.row)) + 1;
            };
        };

        return { recordInfo, size, isWindow, rowOffset, colOffset, minDetailRow };
    };

    /**
     * Renders the last received record data, honoring the current overlay selection.
     * Split out from `update()` so changing the overlay (a pure view change) can re-render
     * without needing a fresh parse.
     */
    private render(): void {
        if (!this.isForCurrentDocument()) {
            this.lastItems = [];
            this.pendingCopySource = undefined;
            if (RecordPreviewPanel.active === this) {
                ExtensionState.previewDisplayFormat = undefined;
            };
            const source = this.documentUri ? vscode.Uri.parse(this.documentUri).path.split('/').pop() : undefined;
            this.panel.webview.postMessage({
                type: 'notFound',
                text: source ? `${this.recordName} belongs to ${source}: go back to that source to work with it.` : undefined
            });
            return;
        };

        const geometry = this.resolveActiveGeometry();
        if (!geometry) {
            this.lastItems = [];
            this.panel.webview.postMessage({ type: 'notFound' });
            return;
        };
        const { recordInfo, size, isWindow, rowOffset, colOffset, minDetailRow } = geometry;

        const availableFormats = getAvailableDisplayFormats();
        const defaultSize = this.activeDisplayFormat
            ? (getSizeForFormat(this.activeDisplayFormat) ?? getDefaultSize())
            : getDefaultSize();

        const canvasSize = isWindow ? { rows: defaultSize.rows, cols: defaultSize.cols } : { rows: size.rows, cols: size.cols };

        let hiddenItems: PreviewItem[] = [];
        let items = this.buildItems(recordInfo, rowOffset, colOffset, false, size.cols, hiddenItems);
        if (isSflRecordInfo(recordInfo)) {
            const { visibleBase, repeats } = this.buildSubfileDisplayItems(items, this.recordName, colOffset + size.cols);
            // A truncated subfile only shows its template's first row, the rest of the screen being
            // taken by repeats — so a ghost from one of the template's other rows would land on top
            // of those. Ghosts are only ever drawn for the real (first) instance, never repeated.
            if (visibleBase !== items) {
                const visibleRows = new Set(visibleBase.map(item => item.row));
                hiddenItems = hiddenItems.filter(item => visibleRows.has(item.row));
            };
            items = [...visibleBase, ...repeats];
        };
        items.push(...this.buildMenuBottomItems(items));
        this.lastItems = items;

        // Overlaid (background) records can be previewed on their own, whether or not they're
        // themselves windows, no matter what the record being previewed is. Indicator simulation
        // doesn't apply to them, so their own indicators aren't offered in the toggle list either.
        // Drawn in source order: later records over earlier ones.
        const autoOverlays = this.computeAutoOverlays();
        const checkedOverlays = this.resolveCheckedOverlays(autoOverlays);
        const backgroundItems: PreviewItem[] = [];
        for (const name of records) {
            if (name === this.recordName || !checkedOverlays.has(name)) {
                continue;
            };
            backgroundItems.push(...(this.buildBackgroundItemsFor(name) ?? []));
        };

        const availableIndicators = this.collectIndicatorNumbers(recordInfo).sort((a, b) => a - b);
        const indicatorSets = this.currentIndicatorSets();
        // The saved set that matches what's on now (only the record's own indicators count), shown selected
        const sameOn = (on: number[]) => {
            const setOn = on.filter(number => availableIndicators.includes(number));
            const nowOn = availableIndicators.filter(number => this.activeIndicators.has(number));
            return setOn.length === nowOn.length && setOn.every(number => this.activeIndicators.has(number));
        };
        const matchingIndicatorSet = indicatorSets.find(set => sameOn(set.on))?.name ?? null;

        // Referenced fields still shown as a 1-character marker (previewed record and overlays):
        // until they're resolved their real size is unknown, and so is the position of anything
        // placed "+n" after them. Counted so the preview can flag it.
        const pendingReferencedCount = new Set(
            [...items, ...backgroundItems]
                .filter(item => item.isReferenced)
                .map(item => `${item.sourceRecord ?? this.recordName}/${item.name}`)
        ).size;

        // The content area (where fields/constants live); its top-left is 1 row/col inside the border.
        const windowFrame: WindowFrame | null = isWindow
            ? { row: size.originRow + WINDOW_BORDER_TOP, col: size.originCol + WINDOW_BORDER_LEFT, rows: size.rows, cols: size.cols }
            : null;

        // The visual border itself: the content area padded out by the border widths.
        const outerFrame: WindowFrame | null = (isWindow && windowFrame)
            ? {
                row: size.originRow,
                col: size.originCol,
                rows: windowFrame.rows + WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM,
                cols: windowFrame.cols + WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT
            }
            : null;

        // A window can't be resized past the edge of the physical screen it's positioned on
        // (accounting for the border that surrounds the content area on every side).
        const maxSize = isWindow
            ? {
                rows: defaultSize.rows - size.originRow - (WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM) + 1,
                cols: defaultSize.cols - size.originCol - (WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT) + 1
            }
            : null;

        const availableRecords = records.filter(name => name !== this.recordName);
        const windowBorder = isWindow ? this.resolveWindowBorder(this.resolveWindowRecordName()) : null;
        const windowTitles = windowBorder
            ? findWindowTitles(this.recordName, this.activeDisplayFormat).map(title => resolveTitleAppearance(title, windowBorder))
            : [];
        const errorMessage = this.resolveErrorMessage(recordInfo);

        // A window reserves its own last content line as a message line unless *NOMSGLIN is coded
        // on its WINDOW() keyword (DDS reference, WINDOW keyword's MSGLIN parameter) — when that's
        // the case, an active error shows there instead of at the bottom of the physical display.
        const windowInfoForMsgLine = isWindow ? findWindowAttribute(this.resolveWindowRecordName(), this.activeDisplayFormat) : undefined;
        const errorMessageFrame = (errorMessage && windowFrame && (windowInfoForMsgLine?.hasOwnMessageLine ?? true))
            ? { row: windowFrame.row + windowFrame.rows - 1, col: windowFrame.col, cols: windowFrame.cols }
            : null;

        const sflPagAttr = isSflCtlRecordInfo(recordInfo) ? findOwnSflPagAttribute(recordInfo, this.activeDisplayFormat) : undefined;
        const sflPagMatch = sflPagAttr?.value.match(/SFLPAG\(\s*(\d+)\s*\)/i);
        const sflPag = sflPagMatch ? parseInt(sflPagMatch[1], 10) : null;

        // Function-key legend (e.g. "F3=Exit  F12=Cancel"): file-level + record-level CAxx/CFxx.
        const functionKeys = this.getVisibleFunctionKeys(this.recordName);

        this.panel.webview.postMessage({
            type: 'render',
            recordName: this.recordName,
            size: canvasSize,
            isWindow,
            windowFrame,
            // For the info label: a window placed at run time says how, instead of its drawn position
            windowPlacement: windowInfoForMsgLine?.placement === 'cursor' ? 'relative to the cursor (*DFT)'
                : windowInfoForMsgLine?.placement === 'fields' ? `at ${windowInfoForMsgLine.positionText}`
                : undefined,
            outerFrame,
            windowTitles,
            windowBorder,
            errorMessage,
            errorMessageFrame,
            sflPag,
            maxSize,
            availableRecords,
            overlayRecordNames: availableRecords.filter(name => checkedOverlays.has(name)),
            overlayLockedRecords: availableRecords.filter(name => autoOverlays.pairs.has(name) || autoOverlays.windowOwners.has(name)),
            availableIndicators,
            pendingReferencedCount,
            indicatorsEnabled: this.indicatorsEnabled,
            activeIndicators: [...this.activeIndicators],
            matchingIndicatorSet,
            availableFormats,
            activeDisplayFormat: this.activeDisplayFormat ?? null,
            minDetailRow,
            items,
            hiddenItems,
            backgroundItems,
            functionKeys,
            subfileExpanded: this.resolveSubfileExpanded(),
            subfileToggleEnabled: this.canToggleSubfileFold(),
            isMenu: this.isMenu(),
            menuOptions: this.isMenu() && ExtensionState.lastDdsDocument ? getMenuCreateOptions(ExtensionState.lastDdsDocument.uri) : null,
            // Below this row (and on row 1, column 1) a menu's text can't go: drawn hatched
            menuTextLastRow: this.isMenu() && ExtensionState.lastDdsDocument ? menuLastTextRow(getMenuCreateOptions(ExtensionState.lastDdsDocument.uri)) : null
        });
    };

    /**
     * Finds the records the preview checks in the Overlay list on its own: for the record being
     * previewed and for every record the user checked as an overlay.
     * - pairs: a subfile's other half. The SFL detail record has no header/titles of its own (those
     *   live on the SFLCTL record), and the SFLCTL record has no rows of its own. Only added if the
     *   "overlay subfile pair" setting is on; then both halves always go together, so the user
     *   can't uncheck one on its own (unchecking the half they checked removes both).
     * - windowOwners: the record(s) named by WINDOW(record-name), following the chain (e.g. SFL ->
     *   its SFLCTL's WINDOW(record-name) -> that record). That's how the window is built — the owner
     *   carries its WDWTITLE, footer text... — so these are always shown and can't be unchecked.
     *   A subfile half that merely inherited its window from the other half is never one of these:
     *   that's still the pair, governed by the setting.
     */
    private computeAutoOverlays(): { pairs: Set<string>, windowOwners: Set<string> } {
        const roots = [this.recordName, ...records.filter(name => name !== this.recordName && this.overlayRecordNames.has(name))];
        const pairOf = (name: string): string | undefined => {
            const pairName = findSubfilePairRecordName(name);
            return pairName && pairName !== name && records.includes(pairName) ? pairName : undefined;
        };

        const pairs = new Set<string>();
        const anchors: string[] = [];
        for (const root of roots) {
            anchors.push(root);
            const pair = pairOf(root);
            if (pair) {
                anchors.push(pair);
                if (getOverlaySubfilePair() && !roots.includes(pair)) {
                    pairs.add(pair);
                };
            };
        };

        const windowOwners = new Set<string>();
        for (let i = 0; i < anchors.length; i++) {
            const anchor = anchors[i];
            const owner = findWindowOwnerRecordName(anchor, this.activeDisplayFormat);
            if (owner && owner !== this.recordName && owner !== pairOf(anchor) && !windowOwners.has(owner) && records.includes(owner)) {
                windowOwners.add(owner);
                anchors.push(owner);
            };
        };

        return { pairs, windowOwners };
    };

    /**
     * The records currently checked in the Overlay list: the ones the user checked, plus the ones
     * the preview adds on its own (see computeAutoOverlays).
     * @param autoOverlays - Result of computeAutoOverlays()
     */
    private resolveCheckedOverlays(autoOverlays: { pairs: Set<string>, windowOwners: Set<string> }): Set<string> {
        return new Set([...this.overlayRecordNames, ...autoOverlays.pairs, ...autoOverlays.windowOwners]);
    };

    /**
     * Builds background (dimmed, non-interactive) items for an arbitrary record by name: figures
     * out its own offset (in case it's itself a window) and expands subfile page-repeats if it's
     * an SFL record. Used for both the manual overlay and the automatic SFL/SFLCTL pairing.
     * @param recordName - Name of the record to render as background
     */
    private buildBackgroundItemsFor(recordName: string): PreviewItem[] | undefined {
        const record = fieldsPerRecords.find(r => r.record === recordName);
        if (!record) {
            return undefined;
        };

        const size = getEffectiveSize(recordName, this.activeDisplayFormat);
        const isWin = size?.source === 'window';
        const rOffset = isWin && size ? size.originRow + (WINDOW_BORDER_TOP - 1) : 0;
        const cOffset = isWin && size ? size.originCol + (WINDOW_BORDER_LEFT - 1) : 0;

        let items = this.buildItems(record, rOffset, cOffset, true, size?.cols ?? getDefaultSize().cols);
        if (isSflRecordInfo(record)) {
            const { visibleBase, repeats } = this.buildSubfileDisplayItems(items, recordName, cOffset + (size?.cols ?? getDefaultSize().cols));
            items = [...visibleBase, ...repeats];
        };

        // A same-window item (an auto-paired SFL/SFLCTL half, or the window's owner) is part of
        // the window's own content and must show through its opaque frame, unlike a genuinely
        // different record merely positioned behind the window.
        const foregroundOwner = windowOwnerOf(this.recordName, this.activeDisplayFormat);
        const sameWindow = foregroundOwner !== undefined && windowOwnerOf(recordName, this.activeDisplayFormat) === foregroundOwner;
        for (const item of items) {
            item.sameWindow = sameWindow;
            item.sourceRecord = recordName;
        };

        return items;
    };

    /**
     * Builds the preview items for a record's fields/constants, shifted by the given offset.
     * @param recordInfo - The record's fields/constants
     * @param rowOffset - Added to each field/constant's own row (0 unless this is a window's own content)
     * @param colOffset - Added to each field/constant's own col (0 unless this is a window's own content)
     * @param isBackground - Whether these items belong to the record overlaid behind a window
     * @param rowWidth - The record's own display width (window content width, or full screen width otherwise),
     * used to auto-wrap a field too long to fit on one line when it carries no CNTFLD() of its own
     * @param hiddenItems - When given, the fields/constants whose own indicators aren't satisfied are
     * built anyway (marked with `hiddenReason`, non-interactive) and collected here instead of being
     * skipped, so the preview can show them as ghosts; they never reach the returned items
     */
    private buildItems(recordInfo: FieldsPerRecord, rowOffset: number, colOffset: number, isBackground: boolean, rowWidth: number, hiddenItems?: PreviewItem[]): PreviewItem[] {
        const items: PreviewItem[] = [];

        // Indicator toggling only applies to the record being actively previewed; an overlaid
        // background record always uses the resting state (every indicator OFF), regardless of
        // what's toggled for the foreground record.
        const useLiveIndicators = this.indicatorsEnabled && !isBackground;
        const documentUri = ExtensionState.lastDdsDocument?.uri.toString();

        for (const field of recordInfo.fields) {
            if (this.activeDisplayFormat && field.displayFormat && field.displayFormat !== this.activeDisplayFormat) {
                continue;
            };
            // A field hidden by its indicators is either skipped, or built into hiddenItems instead.
            const target = this.isItemDisplayed(field.indicators, useLiveIndicators) ? items : hiddenItems;
            if (!target) {
                continue;
            };
            const hiddenReason = target === items ? undefined : this.formatShownOnCondition(field.indicators);

            const trueRow = field.row;
            const trueCol = field.col;

            if (trueRow > 0 && trueCol > 0) {
                const activeAttrs = this.getActiveAttributes(field.attributes, useLiveIndicators);
                const usageCode = (field.usage || '').trim().toUpperCase();
                // A referenced field (REFFLD/position-29 `R`) has no type/length of its own in the
                // source — they live in the external database field, which dspf-edit can't read on
                // its own — so it's shown as a single marker character instead of a guessed-width
                // placeholder, or at the length coded in the source when it has one (a plain number
                // there replaces the referenced field's length), unless its real type/length has already been resolved (via the
                // "Resolve Referenced Field" tree command), in which case it renders like any other
                // field, in its normal color — as STRSDA shows it. The reference color is only kept
                // for unresolved fields, as a cue that they still need resolving.
                const resolvedRef = field.referenced && documentUri ? getResolvedRef(documentUri, recordInfo.record, field.name, field.refOverrides) : undefined;
                // Defined in the source (length, type and decimals of its own): there's nothing the
                // database field would change on the screen, so it's drawn as any other field
                const isReferenced = field.referenced === true && !resolvedRef && !isDefinedInSource(field.refOverrides);
                // The displayed text's own length drives the item's width/hit-box (below), not the
                // parsed field length: a system keyword field (DATE, USER...) always renders at a
                // fixed width of its own, regardless of whatever the source's length column holds
                // — and an edited numeric field (EDTWRD, or EDTCDE with a standard code) is wider
                // per insert character (its decimal point, thousands commas, sign...), which
                // text.length already reflects.
                const effectiveLength = resolvedRef?.length ?? field.length;
                const rawDecimals = resolvedRef?.decimals ?? field.decimals;
                const effectiveDecimals = rawDecimals ?? 0;
                const effectiveType = resolvedRef?.type ?? field.type;
                const editingMask = getEditingMask(activeAttrs, effectiveType, field.usage, effectiveLength, effectiveDecimals, rawDecimals);
                const defaultValueText = !isReferenced ? getDefaultValueText(activeAttrs) : null;
                const text = defaultValueText !== null
                    ? fitDefaultValueText(defaultValueText, effectiveLength)
                    // Unresolved: a 1-character marker, unless its length is coded in the source
                    : isReferenced && !hasCodedLength(field.refOverrides)
                        ? getFieldPlaceholderText(field.name, field.type, field.usage, 1)
                        : getFieldPlaceholderText(field.name, effectiveType, field.usage, effectiveLength, editingMask, rawDecimals);
                const color = isReferenced
                    ? getReferencedFieldColor()
                    : getDisplayColor(activeAttrs, hasDisplayAttribute(activeAttrs, 'HI'));
                // A drag handle to resize a field only makes sense when its displayed width maps
                // 1:1 back to its raw DDS length: not a referenced field (its length lives in the
                // external database field, not this source), not a system keyword like DATE/USER
                // (fixed width, no real length column), not carrying an editing mask (EDTCDE/EDTWRD
                // widen the display for the decimal point/commas/sign beyond the raw length, and an
                // unedited signed-numeric/decimal-point-bearing field reserves its own extra
                // sign/decimal position the same way — see getUneditedNumericMask), and not
                // PSHBTNFLD (DDS requires it to be exactly length 2 — resizing it would produce
                // uncompilable DDS).
                const isInputCapable = usageCode === 'I' || usageCode === 'B';
                const isSystemField = Boolean(SYSTEM_FIELD_PLACEHOLDER[field.name.trim().toUpperCase()]);
                const isPushButtonField = activeAttrs.some(attr => /^PSHBTNFLD\b/i.test(attr.value));
                const isResizable = !field.referenced && !isSystemField && !editingMask && !isPushButtonField;
                const minLength = effectiveDecimals > 0 ? effectiveDecimals + 1 : 1;
                const baseItem = {
                    kind: 'field' as const,
                    name: field.name,
                    col: trueCol + colOffset,
                    lineIndex: field.lineIndex,
                    color,
                    highIntensity: hasDisplayAttribute(activeAttrs, 'HI'),
                    reverseImage: hasDisplayAttribute(activeAttrs, 'RI') || this.hasActiveErrorMessage(field.attributes, useLiveIndicators),
                    blink: hasDisplayAttribute(activeAttrs, 'BL'),
                    underline: hasDisplayAttribute(activeAttrs, 'UL'),
                    columnSeparator: hasDisplayAttribute(activeAttrs, 'CS'),
                    nonDisplay: hasDisplayAttribute(activeAttrs, 'ND'),
                    rowOffset,
                    colOffset,
                    isBackground,
                    isInteractive: !isBackground && !hiddenReason,
                    hiddenReason,
                    isInputCapable,
                    hasDefaultUnderline: isInputCapable && !this.isDefaultUnderlineSuppressed(recordInfo, field),
                    isReferenced,
                    isResizable,
                    minLength,
                    dataLength: isReferenced ? undefined : effectiveLength,
                    decimals: isReferenced ? undefined : effectiveDecimals,
                    validityChecks: this.formatValidityChecksForField(field.attributes),
                    reference: !field.referenced ? undefined : resolvedRef ? 'resolved' as const : isReferenced ? 'pending' as const : 'defined' as const
                };

                // CNTFLD(n) wraps a field too long for one line across multiple rows, n characters
                // per row, all starting at the same column — matching how RDi previews it — instead
                // of a single run that overflows past the record's right edge. A wrapped line's own
                // width isn't the field's real length, so it's never individually resizable.
                const continuedWidth = getContinuedFieldWidth(activeAttrs);
                // Without CNTFLD, DDS still auto-wraps a field whose length runs past the display's
                // (or window's) right edge — confirmed against real STRSDA: unlike CNTFLD's fixed
                // per-line width kept at the field's own column, this fills out the rest of the
                // current line, then wraps to column 1 using the full line width for every following
                // line, until the field's whole length is placed.
                const remainingOnFirstLine = rowWidth - trueCol + 1;
                // A selection field on a graphical display has no input field: it's drawn below, with its choices.
                const choiceField = isChoiceField(activeAttrs);
                const graphicalChoice = choiceField && getDisplayType() === 'graphical';
                if (graphicalChoice) {
                    // Nothing here: see the selection field's choices below.
                } else if (continuedWidth && continuedWidth > 0 && text.length > continuedWidth) {
                    const chunkCount = Math.ceil(text.length / continuedWidth);
                    for (let chunk = 0; chunk < chunkCount; chunk++) {
                        const chunkText = text.substr(chunk * continuedWidth, continuedWidth);
                        target.push({ ...baseItem, text: chunkText, row: trueRow + rowOffset + chunk, length: chunkText.length, isResizable: false });
                    };
                } else if (remainingOnFirstLine > 0 && text.length > remainingOnFirstLine) {
                    const firstChunkText = text.substr(0, remainingOnFirstLine);
                    target.push({ ...baseItem, text: firstChunkText, row: trueRow + rowOffset, col: trueCol + colOffset, length: firstChunkText.length, isResizable: false });

                    let consumed = remainingOnFirstLine;
                    let chunk = 1;
                    while (consumed < text.length) {
                        const chunkText = text.substr(consumed, rowWidth);
                        target.push({ ...baseItem, text: chunkText, row: trueRow + rowOffset + chunk, col: 1 + colOffset, length: chunkText.length, isResizable: false });
                        consumed += chunkText.length;
                        chunk++;
                    };
                } else {
                    target.push({ ...baseItem, text, row: trueRow + rowOffset, length: text.length });
                };

                // SNGCHCFLD/MLTCHCFLD: confirmed against STRSDA — on a text-only display the field's
                // own input box (already pushed above) sits to the left of the choice list, each
                // CHOICE() rendered as "<number>. <text>" (MLTCHCFLD lets the user type several
                // numbers into that same box; the choice list itself looks identical). On a
                // graphical display (the Configuration panel's Display Type, graphical by default)
                // there's no input box and no numbers: per the DDS reference, the field's position
                // is that of the uppermost radio button (SNGCHCFLD) or check box (MLTCHCFLD), each
                // choice's text after its own; with *NOSLTIND there are none, the text starting at
                // the field's position. The first choice then stands for the field itself — same
                // name, line, click and drag — since there's no box left to grab. The mnemonic
                // (the character after '>') is underlined there, and never shown as '>' anywhere.
                // With neither *NUMCOL nor *NUMROW coded, that's a single vertical column starting
                // on the field's own row (fillSize 1 below degenerates the row-major layout to
                // exactly that), where *SPACEB, or a choice number that doesn't follow the previous
                // one, leaves a blank line before the choice. *NUMCOL(n) fills n choices per row
                // before wrapping to the next row; *NUMROW(n) fills n choices per column before
                // starting the next column — same options, different reading order. Every column
                // uses one uniform width (the longest choice label, plus the gutter), matching how
                // SDA/RDi lay these out. Purely informational (isInteractive false) except for that
                // first graphical choice: CHOICE lines have no row/col of their own in DDS to
                // drag/reposition.
                //
                // PSHBTNFLD/PSHBTNCHC(), unlike SNGCHCFLD/MLTCHCFLD, was confirmed against STRSDA to
                // have *no* text fallback at all on a plain 5250 — the field just shows as an
                // ordinary input box, with no special handling here.
                if (choiceField) {
                    const options = getChoiceOptions(activeAttrs);
                    const layout = getChoiceLayout(activeAttrs);
                    const selectionIndicator = graphicalChoice && layout.selectionIndicators ? (layout.multiple ? '☐' : '○') : undefined;
                    const prefixOf = (option: ChoiceOption): string => graphicalChoice
                        ? (selectionIndicator ? `${selectionIndicator} ` : '')
                        : `${option.number}. `;
                    const maxLabelLength = Math.max(0, ...options.map(o => (prefixOf(o) + o.text).length));
                    const columnWidth = maxLabelLength + layout.gutter;
                    const columnMajor = layout.numRows !== undefined;
                    const fillSize = (columnMajor ? layout.numRows : layout.numCols) ?? 1;
                    const singleColumn = layout.numRows === undefined && (layout.numCols ?? 1) === 1;
                    const blankLines = singleColumn
                        ? choiceBlankLinesBefore(options.map(o => ({ number: parseInt(o.number, 10), spaceBefore: o.spaceBefore })))
                        : options.map(() => 0);
                    const choiceCol = graphicalChoice ? trueCol + colOffset : trueCol + colOffset + effectiveLength + 1;

                    let blankRows = 0;
                    options.forEach((option, index) => {
                        blankRows += blankLines[index];
                        const rowIndex = (columnMajor ? index % fillSize : Math.floor(index / fillSize)) + blankRows;
                        const colIndex = columnMajor ? Math.floor(index / fillSize) : index % fillSize;
                        const standsForField = graphicalChoice && index === 0;
                        const choiceItem = {
                            ...baseItem,
                            name: standsForField ? field.name : `${field.name}_CHOICE_${option.number}`,
                            row: trueRow + rowOffset + rowIndex,
                            lineIndex: standsForField ? field.lineIndex : option.lineIndex,
                            reverseImage: false,
                            underline: false,
                            isInteractive: standsForField ? baseItem.isInteractive : false,
                            isInputCapable: false,
                            hasDefaultUnderline: false,
                            isReferenced: false,
                            isResizable: false
                        };

                        // The mnemonic gets a piece of its own, to underline it.
                        const prefix = prefixOf(option);
                        const mnemonic = graphicalChoice ? option.mnemonicIndex : undefined;
                        const pieces = mnemonic === undefined
                            ? [{ text: prefix + option.text, underline: false }]
                            : [
                                { text: prefix + option.text.substring(0, mnemonic), underline: false },
                                { text: option.text.charAt(mnemonic), underline: true },
                                { text: option.text.substring(mnemonic + 1), underline: false }
                            ];
                        let col = choiceCol + colIndex * columnWidth;
                        for (const piece of pieces) {
                            if (piece.text.length > 0) {
                                target.push({ ...choiceItem, text: piece.text, col, length: piece.text.length, underline: piece.underline });
                            };
                            col += piece.text.length;
                        };
                    });
                };
            };
        };

        for (const constant of recordInfo.constants) {
            if (this.activeDisplayFormat && constant.displayFormat && constant.displayFormat !== this.activeDisplayFormat) {
                continue;
            };
            const target = this.isItemDisplayed(constant.indicators, useLiveIndicators) ? items : hiddenItems;
            if (!target) {
                continue;
            };
            const hiddenReason = target === items ? undefined : this.formatShownOnCondition(constant.indicators);

            const trueRow = constant.row;
            const trueCol = constant.col;

            if (trueRow > 0 && trueCol > 0) {
                const activeAttrs = this.getActiveAttributes(constant.attributes, useLiveIndicators);
                // Same reasoning as the field loop above: a bare system keyword (DATE, USER...)
                // renders at its own fixed width, not the raw constant text's length.
                const systemConstantText = getSystemConstantText(constant.name, activeAttrs);
                const isSystemConstant = systemConstantText !== undefined;
                const text = systemConstantText ?? constant.name;
                target.push({
                    kind: 'constant',
                    name: constant.name,
                    text,
                    row: trueRow + rowOffset,
                    col: trueCol + colOffset,
                    length: text.length,
                    lineIndex: constant.lineIndex,
                    color: getDisplayColor(activeAttrs, hasDisplayAttribute(activeAttrs, 'HI')),
                    highIntensity: hasDisplayAttribute(activeAttrs, 'HI'),
                    reverseImage: hasDisplayAttribute(activeAttrs, 'RI'),
                    blink: hasDisplayAttribute(activeAttrs, 'BL'),
                    underline: hasDisplayAttribute(activeAttrs, 'UL'),
                    columnSeparator: hasDisplayAttribute(activeAttrs, 'CS'),
                    nonDisplay: hasDisplayAttribute(activeAttrs, 'ND'),
                    rowOffset,
                    colOffset,
                    isBackground,
                    isInteractive: !isBackground && !hiddenReason,
                    hiddenReason,
                    isInputCapable: false,
                    hasDefaultUnderline: false,
                    // A constant has no LENGTH keyword of its own in DDS — its width *is* its quoted
                    // literal's character count — so it's only resizable when it's a genuine literal
                    // (not a bare system keyword like DATE/USER, whose real display text isn't its
                    // stored name at all). Shrinking below its own trimmed (non-blank) text is never
                    // offered — only trailing blank padding can be added/removed.
                    isResizable: !isSystemConstant,
                    minLength: Math.max(constant.name.replace(/\s+$/, '').length, 1),
                    isResizableLeft: !isSystemConstant,
                    minLengthLeft: Math.max(constant.name.replace(/^\s+/, '').length, 1),
                    menuCommand: isBackground ? undefined : this.menuCommandForConstant(constant.name)
                });
            };
        };

        // Even with indicators resolved (live or resting-state), two genuinely unconditioned
        // items (or ones whose conditions aren't perfectly complementary) could still land on the
        // exact same spot — keep only the first-defined one so they don't render stacked.
        return this.dedupByPosition(items);
    };

    /**
     * Describes the indicator condition a hidden field/constant would show on, as it reads in DDS
     * ("61 N62"; ORed groups joined by "or"), for the preview's tooltip on its ghost.
     * @param indicators - The item's own indicators
     */
    private formatShownOnCondition(indicators: DdsIndicator[] | undefined): string {
        const groups = groupIndicatorsByCondition(indicators).map(group =>
            group.map(ind => (ind.active ? '' : 'N') + String(ind.number).padStart(2, '0')).join(' ')
        );
        return 'shown on ' + groups.join(' or ');
    };

    /**
     * Checks whether a field/constant's own line-level indicators (columns 7-15, e.g. "61"/"N61")
     * are satisfied. Indicators sharing the same `group` (all those coded on one line, plus any
     * ANDed onto it via 'A'-continuation lines) are ANDed together; different groups (started by an
     * 'O'-continuation line) are ORed — matching real DDS conditioning. Indicators with no `group`
     * (the common case: a single, non-continued line) are all treated as one group. With live
     * indicators, checks them against the currently toggled-on set. Otherwise, uses the resting
     * state — every indicator assumed OFF — so only unconditioned items and negated ("N")
     * conditions show; this is what makes mutually-exclusive alternates (e.g. one shown on "61",
     * another on "N61") resolve to a single, deterministic one even when they don't happen to share
     * the same screen position. No indicators at all means "always shown".
     * @param indicators - The item's own indicators
     * @param useLiveIndicators - Whether to check against the toggled-on indicator set, or assume all OFF
     */
    private isItemDisplayed(indicators: DdsIndicator[] | undefined, useLiveIndicators: boolean): boolean {
        if (!indicators || indicators.length === 0) {
            return true;
        };

        const satisfies = (ind: DdsIndicator) =>
            useLiveIndicators ? this.activeIndicators.has(ind.number) === ind.active : !ind.active;

        return groupIndicatorsByCondition(indicators).some(group => group.every(satisfies));
    };

    /**
     * Filters a field/constant's own COLOR()/DSPATR() attributes the same way visibility is
     * filtered: attributes conditioned on a display format other than the active one are dropped
     * first; then, ones whose own indicators aren't satisfied (checked live or against the resting
     * state — see isItemDisplayed) are dropped too. If more than one candidate for the same
     * keyword still remains (e.g. two unconditioned COLOR() lines), keeps just the first-defined one.
     * @param attributes - The field/constant's own attributes
     * @param useLiveIndicators - Whether to check against the toggled-on indicator set, or assume all OFF
     */
    private getActiveAttributes(attributes: AttributeWithIndicators[], useLiveIndicators: boolean): AttributeWithIndicators[] {
        const forFormat = filterForActiveFormat(attributes, this.activeDisplayFormat);
        const displayed = forFormat.filter(attr => this.isItemDisplayed(attr.indicators, useLiveIndicators));

        const seen = new Set<string>();
        const result: AttributeWithIndicators[] = [];
        for (const attr of displayed) {
            const key = attributeGroupKey(attr.value);
            if (seen.has(key)) {
                continue;
            };
            seen.add(key);
            result.push(attr);
        };
        return result;
    };

    /**
     * Resolves whether an input-capable field's automatic default underline is currently suppressed
     * by CHGINPDFT. Per the DDS reference, a bare CHGINPDFT (no parameters) removes the underline
     * that input-capable fields otherwise get by default; CHGINPDFT with parameters only adds the
     * listed attributes and leaves the default underline untouched — so only the bare form is
     * treated as suppressing it here. Indicators are never valid on CHGINPDFT, so — unlike
     * DSPATR()/COLOR() — there's no live/resting-state distinction: whichever level is nearest
     * (field, then record, then file — a lower level always overrides a higher one, same as real
     * DDS) decides unconditionally. A field that codes its own DSPATR() naming UL is exempt: the
     * manual is explicit that CHGINPDFT can't control underlining for such a field, so its own
     * (possibly indicator-conditioned) DSPATR(UL) is the sole authority there — already reflected in
     * the `underline` field, independent of this default.
     * @param recordInfo - The field's own record
     * @param field - The field to check
     */
    private isDefaultUnderlineSuppressed(recordInfo: FieldsPerRecord, field: FieldInfo): boolean {
        const ownsUnderlineAttr = field.attributes?.some(attr => /^DSPATR\(.*\bUL\b.*\)$/i.test(attr.value.trim()));
        if (ownsUnderlineAttr) {
            return false;
        };

        const findChginpdft = (attributes: { value: string; displayFormat?: string }[] | undefined) =>
            filterForActiveFormat(attributes ?? [], this.activeDisplayFormat)
                .find(attr => /^CHGINPDFT(\(|$)/i.test(attr.value.trim()));

        const nearest = findChginpdft(field.attributes) ?? findChginpdft(recordInfo.attributes) ?? findChginpdft(attributesFileLevel);
        return nearest !== undefined && nearest.value.trim().toUpperCase() === 'CHGINPDFT';
    };

    /**
     * Resolves the function keys to show in the preview's legend for a record: every distinct key
     * number among its candidate CAxx/CFxx commands (see `getEffectiveFunctionKeyCommands` — record
     * overriding file), narrowed to the active display format. Unlike a field/constant, a key stays
     * in the legend even when its own indicator condition currently isn't satisfied — it's still
     * *defined*, just not presently enabled — so the caller can render it dimmed; `active` says
     * whether at least one of that key's candidates (there can be more than one — indicator-ANDed,
     * OR'd alternates, or just unconditioned) is currently satisfied (live simulation, same check
     * used everywhere else conditionable in the preview). When more than one candidate exists for a
     * number, the active one's description is shown (falling back to the first candidate's when
     * none currently apply).
     * @param recordName - Name of the record being previewed
     */
    private getVisibleFunctionKeys(recordName: string): { key: string; description: string; active: boolean; isSflDrop: boolean; responseIndicator?: string }[] {
        const forFormat = filterForActiveFormat(getEffectiveFunctionKeyCommands(recordName, this.activeDisplayFormat), this.activeDisplayFormat);
        const sflDropKeyNumber = findSflFoldToggleKeyNumber(recordName, this.activeDisplayFormat);

        const byKeyNumber = new Map<string, FunctionKeyCommand[]>();
        for (const cmd of forFormat) {
            const candidates = byKeyNumber.get(cmd.keyNumber);
            if (candidates) {
                candidates.push(cmd);
            } else {
                byKeyNumber.set(cmd.keyNumber, [cmd]);
            };
        };

        // HELP/PAGEDOWN/PAGEUP map to a dedicated keyboard key, not an Fnn slot, so they get their
        // own label instead of the `F${n}` numbered ones — sorted after all numbered keys, in the
        // order a 5250 keyboard lays them out (Help, then the two Page/Roll keys).
        const NAMED_KEY_LABELS: Record<string, string> = { HELP: 'Help', PAGEUP: 'Page Up', PAGEDOWN: 'Page Down' };
        const NAMED_KEY_ORDER: Record<string, number> = { HELP: 1000, PAGEUP: 1001, PAGEDOWN: 1002 };
        const sortValue = (keyNumber: string): number => NAMED_KEY_ORDER[keyNumber] ?? parseInt(keyNumber, 10);

        const entries = [...byKeyNumber.entries()].sort((a, b) => sortValue(a[0]) - sortValue(b[0]));

        return entries.map(([keyNumber, candidates]) => {
            const activeCandidate = candidates.find(cmd => this.isItemDisplayed(cmd.indicators, this.indicatorsEnabled));
            const chosen = activeCandidate ?? candidates[0];
            return {
                key: NAMED_KEY_LABELS[keyNumber] ?? `F${parseInt(keyNumber, 10)}`,
                description: chosen.description,
                active: Boolean(activeCandidate),
                isSflDrop: keyNumber === sflDropKeyNumber,
                responseIndicator: chosen.responseIndicator
            };
        });
    };

    /**
     * Formats a field's RANGE()/COMP()/VALUES() validity checks for the preview's selection bar,
     * exactly as they read in DDS source (e.g. "VALUES(0 2 4 5 7 8)"), joined with ", " when more
     * than one is coded. Shown unconditionally (not gated by indicators, unlike DSPATR/COLOR/ERRMSG
     * elsewhere in this file) since a validity check's own indicator only controls whether the check
     * is *enforced*, not something the 5250 ever visibly toggles — the point here is just letting the
     * user see what values the field accepts.
     */
    private formatValidityChecksForField(attributes: AttributeWithIndicators[]): string | undefined {
        const checks = filterForActiveFormat(attributes, this.activeDisplayFormat)
            .map(attr => attr.value)
            .filter(value => /^(RANGE|COMP|VALUES)\([^)]+\)$/.test(value));

        return checks.length > 0 ? checks.join(', ') : undefined;
    };

    /**
     * Whether a field's own ERRMSG()/ERRMSGID() is currently active (its conditioning indicator
     * satisfied) — the field it's attached to is shown in reverse image while its error is in
     * effect, same as a real 5250 highlights the field an error message refers to. ERRMSGID behaves
     * identically to ERRMSG here: the manual gives them equal standing as "the" error-message
     * keywords for a field, differing only in where the message text comes from (inline literal vs.
     * a message file this extension can't read).
     */
    private hasActiveErrorMessage(attributes: AttributeWithIndicators[], useLiveIndicators: boolean): boolean {
        const forFormat = filterForActiveFormat(attributes, this.activeDisplayFormat);
        return forFormat.some(attr => /^ERRMSG(ID)?\(/i.test(attr.value) && this.isItemDisplayed(attr.indicators, useLiveIndicators));
    };

    /**
     * Finds the record's currently-active ERRMSG()/ERRMSGID() message, if any: an ERRMSG/ERRMSGID
     * keyword (record-level, or on one of the record's own fields/constants) whose own conditioning
     * indicator is satisfied by the indicator simulation — same gating already used for
     * COLOR()/DSPATR() via isItemDisplayed. ERRMSGID's own real message text lives in an external
     * message file this extension has no access to, so it's shown as a placeholder naming the
     * message ID and file instead of fabricating text. Falls back to the SFLCTL record's own
     * SFLMSG() (a subfile message) when neither is active, matching the DDS manual's stated priority
     * (ERRMSG, then ERRMSGID, then SFLMSG) and its requirement that SFLDSP be in effect for SFLMSG to
     * be processed. Shown on the display's message line (the bottom row) like a real 5250
     * error/subfile message, in white.
     */
    private resolveErrorMessage(recordInfo: FieldsPerRecord): { text: string } | null {
        const candidates: { value: string; indicators?: DdsIndicator[]; displayFormat?: string }[] = [
            ...(recordInfo.attributes ?? []),
            ...recordInfo.fields.flatMap(field => field.attributes),
            ...recordInfo.constants.flatMap(constant => constant.attributes)
        ];

        const displayed = filterForActiveFormat(candidates, this.activeDisplayFormat)
            .filter(attr => this.isItemDisplayed(attr.indicators, this.indicatorsEnabled));

        for (const attr of displayed) {
            const errmsgMatch = attr.value.match(/^ERRMSG\('([^']+)'\s*(\d{2})?\)$/);
            if (errmsgMatch) {
                return { text: errmsgMatch[1] };
            };
        };

        for (const attr of displayed) {
            const errmsgidMatch = attr.value.match(/^ERRMSGID\(\s*(\S+)\s+(\S+)/i);
            if (errmsgidMatch) {
                return { text: `Message ${errmsgidMatch[1]} in ${errmsgidMatch[2]} (text not available in preview)` };
            };
        };

        const recordAttrs = filterForActiveFormat(recordInfo.attributes ?? [], this.activeDisplayFormat);
        const sflDsp = recordAttrs.find(attr => attr.value === 'SFLDSP');
        const sflDspActive = sflDsp ? this.isItemDisplayed(sflDsp.indicators, this.indicatorsEnabled) : false;
        if (sflDspActive) {
            for (const attr of displayed) {
                const sflmsgMatch = attr.value.match(/^SFLMSG\('([^']+)'\s*(\d{2})?\)$/);
                if (sflmsgMatch) {
                    return { text: sflmsgMatch[1] };
                };
            };
        };
        return null;
    };

    /**
     * Keeps only the first (lowest lineIndex) item at each exact (row, col), so alternate
     * constants/fields that occupy the same spot don't render stacked on top of each other.
     */
    private dedupByPosition(items: PreviewItem[]): PreviewItem[] {
        const bestByPosition = new Map<string, PreviewItem>();

        for (const item of items) {
            const key = item.row + ',' + item.col;
            const existing = bestByPosition.get(key);
            if (!existing || item.lineIndex < existing.lineIndex) {
                bestByPosition.set(key, item);
            };
        };

        const kept = new Set(bestByPosition.values());
        return items.filter(item => kept.has(item));
    };

    /**
     * Collects the distinct indicator numbers referenced by a record's own fields/constants, and
     * its own record-level attributes (e.g. a record-level ERRMSG()) — used to populate the
     * indicator toggle list in the toolbar.
     */
    /** The indicator sets saved for the previewed record of the current source. */
    private currentIndicatorSets() {
        const source = ExtensionState.lastDdsDocument?.uri;
        return source ? getIndicatorSets(source, this.recordName) : [];
    };

    /**
     * Turns on the given indicators (a saved set's, or all of them), and off every other one.
     * Indicators the record no longer has are left out.
     */
    private setActiveIndicators(on: number[]): void {
        const available = this.lastRecordInfo ? this.collectIndicatorNumbers(this.lastRecordInfo) : [];
        // Changed in place: it's the Set remembered for this record (see activeIndicatorsFor)
        this.activeIndicators.clear();
        for (const number of on) {
            if (available.includes(number)) {
                this.activeIndicators.add(number);
            };
        };
        this.renderRecord();
    };

    /** Re-renders every panel showing this record: they share the indicators that are on. */
    private renderRecord(): void {
        for (const panel of RecordPreviewPanel.panels) {
            if (panel.recordName === this.recordName && panel.documentUri === this.documentUri) {
                panel.render();
            };
        };
    };

    /**
     * The ⋮ menu next to the Indicators toggle: the record's saved sets first (picking one turns
     * its indicators on and the rest off; its trash button deletes it, and the menu stays open),
     * then turning every indicator on or off, and saving the indicators on now as a set.
     */
    private async showIndicatorMenu(): Promise<void> {
        const source = ExtensionState.lastDdsDocument?.uri;
        if (!this.lastRecordInfo || !source) {
            return;
        };
        const recordName = this.recordName;
        const available = this.collectIndicatorNumbers(this.lastRecordInfo).sort((a, b) => a - b);
        const describeOn = (on: number[]) => on.length > 0 ? `on: ${on.map(number => String(number).padStart(2, '0')).join(', ')}` : 'all off';
        const deleteButton: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Delete this set' };

        type MenuItem = vscode.QuickPickItem & { setName?: string; run?: () => void | Promise<void> };
        const buildItems = (): MenuItem[] => {
            const sets = getIndicatorSets(source, recordName);
            const nowOn = available.filter(number => this.activeIndicators.has(number));
            const isOnNow = (on: number[]) => {
                const setOn = on.filter(number => available.includes(number));
                return setOn.length === nowOn.length && setOn.every(number => this.activeIndicators.has(number));
            };
            const items: MenuItem[] = [];
            if (sets.length > 0) {
                items.push({ label: 'Saved sets', kind: vscode.QuickPickItemKind.Separator });
                for (const set of sets) {
                    items.push({
                        label: `${isOnNow(set.on) ? '$(check)' : '$(blank)'} ${set.name}`,
                        description: describeOn(set.on.filter(number => available.includes(number))),
                        buttons: [deleteButton],
                        setName: set.name,
                        run: () => this.setActiveIndicators(set.on)
                    });
                };
            };
            items.push({ label: 'Indicators', kind: vscode.QuickPickItemKind.Separator });
            if (nowOn.length < available.length) {
                items.push({ label: 'All Indicators On', description: 'turn on every indicator of this record', run: () => this.setActiveIndicators(available) });
            };
            if (nowOn.length > 0) {
                items.push({ label: 'All Indicators Off', description: 'turn off every indicator of this record', run: () => this.setActiveIndicators([]) });
            };
            items.push({ label: 'Save Indicator Set...', description: `save the indicators as they are now (${describeOn(nowOn)})`, run: () => this.saveCurrentIndicatorSet() });
            return items;
        };

        const quickPick = vscode.window.createQuickPick<MenuItem>();
        quickPick.title = `Indicators (${recordName})`;
        quickPick.placeholder = 'Pick a saved set, or what to do';
        quickPick.items = buildItems();

        quickPick.onDidTriggerItemButton(async event => {
            if (event.button === deleteButton && event.item.setName !== undefined) {
                await deleteIndicatorSet(source, recordName, event.item.setName);
                quickPick.items = buildItems();
                this.render();
            };
        });
        quickPick.onDidAccept(() => {
            const picked = quickPick.selectedItems[0];
            quickPick.hide();
            void picked?.run?.();
        });
        quickPick.onDidHide(() => quickPick.dispose());
        quickPick.show();
    };

    /** Asks for a name and saves the indicators on now as a set of the previewed record. */
    private async saveCurrentIndicatorSet(): Promise<void> {
        const source = ExtensionState.lastDdsDocument?.uri;
        if (!source || !this.lastRecordInfo) {
            return;
        };
        const recordName = this.recordName;
        const available = this.collectIndicatorNumbers(this.lastRecordInfo);
        const on = available.filter(number => this.activeIndicators.has(number)).sort((a, b) => a - b);
        const existing = getIndicatorSets(source, recordName);
        const describeOn = (numbers: number[]) => numbers.length > 0
            ? `on: ${numbers.map(number => String(number).padStart(2, '0')).join(', ')}, the rest off`
            : 'all off';

        const name = (await vscode.window.showInputBox({
            title: `Save Indicator Set (${recordName})`,
            prompt: `A name for the indicators as they are now (${describeOn(on)})`,
            placeHolder: 'e.g. New customer, Change mode, Error',
            value: existing.find(set => set.on.join() === on.join())?.name ?? '',
            validateInput: value => value.trim() ? undefined : 'Type a name for the set.'
        }))?.trim();
        if (!name) {
            return;
        };

        const replaced = existing.find(set => set.name === name);
        if (replaced && replaced.on.join() !== on.join()) {
            const answer = await vscode.window.showWarningMessage(
                `Record ${recordName} already has a set named "${name}" (${describeOn(replaced.on)}). Replace it?`,
                { modal: true },
                'Replace'
            );
            if (answer !== 'Replace') {
                return;
            };
        };

        await saveIndicatorSet(source, recordName, name, on);
        this.render();
    };

    private collectIndicatorNumbers(recordInfo: FieldsPerRecord): number[] {
        const numbers = new Set<number>();
        for (const attr of recordInfo.attributes ?? []) {
            for (const ind of attr.indicators ?? []) {
                numbers.add(ind.number);
            };
        };
        for (const field of recordInfo.fields) {
            for (const ind of field.indicators ?? []) {
                numbers.add(ind.number);
            };
            for (const attr of field.attributes) {
                for (const ind of attr.indicators ?? []) {
                    numbers.add(ind.number);
                };
            };
        };
        for (const constant of recordInfo.constants) {
            for (const ind of constant.indicators ?? []) {
                numbers.add(ind.number);
            };
            for (const attr of constant.attributes) {
                for (const ind of attr.indicators ?? []) {
                    numbers.add(ind.number);
                };
            };
        };
        return [...numbers];
    };

    /**
     * Whether the fold/truncate toggle is offered at all: only while previewing the SFLCTL (header)
     * record, never while previewing the SFL detail record itself — the detail's own preview always
     * shows every row instead (see resolveSubfileExpanded), so every field/constant stays visible and
     * editable, and there's never a "was it hidden or did I really drag it there" question when
     * moving one. Previewing the header shows the detail as a (non-interactive) background pairing,
     * where toggling between truncated and folded is purely visual and doesn't touch draggability.
     */
    private canToggleSubfileFold(): boolean {
        const record = fieldsPerRecords.find(r => r.record === this.recordName);
        return !record || !isSflRecordInfo(record);
    };

    /** The panel's tab title: "Preview: RECORD", or "Preview: MENU (menu)" for a menu image. A
     * record's own tab only has the name, to tell it from the main one. */
    private static titleFor(recordName: string, ownTab: boolean): string {
        const document = ExtensionState.lastDdsDocument;
        const name = document && isMenuImageDocument(document) ? `${recordName} (menu)` : recordName;
        return ownTab ? name : `Preview: ${name}`;
    };

    /**
     * True when the previewed source is a menu image (MNUDDS). As in SDA, a menu only takes
     * constants (with colors and attributes): no new fields, no indicators, one fixed 24x80 size.
     */
    private isMenu(): boolean {
        const document = ExtensionState.lastDdsDocument;
        return !!document && isMenuImageDocument(document);
    };

    /**
     * On a menu image, the command line the created menu adds at the bottom of the display
     * ("===>"), as the CRTMNU options chosen in the preview's toolbar would show it — see
     * menuBottomLayout. Its place is fixed: moving the prompt constant doesn't move it. It isn't
     * in the source, so it can't be selected or moved.
     * @param items - The record's items, to check the prompt constant is in this record
     */
    private buildMenuBottomItems(items: PreviewItem[]): PreviewItem[] {
        const document = ExtensionState.lastDdsDocument;
        // Only on a menu image with its "Selection or command" prompt (the record of the menu)
        if (!document || !isMenuImageDocument(document)) {
            return [];
        };
        const promptLine = findCmdPromptConstantLine(document.getText().split(/\r?\n/));
        if (!items.some(item => item.isInteractive && item.lineIndex === promptLine)) {
            return [];
        };

        const colors = getDdsColorMap();
        return menuBottomLayout(getMenuCreateOptions(document.uri)).map(part => ({
            kind: 'constant',
            name: part.kind === 'keys' ? 'Function keys' : 'Command line',
            text: part.text,
            row: part.row,
            col: part.col,
            length: part.length,
            lineIndex: -1,
            color: part.kind === 'keys' ? colors.BLU : colors.GRN,
            highIntensity: false,
            reverseImage: false,
            blink: false,
            underline: part.kind === 'entry',
            columnSeparator: false,
            nonDisplay: false,
            rowOffset: 0,
            colOffset: 0,
            isBackground: false,
            isInteractive: false,
            isInputCapable: false,
            hasDefaultUnderline: false
        }));
    };

    /**
     * On a menu image, why any of these placements can't be done (the rows the created menu keeps
     * for itself, see menuPlacementRefusal); undefined if they all can, or if it isn't a menu.
     * @param placements - Where each element would go; lineIndex for one that already exists
     */
    private menuPlacementRefusalFor(placements: Array<{ lineIndex?: number; row: number; col: number }>): string | undefined {
        const document = ExtensionState.lastDdsDocument;
        if (!document || !this.isMenu()) {
            return undefined;
        };
        for (const placement of placements) {
            const refusal = menuPlacementRefusal(document, placement.lineIndex, placement.row, placement.col);
            if (refusal) {
                return refusal;
            };
        };
        return undefined;
    };

    /**
     * On a menu image, the tooltip line for a constant that shows an option number ("1.", "10.",
     * "90. Sign Off"): that option's command from the menu's commands member (MENUQQ).
     * Undefined for any other constant, or while the commands member is still being read.
     */
    private menuCommandForConstant(constantName: string): string | undefined {
        const document = ExtensionState.lastDdsDocument;
        if (!document || !isMenuImageDocument(document)) {
            return undefined;
        };
        const option = menuOptionOfConstant(constantName.replace(/^'([\s\S]*)'$/, '$1'));
        if (option === undefined) {
            return undefined;
        };
        const menuCommands = getMenuCommandsFor(document);
        if (!menuCommands) {
            return undefined;
        };
        const command = menuCommands.commands.find(c => c.option === option);
        return command ? `Option ${option}: ${command.command}` : `Option ${option}: no command`;
    };

    /**
     * Resolves whether a subfile's fold/truncate simulation is currently "folded": always folded
     * while previewing the SFL detail record directly, so every field/constant stays visible and
     * editable at a glance (see `canToggleSubfileFold` — folding is never offered there in the first
     * place, precisely so it can never be anything else). While previewing the SFLCTL (header)
     * record, it's whatever the user last explicitly toggled to (`subfileExpandedOverride`),
     * persisting across which record is being previewed — same as the Indicators toggle — or, before
     * the user has touched it at all, the DDS-declared initial state (see sflInitiallyFolded:
     * SFLFOLD starts folded, SFLDROP alone starts truncated).
     */
    private resolveSubfileExpanded(): boolean {
        if (!this.canToggleSubfileFold()) {
            return true;
        };
        return this.subfileExpandedOverride ?? sflInitiallyFolded(this.recordName);
    };

    /**
     * Builds a subfile's actually-displayed base row(s) plus its repeating page rows (SFLPAG),
     * stacked downward. The repeats are display-only: dragging/clicking always targets the single
     * real source line, so only the base instance stays interactive.
     *
     * Accounts for the simulated truncated/folded state (see `resolveSubfileExpanded`): folded shows
     * `baseItems` as-is, `SFLPAG` times, each instance the record's full (multi-row) height — per
     * the DDS reference, that's exactly what SFLPAG counts. Truncated instead shows only each
     * instance's first template row, one screen row apart instead of the full row span — since that
     * uses the same total screen space one row at a time rather than several, proportionally more
     * instances fit in it (`SFLPAG` times however many rows a folded instance spans), matching "more
     * records are displayed [truncated] than are specified on SFLPAG" in the reference.
     *
     * A horizontal subfile (SFLLIN on the control record) places the instances in columns instead
     * of a single stack — see `layoutSubfileInstances`.
     * @param baseItems - The subfile's own items, as built for its first (real) row, at full height
     * @param recordName - Name of the subfile (SFL) record
     * @param maxCol - Last usable screen column (absolute, canvas coordinates): the screen's width, or the window's right edge
     */
    private buildSubfileDisplayItems(baseItems: PreviewItem[], recordName: string, maxCol: number): { visibleBase: PreviewItem[]; repeats: PreviewItem[] } {
        if (baseItems.length === 0) {
            return { visibleBase: baseItems, repeats: [] };
        };

        const rows = baseItems.map(item => item.row);
        const minRow = Math.min(...rows);
        const foldedRowSpan = Math.max(...rows) - minRow + 1;

        const truncated = !this.resolveSubfileExpanded() && findSflFoldToggleKeyNumber(recordName, this.activeDisplayFormat) !== undefined;
        const visibleBase = truncated ? baseItems.filter(item => item.row === minRow) : baseItems;
        const rowSpan = truncated ? 1 : foldedRowSpan;

        const sflPag = findSubfilePageSize(recordName, this.activeDisplayFormat);
        if (!sflPag || sflPag <= 1) {
            return { visibleBase, repeats: [] };
        };

        const pageCount = truncated ? sflPag * foldedRowSpan : sflPag;

        const spacing = findSubfileLineSpacing(recordName, this.activeDisplayFormat);
        const horizontal = spacing === undefined ? undefined : {
            minCol: Math.min(...visibleBase.map(item => item.col)),
            maxEnd: Math.max(...visibleBase.map(item => item.col + item.length - 1)),
            spacing,
            maxCol
        };

        const repeats: PreviewItem[] = [];
        for (const { rowOffset, colOffset } of layoutSubfileInstances(pageCount, rowSpan, horizontal).slice(1)) {
            for (const item of visibleBase) {
                repeats.push({ ...item, row: item.row + rowOffset, col: item.col + colOffset, isInteractive: false });
            };
        };

        return { visibleBase, repeats };
    };

    /**
     * Handles messages posted from the webview: click-to-navigate, drag-to-move, window resize,
     * and overlay selection.
     */
    private async onDidReceiveMessage(message: any): Promise<void> {
        // The panel of another document: only what doesn't depend on the source
        if (!this.isForCurrentDocument() && !['toggleFocusMode', 'openConfiguration', 'openManual'].includes(message?.type)) {
            this.render();
            return;
        };

        if (message?.type === 'openMenuCommands' && ExtensionState.lastDdsDocument && this.isMenu() && !RecordPreviewPanel.isFocusModeActive()) {
            await vscode.commands.executeCommand('dspf-edit.menu-commands', ExtensionState.lastDdsDocument.uri);
            return;
        };

        if (message?.type === 'compileMenu' && ExtensionState.lastDdsDocument && this.isMenu()) {
            await vscode.commands.executeCommand('dspf-edit.compile-menu', ExtensionState.lastDdsDocument.uri);
            return;
        };

        if (message?.type === 'setMenuOptions' && ExtensionState.lastDdsDocument && this.isMenu()) {
            const commandLine = ['*LONG', '*SHORT', '*NONE'].includes(message.commandLine) ? message.commandLine : '*LONG';
            await setMenuCreateOptions(ExtensionState.lastDdsDocument.uri, { commandLine, functionKeys: message.functionKeys === true });
            this.render();
            return;
        };

        if (message?.type === 'navigate' && typeof message.lineIndex === 'number') {
            await this.navigateToLine(message.lineIndex);
            return;
        };

        if (message?.type === 'undo' || message?.type === 'redo') {
            await this.undoInSource(message.type);
            return;
        };

        if (message?.type === 'move' && Array.isArray(message.moves)) {
            // On a menu, nothing goes on the rows the created menu keeps for itself
            const refusal = this.menuPlacementRefusalFor(message.moves.map((move: { lineIndex: number; newRow: number; newCol: number; rowOffset: number; colOffset: number }) =>
                ({ lineIndex: move.lineIndex, row: move.newRow - move.rowOffset, col: move.newCol - move.colOffset })));
            if (refusal) {
                vscode.window.showWarningMessage(refusal);
                this.render();
                return;
            };
            await this.moveElements(message.moves);
            return;
        };

        if (message?.type === 'resizeField' && typeof message.lineIndex === 'number' && typeof message.newLength === 'number') {
            await this.resizeField(message.lineIndex, message.newLength);
            return;
        };

        if (message?.type === 'resizeConstant' && typeof message.lineIndex === 'number' && typeof message.newLength === 'number') {
            await this.resizeConstant(message.lineIndex, message.newLength);
            return;
        };

        if (message?.type === 'resizeConstantLeft' && typeof message.lineIndex === 'number' && typeof message.newLength === 'number') {
            await this.resizeConstantLeft(message.lineIndex, message.newLength);
            return;
        };

        if (message?.type === 'resize' && typeof message.newRows === 'number' && typeof message.newCols === 'number') {
            await this.resizeWindow(message.newRows, message.newCols);
            return;
        };

        if (message?.type === 'moveWindow' && typeof message.newRow === 'number' && typeof message.newCol === 'number') {
            await this.moveWindowPosition(message.newRow, message.newCol);
            return;
        };

        if (message?.type === 'editWindowTitle') {
            await this.editWindowTitle();
            return;
        };

        if (message?.type === 'windowMenu') {
            await this.showWindowMenu();
            return;
        };

        if (message?.type === 'alignWindow') {
            const target = WINDOW_ALIGNMENTS.find(a => a.axis === message.axis && a.alignment === message.alignment);
            if (target) {
                await this.alignWindow(target);
            };
            return;
        };

        if (message?.type === 'centerElement' && typeof message.lineIndex === 'number') {
            await this.centerElement(message.lineIndex);
            return;
        };

        if (message?.type === 'elementMenu' && Array.isArray(message.lineIndices)) {
            await this.showElementMenu(message.lineIndices);
            return;
        };

        if (message?.type === 'deleteSelection' && Array.isArray(message.lineIndices)) {
            await this.deleteSelection(message.lineIndices);
            return;
        };

        if (message?.type === 'switchToRecord' && typeof message.recordName === 'string') {
            // Reuses the exact same retargeting path as the tree/CodeLens (dspf-edit.preview-record.ts's
            // "dspf-edit.preview-record-by-name"), so the panel keeps following the newly-targeted
            // record's own refresh source afterwards, same as any other way of switching records.
            await vscode.commands.executeCommand('dspf-edit.preview-record-by-name', message.recordName);
            return;
        };

        if (message?.type === 'addConstantAt' && typeof message.row === 'number' && typeof message.col === 'number') {
            const refusal = this.menuPlacementRefusalFor([{ row: message.row, col: message.col }]);
            if (refusal) {
                vscode.window.showWarningMessage(refusal);
                return;
            };
            await this.addConstantAt(message.row, message.col);
            return;
        };

        if (message?.type === 'addFieldAt' && typeof message.row === 'number' && typeof message.col === 'number') {
            await this.addFieldAt(message.row, message.col);
            return;
        };

        if (message?.type === 'copyElementAt' && typeof message.row === 'number' && typeof message.col === 'number') {
            const refusal = this.menuPlacementRefusalFor([{ row: message.row, col: message.col }]);
            if (refusal) {
                vscode.window.showWarningMessage(refusal);
                return;
            };
            await this.copyElementAt(message.row, message.col);
            return;
        };

        // One record at a time rather than the whole list: the list never offers the record being
        // previewed, so replacing the set would drop it — and it should still be checked when the
        // user switches back to another record.
        if (message?.type === 'setOverlay' && typeof message.recordName === 'string') {
            if (message.checked) {
                this.overlayRecordNames.add(message.recordName);
            } else {
                this.overlayRecordNames.delete(message.recordName);
            };
            this.render();
            return;
        };

        if (message?.type === 'setDisplayFormat' && typeof message.name === 'string') {
            this.activeDisplayFormat = message.name || undefined;
            this.render();
            return;
        };

        if (message?.type === 'setIndicatorsEnabled') {
            this.indicatorsEnabled = Boolean(message.enabled);
            this.render();
            return;
        };

        if (message?.type === 'toggleIndicator' && typeof message.number === 'number') {
            if (this.activeIndicators.has(message.number)) {
                this.activeIndicators.delete(message.number);
            } else {
                this.activeIndicators.add(message.number);
            };
            this.renderRecord();
            return;
        };

        if (message?.type === 'indicatorMenu') {
            void this.showIndicatorMenu();
            return;
        };

        if (message?.type === 'toggleSubfileDrop') {
            // Defense in depth: the webview already disables the badge's click handler while
            // previewing the detail record directly (see canToggleSubfileFold), but a stray/stale
            // message shouldn't be able to fold it open there regardless.
            if (this.canToggleSubfileFold()) {
                this.subfileExpandedOverride = !this.resolveSubfileExpanded();
                this.render();
            };
            return;
        };

        if (message?.type === 'sflpagIncrement') {
            await this.adjustSubfilePageSize(1);
            return;
        };

        if (message?.type === 'sflpagDecrement') {
            await this.adjustSubfilePageSize(-1);
        };

        if (message?.type === 'toggleFocusMode') {
            await this.toggleFocusMode();
            return;
        };

        if (message?.type === 'openManual') {
            await this.showManualMenu();
            return;
        };

        if (message?.type === 'openConfiguration') {
            // Guards the same rule the button's own disabled state already enforces: opening the
            // Configuration panel "beside" this one would silently drop focus mode (see
            // 'focusModeChanged' in the injected script) instead of respecting it.
            if (!RecordPreviewPanel.isFocusModeActive()) {
                await vscode.commands.executeCommand('dspf-edit.configure-preview-colors');
            };
            return;
        };
    };

    /**
     * The "? Manual" button: a short list of manual pages to open in the browser, the one about
     * what's being previewed first (Menus for a menu image, Windows for a window record, Subfiles for a subfile record),
     * then the Screen Preview guide, the Quick Start and the whole manual.
     */
    private async showManualMenu(): Promise<void> {
        const record = fieldsPerRecords.find(r => r.record === this.recordName);
        const isWindow = getEffectiveSize(this.recordName, this.activeDisplayFormat)?.source === 'window';
        const isSubfile = record ? (isSflRecordInfo(record) || isSflCtlRecordInfo(record)) : false;

        type ManualPage = vscode.QuickPickItem & { path: string };
        const pages: ManualPage[] = [
            ...(this.isMenu() ? [{ label: '$(list-ordered) Menus', description: `about menu ${this.recordName}`, path: 'guides/menus/' }] : []),
            ...(isSubfile ? [{ label: '$(list-ordered) Subfiles', description: `about ${this.recordName}`, path: 'guides/subfiles/' }] : []),
            ...(isWindow ? [{ label: '$(window) Windows', description: `about ${this.recordName}`, path: 'guides/windows/' }] : []),
            { label: '$(preview) Screen Preview', description: 'this panel: toolbar, dragging, overlays, indicators', path: 'guides/screen-preview/' },
            { label: '$(rocket) Quick Start', description: 'the first steps', path: 'quickstart/' },
            { label: '$(book) The whole manual', description: 'every guide', path: '' }
        ];
        const picked = await vscode.window.showQuickPick(pages, {
            title: 'DSPF-edit manual',
            placeHolder: 'Select a page to open in the browser'
        });
        if (picked) {
            await vscode.env.openExternal(vscode.Uri.parse(`${MANUAL_URL}${picked.path}`));
        };
    };

    /**
     * Toggles "focus mode": maximizes the preview's editor group so it fills the editing area,
     * hiding the DDS source editor beside it. The Side Bar (tree view) isn't part of the editor
     * grid, so it stays visible throughout. VS Code doesn't tell whether a group is maximized, so
     * it only reflects toggles made through this button, and what is known to undo them (see
     * setFocusColumn).
     */
    private async toggleFocusMode(): Promise<void> {
        if (RecordPreviewPanel.changingFocus) {
            return;
        };
        if (RecordPreviewPanel.hiddenGroups) {
            await RecordPreviewPanel.showHiddenGroups(this);
            return;
        };
        if (!RecordPreviewPanel.isFocusModeActive() && previewsInSeveralGroups() && await canHideGroups()) {
            await this.hideGroups();
            return;
        };

        const turnOn = !RecordPreviewPanel.isFocusModeActive();
        if (turnOn && vscode.window.tabGroups.all.length < 2) {
            vscode.window.showInformationMessage('Focus hides the code beside the preview: there is nothing beside it now.');
            return;
        };

        this.panel.reveal(undefined, false);
        await vscode.commands.executeCommand('workbench.action.toggleMaximizeEditorGroup');
        RecordPreviewPanel.setFocusColumn(turnOn ? this.panel.viewColumn : undefined);
    };

    /**
     * Records which editor group focus mode has maximized (undefined: none, it's off) and shows it on
     * every panel's button. While on, it goes off by itself when VS Code restores the groups: on
     * switching to another group, and on opening or closing one.
     */
    private static setFocusColumn(column: vscode.ViewColumn | undefined): void {
        RecordPreviewPanel.focusColumn = column;
        RecordPreviewPanel.focusSubscription?.dispose();
        RecordPreviewPanel.focusSubscription = column === undefined ? undefined
            : vscode.window.tabGroups.onDidChangeTabGroups(event => {
                if (event.opened.length > 0 || event.closed.length > 0
                    || vscode.window.tabGroups.activeTabGroup.viewColumn !== column) {
                    RecordPreviewPanel.setFocusColumn(undefined);
                };
            });

        for (const panel of RecordPreviewPanel.panels) {
            panel.postFocusMode();
        };
    };

    /**
     * Turns focus mode on with previews in several groups: hides the groups without one, leaving every
     * preview in sight. It goes off by itself when something hidden is brought to the front.
     */
    private async hideGroups(): Promise<void> {
        const { lastDdsDocument, lastDdsEditor } = ExtensionState;
        const shown = [...RecordPreviewPanel.panels].filter(panel => panel.panel.visible && panel !== this);

        RecordPreviewPanel.changingFocus = true;
        try {
            const hidden = await hideOtherGroups();
            if (!hidden) {
                vscode.window.showInformationMessage('Focus hides the code beside the previews: there is nothing beside them now.');
                return;
            };
            RecordPreviewPanel.hiddenGroups = hidden;

            // The merged tabs come to the front of the group they go to
            for (const panel of shown.filter(p => RecordPreviewPanel.panels.has(p))) {
                panel.panel.reveal(undefined, true);
            };
            this.panel.reveal(undefined, false);
            await new Promise(resolve => setTimeout(resolve, 200));
            await this.keepWorkingWith(lastDdsDocument, lastDdsEditor);

            RecordPreviewPanel.focusSubscription?.dispose();
            const showIfUncovered = () => {
                if (vscode.window.tabGroups.all.some(group => group.activeTab && isHiddenTab(hidden, group.activeTab))) {
                    void RecordPreviewPanel.showHiddenGroups();
                };
            };
            RecordPreviewPanel.focusSubscription = vscode.Disposable.from(
                vscode.window.tabGroups.onDidChangeTabs(showIfUncovered),
                vscode.window.tabGroups.onDidChangeTabGroups(showIfUncovered)
            );
        } finally {
            RecordPreviewPanel.changingFocus = false;
            for (const panel of RecordPreviewPanel.panels) {
                panel.postFocusMode();
            };
        };
    };

    /**
     * Turns focus mode off after hideGroups: puts back what it hid.
     * @param from - The preview it's turned off from, which keeps the focus. Without one, the source gets it
     */
    private static async showHiddenGroups(from?: RecordPreviewPanel): Promise<void> {
        const hidden = RecordPreviewPanel.hiddenGroups;
        if (!hidden || RecordPreviewPanel.changingFocus) {
            return;
        };

        const { lastDdsDocument, lastDdsEditor } = ExtensionState;
        const shown = [...RecordPreviewPanel.panels].filter(panel => panel.panel.visible);
        RecordPreviewPanel.changingFocus = true;
        RecordPreviewPanel.focusSubscription?.dispose();
        RecordPreviewPanel.focusSubscription = undefined;
        try {
            await restoreGroups(hidden);
            RecordPreviewPanel.hiddenGroups = undefined;

            for (const panel of shown.filter(p => RecordPreviewPanel.panels.has(p))) {
                panel.panel.reveal(undefined, true);
            };
            // The source goes where the cursor was taken to while it was hidden
            const column = lastDdsDocument && vscode.window.tabGroups.all.find(group => group.tabs.some(tab =>
                tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === lastDdsDocument.uri.toString()))?.viewColumn;
            if (lastDdsDocument && column) {
                await vscode.window.showTextDocument(lastDdsDocument, { viewColumn: column, selection: lastDdsEditor?.selection });
            };
            if (from && RecordPreviewPanel.panels.has(from)) {
                from.panel.reveal(undefined, false);
            };
        } finally {
            RecordPreviewPanel.hiddenGroups = undefined;
            RecordPreviewPanel.changingFocus = false;
            for (const panel of RecordPreviewPanel.panels) {
                panel.postFocusMode();
            };
        };
    };

    /**
     * Goes back to working with a source after hiding the groups, which brings any other source among
     * them to the front for a moment. The source's own editor is hidden: edits don't need it, and it
     * keeps the cursor for when it's shown again.
     */
    private async keepWorkingWith(document: vscode.TextDocument | undefined, editor: vscode.TextEditor | undefined): Promise<void> {
        const changed = ExtensionState.lastDdsDocument !== document;
        ExtensionState.lastDdsDocument = document;
        ExtensionState.lastDdsEditor = editor;
        if (changed && document) {
            ExtensionState.clearTimeout();
            this.forceReparse(document);
        };
    };

    /** Shows on this panel's own button whether focus mode is on. */
    private postFocusMode(): void {
        this.panel.webview.postMessage({ type: 'focusModeChanged', active: RecordPreviewPanel.isFocusModeActive() });
    };

    /**
     * Navigates the DDS editor to the given line (used when clicking a field/constant in the preview),
     * and also selects the matching node in the tree view, if one is found.
     * @param lineIndex - Zero-based line index to jump to
     */
    private async navigateToLine(lineIndex: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const position = new vscode.Position(lineIndex, 0);
        // Without giving the focus to the source while it's in sight: VS Code enlarges a group at its
        // minimum size when it becomes the active one, so every click would resize the editors.
        const visible = vscode.window.visibleTextEditors;
        const inSight = visible.includes(editor) ? editor : visible.find(other => other.document === editor.document);
        if (inSight) {
            inSight.selection = new vscode.Selection(position, position);
            inSight.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
        } else {
            await RecordPreviewPanel.revealInSourceEditor(editor, position);
        };

        await this.syncTreeSelection(lineIndex);
    };

    /**
     * Undoes or redoes the last change of the source, from the preview: VS Code only does it on the
     * focused editor, so the source gets the focus. Does nothing in focus mode, which that would undo.
     */
    private async undoInSource(command: 'undo' | 'redo'): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || RecordPreviewPanel.isFocusModeActive()) {
            return;
        };

        await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn });
        await vscode.commands.executeCommand(command);
    };

    /**
     * Selects the given field/constant's node in the tree view — but only while the tree is
     * actually visible. TreeView.reveal() opens its containing view when it's hidden, so someone who
     * hid the Side Bar (Ctrl/Cmd+B) to work in the preview alone would get it back on every click.
     * Instead, the line is remembered and synced as soon as the tree is shown again, by whatever
     * means the user chooses to show it.
     * @param lineIndex - Zero-based source line index of the field/constant to select
     */
    private async syncTreeSelection(lineIndex: number): Promise<void> {
        const treeView = this.treeProvider?.getTreeView();
        if (!this.treeProvider || !treeView) {
            return;
        };

        // Only the last element clicked in any of the previews is selected
        for (const panel of RecordPreviewPanel.panels) {
            panel.pendingTreeSyncLine = undefined;
        };

        if (!treeView.visible) {
            this.pendingTreeSyncLine = lineIndex;
            this.treeVisibilitySubscription ??= treeView.onDidChangeVisibility(event => {
                if (event.visible && this.pendingTreeSyncLine !== undefined) {
                    const pending = this.pendingTreeSyncLine;
                    this.pendingTreeSyncLine = undefined;
                    void this.syncTreeSelection(pending);
                };
            });
            return;
        };

        const node = await this.treeProvider.findFieldOrConstantNode(lineIndex);
        if (node) {
            RecordPreviewPanel.treeSyncLine = lineIndex;
            clearTimeout(RecordPreviewPanel.treeSyncTimeout);
            RecordPreviewPanel.treeSyncTimeout = setTimeout(() => {
                RecordPreviewPanel.treeSyncLine = undefined;
            }, 1000);
            try {
                await treeView.reveal(node, { select: true, focus: false, expand: true });
            } catch {
                // Ignore reveal errors (e.g. the item is currently filtered out of the tree).
            };
        };
    };

    /** Says why a move wasn't made. */
    private showMoveRefusal(message: string): void {
        vscode.window.showWarningMessage(message);
    };

    /** Asks before a move that moves other elements too. */
    private async confirmMove(message: string): Promise<boolean> {
        return await vscode.window.showWarningMessage(message, { modal: true }, 'Move') === 'Move';
    };

    /**
     * Applies a drag-and-drop move from the preview (one item, or several dragged together as a
     * multi-selection): writes each one's new row/column back into its own DDS source line, at the
     * fixed raw columns 38-41 (row/line spec) and 41-44 (column/position spec). All moves land in a single
     * WorkspaceEdit, so a group move is also a single undo step.
     * Each screen position is converted back to record-local coordinates using the offset that was
     * applied when its item was built (non-zero only for a window's own fields/constants).
     * An element positioned relative to the one before it ("+n", blank Line) gets a fixed position,
     * unless the "Moving Elements" setting keeps it relative (see planMoves): then it gets a new "+n",
     * a move it can't make that way is refused with a message, and moving others along with it, being
     * positioned after it, is asked about first. One message for the whole selection.
     * @param moves - One entry per moved field/constant: its line index, new screen row/col, and
     * the row/col offset to subtract to get back to record-local coordinates
     */
    private async moveElements(moves: Array<{ lineIndex: number; newRow: number; newCol: number; rowOffset: number; colOffset: number }>): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const keepRelative = !getMoveRelativeToFixed();
        const recordInfo = this.lastRecordInfo;
        const elements: PositionedElement[] = recordInfo
            ? [...recordInfo.fields, ...recordInfo.constants]
                .filter(element => element.row > 0 && element.col > 0)
                .map(element => ({ lineIndex: element.lineIndex, name: element.name, row: element.row, col: element.col, relative: element.relative }))
            : [];
        const plan = planMoves(elements, moves.map(move => ({
            lineIndex: move.lineIndex, row: move.newRow - move.rowOffset, col: move.newCol - move.colOffset
        })), keepRelative);

        if ('refused' in plan) {
            const names = plan.refused.join(', ');
            const one = plan.refused.length === 1;
            this.showMoveRefusal(plan.reason === 'row'
                ? `${names} ${one ? 'is' : 'are'} positioned relative to the element before ${one ? 'it' : 'them'}, so ${one ? 'it' : 'they'} can only move along ${one ? 'its' : 'their'} row. Nothing was moved.`
                : `${names} must stay between +${MIN_PLUS} and +${MAX_PLUS} positions after the end of the element before ${one ? 'it' : 'them'}. Nothing was moved.`);
            this.render();
            return;
        };

        if (keepRelative && plan.followers.length > 0) {
            const count = plan.followers.length;
            const confirmed = await this.confirmMove(
                `This also moves ${count === 1 ? 'an element' : `${count} elements`} positioned after the moved ${moves.length === 1 ? 'one' : 'ones'}: ${plan.followers.join(', ')}.`
            );
            if (!confirmed) {
                this.render();
                return;
            };
        };

        // The raw source columns are always "Line spec" (38-41) / "Position spec" (41-44) — i.e.
        // row/col in that fixed order — for every record type, subfile detail (SFL) records included.
        const workspaceEdit = new vscode.WorkspaceEdit();
        const uri = editor.document.uri;

        for (const edit of plan.edits) {
            if (edit.lineIndex >= editor.document.lineCount) {
                continue;
            };

            if (edit.row !== undefined) {
                const currentRowField = editor.document.lineAt(edit.lineIndex).text.substring(38, 41);
                workspaceEdit.replace(uri, new vscode.Range(edit.lineIndex, 38, edit.lineIndex, 41), formatRowField(edit.row, currentRowField));
            };
            const col = typeof edit.col === 'number' ? String(edit.col) : `+${edit.col.plus}`;
            workspaceEdit.replace(uri, new vscode.Range(edit.lineIndex, 41, edit.lineIndex, 44), col.padStart(3, ' '));
        };

        if (!(await applyWorkspaceEdit(workspaceEdit, moves.length > 1 ? 'move the elements' : 'move the element'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Applies a drag-to-resize from the preview (dragging a field's own right-edge handle): writes
     * its new length into the raw "Length" column (29-34, the same 5-character zone the tree's
     * "Edit field" command writes), leaving decimals and everything else on the line untouched.
     * Only ever triggered for a field whose displayed width already equals its raw length one-to-one
     * (see PreviewItem.isResizable) — the webview itself won't offer the handle otherwise.
     * @param lineIndex - The field's own source line
     * @param newLength - The new length to write (already clamped in the webview against the
     * field's own minimum and the record/window's own width)
     */
    private async resizeField(lineIndex: number, newLength: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || lineIndex >= editor.document.lineCount) {
            return;
        };

        const workspaceEdit = new vscode.WorkspaceEdit();
        workspaceEdit.replace(editor.document.uri, new vscode.Range(lineIndex, 29, lineIndex, 34), String(newLength).padStart(5, ' '));

        if (!(await applyWorkspaceEdit(workspaceEdit, 'resize the field'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Applies a drag-to-resize from the preview (dragging a constant's own right-edge handle): a
     * constant has no LENGTH keyword of its own — its width *is* its quoted literal's character
     * count — so "resizing" it means growing/shrinking its trailing blank padding, never its actual
     * visible text (the webview only ever offers this drag down to the constant's own trimmed
     * length — see PreviewItem.minLength). Reuses the tree's "Edit constant" rewrite logic, which
     * already handles a constant growing past the single-line threshold into multiple lines (or
     * collapsing back).
     * @param lineIndex - The constant's own source line
     * @param newLength - The new total character count to write (already clamped in the webview)
     */
    private async resizeConstant(lineIndex: number, newLength: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || lineIndex >= editor.document.lineCount) {
            return;
        };

        const constant = fieldsPerRecords.flatMap(r => r.constants).find(c => c.lineIndex === lineIndex);
        if (!constant) {
            return;
        };

        const newText = newLength >= constant.name.length
            ? constant.name + ' '.repeat(newLength - constant.name.length)
            : constant.name.slice(0, newLength);

        if (!(await updateExistingConstant(editor, { lineIndex }, newText))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Applies a drag-to-resize from the preview (dragging a constant's own LEFT-edge handle): the
     * mirror image of `resizeConstant` — grows/shrinks the constant's *leading* blank padding
     * instead of its trailing one. Unlike the right handle, this also has to move the constant's own
     * start column (position spec, source columns 41-44) by the same amount its text gains/loses at
     * the front, so its visible (non-blank) characters land on the exact same screen position as
     * before — only the box's left edge actually moves. Applied as two separate edits — the column
     * first, then `updateExistingConstant` for the text (same call `resizeConstant` makes, already
     * correctly handling the constant growing past the single-line threshold into multiple lines or
     * collapsing back) — rather than one combined atomic edit, so the (tricky, easy to get subtly
     * wrong) multi-line continuation rewrite stays fully delegated to that already-tested logic
     * instead of being duplicated here. Costs an extra undo step compared to the right handle; worth
     * it for correctness on the rarer multi-line case.
     * @param lineIndex - The constant's own source line
     * @param newLength - The new total character count to write (already clamped in the webview)
     */
    private async resizeConstantLeft(lineIndex: number, newLength: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || lineIndex >= editor.document.lineCount) {
            return;
        };

        const constant = fieldsPerRecords.flatMap(r => r.constants).find(c => c.lineIndex === lineIndex);
        if (!constant) {
            return;
        };

        const delta = newLength - constant.name.length;
        const newText = delta >= 0
            ? ' '.repeat(delta) + constant.name
            : constant.name.slice(-newLength);
        const newColumn = constant.col - delta;
        if (newColumn < 1) {
            return;
        };

        const columnEdit = new vscode.WorkspaceEdit();
        columnEdit.replace(editor.document.uri, new vscode.Range(lineIndex, 41, lineIndex, 44), String(newColumn).padStart(3, ' '));
        if (!(await applyWorkspaceEdit(columnEdit, 'resize the constant'))) {
            return;
        };

        if (!(await updateExistingConstant(editor, { lineIndex }, newText))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Places a brand-new constant at a screen position picked directly in the preview (the
     * "+ Constant" button's placement mode): converts the click back to a record-local row/col,
     * validates it's actually within the previewed record's own area, then reuses the same
     * text-prompt and insertion logic as the tree's "Add constant" command.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     */
    private async addConstantAt(screenRow: number, screenCol: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const position = this.resolveClickPosition(screenRow, screenCol, 'constant');
        if (!position) {
            return;
        };
        const { row, col } = position;

        const text = await getConstantTextFromUser("Enter constant text (without quotes)", "", col);
        if (!text) {
            return;
        };

        if (!(await insertNewConstant(editor, { text, row, column: col, recordName: this.recordName }))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Places a brand-new field at a screen position picked directly in the preview (the
     * "+ Field" button's placement mode): converts the click back to a record-local row/col,
     * validates it, then reuses the same name/usage/type prompts and insertion logic as the
     * tree's "Add field" command.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     */
    private async addFieldAt(screenRow: number, screenCol: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const position = this.resolveClickPosition(screenRow, screenCol, 'field');
        if (!position) {
            return;
        };

        await addFieldAtPosition(this.recordName, { row: position.row, column: position.col });
        this.forceReparse(editor.document);
    };

    /**
     * Converts a screen click to a record-local row/col for the currently previewed record,
     * validating it falls within the record's own area (its window's content frame, if it's a
     * window; the record's own screen size otherwise) and, for an SFL detail record, below its
     * SFLCTL header's occupied rows. Shows a warning and returns null on an invalid click.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     * @param kind - What's being placed, only used to word the warning message
     */
    private resolveClickPosition(screenRow: number, screenCol: number, kind: 'constant' | 'field'): { row: number; col: number } | null {
        const geometry = this.resolveActiveGeometry();
        if (!geometry) {
            return null;
        };
        const { size, rowOffset, colOffset, minDetailRow } = geometry;

        const row = screenRow - rowOffset;
        const col = screenCol - colOffset;

        if (row < 1 || row > size.rows || col < 1 || col > size.cols) {
            vscode.window.showWarningMessage(
                `Cannot place a ${kind} there — click inside record '${this.recordName}' (rows 1-${size.rows}, columns 1-${size.cols}).`
            );
            return null;
        };
        // minDetailRow is in absolute canvas coordinates (see resolveActiveGeometry) — compare
        // against screenRow, not the record-local row, so this agrees with the drag-clamp's own
        // frame instead of allowing a drag to sneak a row further up than a fresh placement would.
        if (minDetailRow !== null && screenRow < minDetailRow) {
            vscode.window.showWarningMessage(
                `Cannot place a ${kind} on row ${row} — it's occupied by the subfile header (rows below ${minDetailRow - rowOffset} only).`
            );
            return null;
        };

        return { row, col };
    };

    /**
     * Name of the record whose WINDOW() keyword should actually be edited for the current record:
     * itself, unless its window was inherited (WINDOW(other-record-name), or an SFL/SFLCTL pair
     * sharing one side's window) — in which case the real geometry lives on the owner record.
     */
    private resolveWindowRecordName(): string {
        return getEffectiveSize(this.recordName, this.activeDisplayFormat)?.sharedFromRecord ?? this.recordName;
    };

    /**
     * The WDWBORDER() candidates from one attribute list (a record's own, or the file's) currently
     * in effect: matching the active display format, and whose own option indicator (if any) is
     * satisfied — same gating as everywhere else conditionable in the preview.
     * @param attributes - Attribute lines to scan (a record's own, or `attributesFileLevel`)
     */
    private activeWdwBorderValues(attributes: DdsAttribute[] | undefined): string[] {
        const forFormat = filterForActiveFormat(attributes ?? [], this.activeDisplayFormat);
        return forFormat
            .filter(attr => /^WDWBORDER\(/i.test(attr.value))
            .filter(attr => this.isItemDisplayed(attr.indicators, this.indicatorsEnabled))
            .map(attr => attr.value);
    };

    /**
     * Resolves a window's border — color, display attributes (RI/HI/UL/BL), and its 8 border
     * characters — from its own WDWBORDER() keyword(s), combined with the file-level one(s) per the
     * DDS reference: a record-level value wins over a file-level one for the same parameter (see
     * `combineWdwBorderLevel` for same-level combining). Falls back to DDS's own defaults (blue, no
     * display attributes, "." for the top/corners and ":" for the sides) when nothing is coded.
     * @param recordName - Name of the window/pull-down record (its own, or the one it shares a window with)
     */
    private resolveWindowBorder(recordName: string): WindowBorder {
        const record = fieldsPerRecords.find(r => r.record === recordName);
        const recordLevel = combineWdwBorderLevel(this.activeWdwBorderValues(record?.attributes));
        const fileLevel = combineWdwBorderLevel(this.activeWdwBorderValues(attributesFileLevel));

        const color = recordLevel.color ?? fileLevel.color ?? DEFAULT_WDWBORDER_COLOR;
        const dspatr = recordLevel.dspatr ?? fileLevel.dspatr ?? [];
        const chars = recordLevel.chars ?? fileLevel.chars ?? DEFAULT_WDWBORDER_CHARS;
        const ddsColorMap = getDdsColorMap();

        return {
            color: ddsColorMap[color] ?? ddsColorMap[DEFAULT_WDWBORDER_COLOR],
            reverseImage: dspatr.includes('RI'),
            highIntensity: dspatr.includes('HI'),
            underline: dspatr.includes('UL'),
            blink: dspatr.includes('BL'),
            chars
        };
    };

    /**
     * Applies a resize (from dragging the window's corner handle), keeping its screen position unchanged.
     * @param newRows - New window height
     * @param newCols - New window width
     */
    private async resizeWindow(newRows: number, newCols: number): Promise<void> {
        const windowRecordName = this.resolveWindowRecordName();
        const windowInfo = findWindowAttribute(windowRecordName, this.activeDisplayFormat);
        if (!windowInfo) {
            return;
        };

        await this.rewriteWindowKeyword(windowRecordName, { numRows: newRows, numCols: newCols });
    };

    /**
     * Applies a move (from dragging the window's frame), keeping its size unchanged.
     * @param newRow - New window screen row
     * @param newCol - New window screen column
     */
    private async moveWindowPosition(newRow: number, newCol: number): Promise<void> {
        const windowRecordName = this.resolveWindowRecordName();
        const windowInfo = findWindowAttribute(windowRecordName, this.activeDisplayFormat);
        if (!windowInfo) {
            return;
        };

        if (!(await this.confirmFixingWindowPosition(windowRecordName, windowInfo))) {
            return;
        };
        await this.rewriteWindowKeyword(windowRecordName, { start: { row: newRow, col: newCol } });
        await this.offerDeletingWindowPositionFields(windowRecordName, windowInfo);
    };

    /**
     * After a window placed by P fields (WINDOW(&LIN &POS ...)) got a fixed position: offers to
     * delete those fields, which it no longer uses.
     */
    private async offerDeletingWindowPositionFields(windowRecordName: string, previous: WindowDefinition): Promise<void> {
        const { row, col } = windowPositionFieldNames(previous);
        const names = [row, col].filter((name): name is string => !!name);
        const { editor } = checkForEditorAndDocument();
        if (names.length === 0 || !editor) {
            return;
        };
        const deleted = await deleteUnusedWindowPositionFields(editor, windowRecordName, names);
        if (deleted && deleted.length > 0) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Moving or aligning a window placed at run time (WINDOW(*DFT ...), or P fields) gives it a
     * fixed line and position, so it asks first. A fixed window needs no asking.
     * @returns True to go ahead; when not, the preview is redrawn to put the window back
     */
    private async confirmFixingWindowPosition(windowRecordName: string, windowInfo: WindowDefinition): Promise<boolean> {
        const placement = describeRuntimeWindowPlacement(windowInfo);
        if (!placement) {
            return true;
        };
        const choice = await vscode.window.showWarningMessage(
            `${windowRecordName} is a window placed at run time, ${placement}. Moving it gives it a fixed position.`,
            { modal: true },
            'Give it a fixed position'
        );
        if (choice) {
            return true;
        };
        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
        return false;
    };

    /**
     * Opens the same "Change Window Title" prompt used from the tree's context menu, triggered by
     * clicking the title directly on the preview. Edits the window-owner record when the title
     * belongs to a shared window (WINDOW(other-record-name), or an inherited SFL/SFLCTL pair).
     */
    private async editWindowTitle(): Promise<void> {
        await editWindowTitleForRecord(this.resolveWindowRecordName(), this.activeDisplayFormat);

        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Shows the window's action menu, opened from the "⋮" button drawn in the frame's corner:
     * "Change Title...", "Align..." (every alignment; centering horizontally also has its own
     * one-click icon next to the menu button) and "Change Position..." (the tree's Change Window
     * Position: fixed, relative to the cursor, or in P fields).
     */
    private async showWindowMenu(): Promise<void> {
        const options: (vscode.QuickPickItem & { action: string })[] = [
            { label: '$(edit) Change Title...', action: 'editTitle' },
            { label: '$(arrow-both) Align...', action: 'align' },
            { label: '$(move) Change Position...', action: 'position' }
        ];

        const selection = await vscode.window.showQuickPick(options, {
            title: `Window '${this.recordName}' — Actions`,
            placeHolder: 'Select an action',
            ignoreFocusOut: true
        });
        if (!selection) {
            return;
        };

        if (selection.action === 'editTitle') {
            await this.editWindowTitle();
        } else if (selection.action === 'align') {
            await this.showWindowAlignMenu();
        } else if (selection.action === 'position') {
            await changeWindowPositionForRecord(this.resolveWindowRecordName());
            const { editor } = checkForEditorAndDocument();
            if (editor) {
                this.forceReparse(editor.document);
            };
        };
    };

    /**
     * The window menu's "Align...": asks for the axis first, then where on it — marking the
     * alignment the window already has, if any, as "current".
     */
    private async showWindowAlignMenu(): Promise<void> {
        const axisChoice = await vscode.window.showQuickPick([
            { label: '$(arrow-both) Horizontally', axis: 'horizontal' as const },
            { label: '$(arrow-swap) Vertically', axis: 'vertical' as const }
        ], {
            title: `Window '${this.recordName}' — Align`,
            placeHolder: 'Select how to align the window',
            ignoreFocusOut: true
        });
        if (!axisChoice) {
            return;
        };

        const currentAlignments = this.resolveCurrentWindowAlignments();
        const icons: Record<string, string> = { left: '$(arrow-left)', right: '$(arrow-right)', top: '$(arrow-up)', bottom: '$(arrow-down)' };
        const options = WINDOW_ALIGNMENTS
            .filter(target => target.axis === axisChoice.axis)
            .map(target => ({
                label: `${icons[target.alignment] ?? (target.axis === 'horizontal' ? '$(arrow-both)' : '$(arrow-swap)')} ${target.alignment[0].toUpperCase()}${target.alignment.slice(1)}`,
                description: currentAlignments.some(a => a.axis === target.axis && a.alignment === target.alignment) ? 'current' : undefined,
                target
            }));

        const choice = await vscode.window.showQuickPick(options, {
            title: `Window '${this.recordName}' — Align ${axisChoice.axis === 'horizontal' ? 'Horizontally' : 'Vertically'}`,
            placeHolder: 'Select where to align the window',
            ignoreFocusOut: true
        });
        if (choice) {
            await this.alignWindow(choice.target);
        };
    };

    /**
     * Where the window's border corner would go for each of the six alignments (see
     * `computeWindowAlignedPosition`), on the screen size of the display format being previewed.
     * Undefined when the record being previewed isn't a window.
     */
    private resolveWindowAlignmentTargets(): { windowRecordName: string; windowInfo: NonNullable<ReturnType<typeof findWindowAttribute>>; targets: Array<{ target: WindowAlignment; row: number; col: number }> } | undefined {
        const windowRecordName = this.resolveWindowRecordName();
        const windowInfo = findWindowAttribute(windowRecordName, this.activeDisplayFormat);
        if (!windowInfo) {
            return undefined;
        };

        const screen = this.activeDisplayFormat
            ? (getSizeForFormat(this.activeDisplayFormat) ?? getDefaultSize())
            : getDefaultSize();
        const frame = {
            rows: windowInfo.numRows + WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM,
            cols: windowInfo.numCols + WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT
        };
        const current = { row: windowInfo.startRow, col: windowInfo.startCol };

        return {
            windowRecordName,
            windowInfo,
            targets: WINDOW_ALIGNMENTS.map(target => ({ target, ...computeWindowAlignedPosition(screen, frame, current, target) }))
        };
    };

    /**
     * The alignments the window already has: those whose target is exactly where it is now
     * (several on the same axis when the window is as wide/tall as the screen). Drives the
     * "current" mark in the Align menu.
     */
    private resolveCurrentWindowAlignments(): WindowAlignment[] {
        const resolved = this.resolveWindowAlignmentTargets();
        if (!resolved) {
            return [];
        };
        return resolved.targets
            .filter(t => t.row === resolved.windowInfo.startRow && t.col === resolved.windowInfo.startCol)
            .map(t => t.target);
    };

    /**
     * Aligns the window on the screen along one axis — left/center/right or top/center/bottom —
     * keeping its size and its position on the other axis (see `computeWindowAlignedPosition`).
     * Triggered from the window menu's "Align...", or from the frame's one-click "center
     * horizontally" icon.
     * @param target - Which axis to align on, and where
     */
    private async alignWindow(target: WindowAlignment): Promise<void> {
        const resolved = this.resolveWindowAlignmentTargets();
        if (!resolved) {
            return;
        };
        const { windowRecordName, windowInfo, targets } = resolved;
        const position = targets.find(t => t.target.axis === target.axis && t.target.alignment === target.alignment);
        if (!position || (position.row === windowInfo.startRow && position.col === windowInfo.startCol)) {
            return;
        };

        if (!(await this.confirmFixingWindowPosition(windowRecordName, windowInfo))) {
            return;
        };
        await this.rewriteWindowKeyword(windowRecordName, { start: { row: position.row, col: position.col } });
        await this.offerDeletingWindowPositionFields(windowRecordName, windowInfo);
    };

    /**
     * Centers the selected field/constant horizontally, triggered from the preview's "Selection
     * actions" bar (shown in the toolbar strip once something is selected — see the webview's
     * `updateSelectionBar`). Runs the tree's own "Center" command (dspf-edit.center) against the
     * matching tree node, so the exact same logic/validation is used regardless of which UI
     * triggered it.
     * @param lineIndex - Zero-based source line index of the selected field/constant
     */
    private async centerElement(lineIndex: number): Promise<void> {
        const node = await this.treeProvider?.findFieldOrConstantNode(lineIndex);
        if (!node) {
            return;
        };
        await vscode.commands.executeCommand('dspf-edit.center', node, this.activeDisplayFormat);

        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Shows a compact actions menu for the selected field(s)/constant(s) (the "⋮ Actions" button in
     * the "Selection actions" bar), offering the same color/attribute/delete commands as the tree's
     * context menu — kept short on purpose so the preview doesn't grow a second full context menu;
     * anything not offered here is still reachable from the tree. With a single element selected,
     * this runs the exact same per-element commands the tree uses (full indicator prompting,
     * existing-value replace/remove, per-element delete confirmation). With more than one selected,
     * it instead applies the same color/attribute/delete to all of them at once — no indicator
     * prompting there, since indicators aren't a value that makes sense shared across a group of
     * differently-conditioned elements (see `addColorToMultipleElements`/`addAttributeToMultipleElements`/`removeElements`).
     * Copy is offered only for a single selection: it doesn't apply/insert anything itself, it
     * arms `pendingCopySource` and puts the webview into its click-to-place mode (see
     * `copyElementAt`) — the same "click a spot in the preview" gesture the "+ Field"/"+ Constant"
     * buttons already use, just for a copy of an existing element instead of a brand-new one.
     * Edit Field (fields)/Edit Text (constants), Indicators, and the field-only Validity Checks/
     * Editing Keywords/Error Messages are also single-selection only — like Copy, they just
     * delegate straight to the tree's own `dspf-edit.edit-field`/`dspf-edit.edit-constant`/
     * `dspf-edit.add-indicators`/`dspf-edit.add-validity-check`/`dspf-edit.add-editing-keywords`/
     * `dspf-edit.add-error-message` commands (same prompt/validation/confirmation as right-clicking
     * the element in the tree), and indicators specifically aren't a value that makes sense shared
     * across a group of differently-conditioned elements (same reason the multi-element branch
     * below has no indicator prompting either).
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private async showElementMenu(lineIndices: number[]): Promise<void> {
        const nodes = await this.resolveElementNodes(lineIndices);
        if (nodes.length === 0) {
            return;
        };
        const isMulti = nodes.length > 1;

        const options: (vscode.QuickPickItem & { command: string })[] = [
            { label: '$(paintcan) Add Color...', command: 'add-color' },
            { label: '$(symbol-color) Add Attribute...', command: 'add-attribute' }
        ];
        if (!isMulti) {
            const kind = nodes[0].ddsElement.kind;
            if (kind === 'field') {
                const isSelectionField = (nodes[0].ddsElement.attributes ?? []).some((attr: { value: string }) => /^(SNGCHCFLD|MLTCHCFLD)\b/i.test(attr.value));
                if (isSelectionField) {
                    options.push({ label: '$(list-selection) Choices...', command: 'selection-field-choices' });
                };
                options.push(
                    { label: '$(check) Validity Checks...', command: 'add-validity-check' },
                    { label: '$(keyboard) Keying Options...', command: 'keying-options' },
                    { label: '$(list-flat) Split Into Lines...', command: 'split-field-lines' },
                    { label: '$(symbol-numeric) Editing Keywords...', command: 'add-editing-keywords' },
                    { label: '$(warning) Error Messages...', command: 'add-error-message' }
                );
            };
            const editOption = kind === 'field'
                ? { label: '$(edit) Edit Field...', command: 'edit-field' }
                : { label: '$(edit) Edit Text...', command: 'edit-constant' };
            options.push(editOption);
            // A menu has no program to set indicators, so SDA offers none on a menu image
            if (!this.isMenu()) {
                options.push({ label: '$(symbol-boolean) Indicators...', command: 'add-indicators' });
            };
            options.push(
                { label: '$(copy) Copy...', command: 'copy' },
                { label: '$(wand) Copy Format...', command: 'copy-format' }
            );
        } else {
            options.push({ label: '$(arrow-both) Align...', command: 'align' });
        };
        const copiedFormat = getCopiedFormat();
        if (copiedFormat) {
            options.push({ label: `$(wand) Paste Format of ${copiedFormat.sourceName}`, command: 'paste-format' });
        };
        options.push({ label: '$(trash) Delete...', command: 'delete' });

        const singleElementName = (nodes[0].ddsElement as { name: string }).name;
        const selection = await vscode.window.showQuickPick(options, {
            title: isMulti ? `${nodes.length} elements — Actions` : `${singleElementName} — Actions`,
            placeHolder: 'Select an action',
            ignoreFocusOut: true
        });
        if (!selection) {
            return;
        };

        // The menu stays open while switching to another source
        if (!this.isForCurrentDocument()) {
            return;
        };

        if (selection.command === 'copy') {
            this.pendingCopySource = nodes[0];
            this.panel.webview.postMessage({ type: 'startCopyPlacement', kind: nodes[0].ddsElement.kind });
            return;
        };

        if (selection.command === 'copy-format') {
            await copyFormat(nodes[0].ddsElement);
            return;
        };

        if (selection.command === 'paste-format') {
            await this.pasteFormatOn(nodes.map(n => n.ddsElement.lineIndex));
            return;
        };

        if (selection.command === 'align') {
            const alignmentOptions: (vscode.QuickPickItem & { alignment: HorizontalAlignment })[] = [
                { label: '$(arrow-left) Left', alignment: 'left' },
                { label: '$(arrow-both) Center', alignment: 'center' },
                { label: '$(arrow-right) Right', alignment: 'right' }
            ];
            const alignmentChoice = await vscode.window.showQuickPick(alignmentOptions, {
                title: `${nodes.length} elements — Align`,
                placeHolder: 'Select how to align them',
                ignoreFocusOut: true
            });
            if (alignmentChoice) {
                await this.alignElements(nodes.map(n => n.ddsElement.lineIndex), alignmentChoice.alignment);
            };
            return;
        };

        const { editor } = checkForEditorAndDocument();

        if (!isMulti) {
            if (selection.command === 'delete') {
                await vscode.commands.executeCommand('dspf-edit.remove-element', nodes[0]);
            } else {
                await vscode.commands.executeCommand(`dspf-edit.${selection.command}`, nodes[0]);
            };
        } else if (editor) {
            if (selection.command === 'add-color') {
                await addColorToMultipleElements(editor, nodes);
            } else if (selection.command === 'add-attribute') {
                await addAttributeToMultipleElements(editor, nodes);
            } else {
                await removeElements(editor, nodes);
            };
        };

        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Aligns the selected fields/constants horizontally (the "⋮ Actions" menu's Align..., offered
     * for a multi-selection only, then Left/Center/Right), within the span they already cover between them —
     * see `computeAlignedColumns`. Only columns change; every element keeps its own row. Works from
     * the positions and widths last shown in the preview (`lastItems`), so the result lines up
     * exactly as it looks there, and writes them back through `moveElements`, the same path (and
     * single undo step) as dragging the group.
     * Refused, with a message, when two of the elements share a row (aligning them would put one
     * on top of the other), or, for center/right, when one is a referenced field whose real width
     * isn't known yet (it's shown as a 1-character marker, so lining up its end would be a guess).
     * @param lineIndices - Zero-based source line indices of the fields/constants to align
     * @param alignment - Which edge (or the middle) to line them up on
     */
    private async alignElements(lineIndices: number[], alignment: HorizontalAlignment): Promise<void> {
        // A CNTFLD-wrapped field (or a selection field with its choices) is drawn as several items
        // sharing one source line; its position is that of its first (topmost, then leftmost) one.
        const anchors = new Map<number, PreviewItem>();
        for (const item of this.lastItems) {
            if (!item.isInteractive || !lineIndices.includes(item.lineIndex)) {
                continue;
            };
            const existing = anchors.get(item.lineIndex);
            if (!existing || item.row < existing.row || (item.row === existing.row && item.col < existing.col)) {
                anchors.set(item.lineIndex, item);
            };
        };
        const elements = [...anchors.values()];
        if (elements.length < 2) {
            return;
        };

        const rows = new Set(elements.map(e => e.row));
        if (rows.size < elements.length) {
            vscode.window.showWarningMessage('Cannot align the elements: some of them are on the same row, and aligning them would put one on top of the other.');
            return;
        };

        if (alignment !== 'left' && elements.some(e => e.isReferenced)) {
            vscode.window.showWarningMessage(`Cannot align the elements to the ${alignment}: the real length of a referenced field is not known yet. Resolve the referenced fields first, or align them to the left.`);
            return;
        };

        const newCols = computeAlignedColumns(
            elements.map(e => ({ col: e.col, width: Math.max(e.length, e.text.length, 1) })),
            alignment
        );
        const moves = elements
            .map((e, i) => ({ lineIndex: e.lineIndex, newRow: e.row, newCol: newCols[i], rowOffset: e.rowOffset, colOffset: e.colOffset }))
            .filter((move, i) => move.newCol !== elements[i].col);
        if (moves.length === 0) {
            return;
        };

        await this.moveElements(moves);
    };

    /**
     * Resolves the preview's selected canvas line indices back to their tree nodes, keeping only
     * fields/constants (the only kinds selectable in the preview). Shared by `showElementMenu` and
     * `deleteSelection` so both agree on exactly what a selection resolves to.
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private async resolveElementNodes(lineIndices: number[]): Promise<DdsNode[]> {
        const resolved = await Promise.all(lineIndices.map(li => this.treeProvider?.findFieldOrConstantNode(li)));
        return resolved.filter((n): n is DdsNode =>
            !!n && (n.ddsElement.kind === 'field' || n.ddsElement.kind === 'constant'));
    };

    /**
     * Deletes the currently selected fields/constants directly — the preview's Delete/Backspace
     * keyboard shortcut. Reuses the exact same delete path as "Actions... > Delete" in
     * `showElementMenu` (dspf-edit.remove-element for a single element, removeElements for more than
     * one), so the same confirmation dialog is shown before anything is actually removed.
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private async deleteSelection(lineIndices: number[]): Promise<void> {
        const nodes = await this.resolveElementNodes(lineIndices);
        if (nodes.length === 0) {
            return;
        };

        const { editor } = checkForEditorAndDocument();

        if (nodes.length === 1) {
            await vscode.commands.executeCommand('dspf-edit.remove-element', nodes[0]);
        } else if (editor) {
            await removeElements(editor, nodes);
        };

        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Pastes the format copied with "Copy Format..." onto the selected fields/constants — the
     * Actions menu's "Paste Format".
     * @param lineIndices - Zero-based source line indices of the fields/constants
     */
    private async pasteFormatOn(lineIndices: number[]): Promise<void> {
        const nodes = await this.resolveElementNodes(lineIndices);
        const { editor } = checkForEditorAndDocument();
        if (nodes.length === 0 || !editor) {
            return;
        };

        await pasteFormat(editor, nodes.map(n => n.ddsElement));
        this.forceReparse(editor.document);
    };

    /**
     * Places a copy of the field/constant armed by the Actions menu's "Copy..." (`pendingCopySource`)
     * at a screen position picked directly in the preview — the counterpart to `addConstantAt`/
     * `addFieldAt`, but copying an existing element (with all its attributes/colors/indicators)
     * instead of creating a blank one. Always copies within the record currently being previewed,
     * per `resolveClickPosition`'s own validation.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     */
    private async copyElementAt(screenRow: number, screenCol: number): Promise<void> {
        const sourceNode = this.pendingCopySource;
        this.pendingCopySource = undefined;
        if (!sourceNode) {
            return;
        };

        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const kind = sourceNode.ddsElement.kind === 'field' ? 'field' : 'constant';
        const position = this.resolveClickPosition(screenRow, screenCol, kind);
        if (!position) {
            return;
        };

        if (kind === 'field') {
            await copyFieldToPosition(editor, sourceNode, this.recordName, position.row, position.col);
        } else {
            await copyConstantToPosition(editor, sourceNode, this.recordName, position.row, position.col);
        };

        this.forceReparse(editor.document);
    };

    /**
     * Rewrites the record's WINDOW(startRow startCol numRows numCols) keyword with the given values,
     * keeping what isn't given as coded (a *DFT or P-field start, when only resizing).
     * When the file declares more than one display format and the currently-effective WINDOW() line
     * is the shared unconditioned one, this splits it first (see `applyDisplayFormatSplitEdit`) so
     * the edit only affects the format currently being previewed, instead of silently changing every
     * format's window at once.
     * @param recordName - Name of the record whose WINDOW() line(s) to rewrite
     */
    private async rewriteWindowKeyword(recordName: string, change: Parameters<typeof rewriteWindowDefinition>[1]): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const record = fieldsPerRecords.find(r => r.record === recordName);
        const candidates = record?.attributes?.filter(a => a.value.toUpperCase().startsWith('WINDOW(')) ?? [];
        if (candidates.length === 0) {
            return;
        };

        const declaredFormats = getAvailableDisplayFormats().map(f => f.name);
        const workspaceEdit = new vscode.WorkspaceEdit();

        applyDisplayFormatSplitEdit(
            workspaceEdit,
            editor.document,
            candidates,
            this.activeDisplayFormat,
            declaredFormats,
            (existingLineText) => rewriteWindowDefinition(existingLineText, change)
        );

        if (!(await applyWorkspaceEdit(workspaceEdit, 'resize/move the window'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Increments or decrements an SFLCTL record's SFLPAG() (number of subfile rows shown at once),
     * always keeping SFLSIZ() one more than SFLPAG — the common convention that gives the subfile
     * one row of headroom past what's visible. Both are 4-digit zero-padded numeric literals. When
     * the file declares more than one display format and either keyword's currently-effective line
     * is still the shared unconditioned one, splits it first (see `applyDisplayFormatSplitEdit`) so
     * the change only affects the format currently being previewed.
     */
    private async adjustSubfilePageSize(delta: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const recordInfo = fieldsPerRecords.find(r => r.record === this.recordName);
        if (!recordInfo || !isSflCtlRecordInfo(recordInfo)) {
            return;
        };

        const pagCandidates = recordInfo.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLPAG(')) ?? [];
        const pagAttr = pickForActiveFormat(pagCandidates, this.activeDisplayFormat);
        const pagMatch = pagAttr?.value.match(/SFLPAG\(\s*(\d+)\s*\)/i);
        if (!pagAttr || !pagMatch) {
            return;
        };

        const currentPag = parseInt(pagMatch[1], 10);
        const newPag = Math.min(Math.max(currentPag + delta, 1), 9998);
        if (newPag === currentPag) {
            return;
        };
        const newSiz = newPag + 1;

        const declaredFormats = getAvailableDisplayFormats().map(f => f.name);
        const workspaceEdit = new vscode.WorkspaceEdit();

        applyDisplayFormatSplitEdit(
            workspaceEdit,
            editor.document,
            pagCandidates,
            this.activeDisplayFormat,
            declaredFormats,
            (existingLineText) => existingLineText.replace(/SFLPAG\(\s*\d+\s*\)/i, `SFLPAG(${String(newPag).padStart(4, '0')})`)
        );

        const sizCandidates = recordInfo.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLSIZ(')) ?? [];
        applyDisplayFormatSplitEdit(
            workspaceEdit,
            editor.document,
            sizCandidates,
            this.activeDisplayFormat,
            declaredFormats,
            (existingLineText) => existingLineText.replace(/SFLSIZ\(\s*\d+\s*\)/i, `SFLSIZ(${String(newSiz).padStart(4, '0')})`)
        );

        if (!(await applyWorkspaceEdit(workspaceEdit, 'change the subfile page size'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * The webview holds focus during drag/resize, so the normal onDidChangeTextDocument listener
     * (which only reacts when the edited document is the active text editor) won't fire.
     * Force the re-parse immediately instead of waiting for the user to click back into the source.
     */
    private forceReparse(document: vscode.TextDocument): void {
        if (this.treeProvider) {
            updateTreeProvider(this.treeProvider, document);
        };
    };

    /**
     * Builds the webview HTML: a canvas that draws the field/constant grid and reports clicks,
     * drags, resizes and overlay selection back.
     */
    private getHtml(): string {
        const bg = getBackgroundColor();
        const fg = getDdsColorMap().GRN;
        const sflToggleColor = getDdsColorMap().BLU;
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
    body {
        margin: 0;
        padding: 8px;
        background: ${bg};
        color: ${fg};
        font-family: var(--vscode-editor-font-family, monospace);
    }
    .toolbar-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: 16px;
        row-gap: 4px;
        margin-bottom: 6px;
        font-size: 12px;
    }
    /* The Indicators checkbox and the selection label share this row, and it always keeps the
       height of one line, even when neither is showing: selecting or deselecting something must
       never push the preview below it up or down. A long label is cut short with an ellipsis
       (the full text is in its tooltip) instead of wrapping onto a second line. */
    #toolbarRow4 {
        flex-wrap: nowrap;
        min-height: 18px;
    }
    #info {
        opacity: 0.7;
    }
    #pendingRefsIcon {
        display: none;
        color: ${getReferencedFieldColor()};
        cursor: default;
        margin-right: -10px;
    }
    #formatBar, #toolbar {
        display: none;
        align-items: center;
        gap: 4px;
    }
    #toolbar {
        position: relative;
    }
    #overlayBtn {
        background: ${bg};
        color: ${fg};
        border: 1px solid #333333;
        font-family: inherit;
        font-size: inherit;
        max-width: 320px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        cursor: pointer;
    }
    #overlayPopup {
        display: none;
        position: absolute;
        top: 100%;
        left: 0;
        z-index: 10;
        margin-top: 2px;
        padding: 4px;
        min-width: 180px;
        background: ${bg};
        color: ${fg};
        border: 1px solid #333333;
    }
    #overlayPopup.open {
        display: block;
    }
    #overlaySearch {
        display: none;
        width: 100%;
        box-sizing: border-box;
        margin-bottom: 4px;
        background: ${bg};
        color: ${fg};
        border: 1px solid #333333;
        font-family: inherit;
    }
    #overlayList {
        max-height: 260px;
        overflow-y: auto;
    }
    #overlayList label {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 1px 2px;
        white-space: nowrap;
        cursor: pointer;
    }
    #overlayList label:has(input:disabled) {
        cursor: default;
        opacity: 0.7;
    }
    #overlayList .empty {
        opacity: 0.6;
        padding: 1px 2px;
    }
    #menuBar {
        display: none;
        align-items: center;
        gap: 4px;
    }
    #menuBar label {
        display: inline-flex;
        align-items: center;
    }
    #formatBar select, #menuBar select {
        background: ${bg};
        color: ${fg};
        border: 1px solid #333333;
        font-family: inherit;
    }
    #formatBar select:disabled {
        color: #666666;
        border-color: #222222;
        cursor: default;
    }
    #actionBar {
        display: flex;
        align-items: center;
        gap: 6px;
    }
    #actionBar button, #sflpagBar button, #focusModeBtn, #configBtn, #manualBtn {
        background: ${bg};
        color: ${fg};
        border: 1px solid #333333;
        font-family: inherit;
        font-size: 12px;
        padding: 2px 6px;
        cursor: pointer;
    }
    #actionBar button.active, #focusModeBtn.active {
        background: ${fg};
        color: ${bg};
        border-color: ${fg};
    }
    #actionBar button:disabled, #sflpagBar button:disabled, #configBtn:disabled {
        color: #666666;
        border-color: #222222;
        cursor: default;
    }
    #selectionLabel {
        opacity: 0.7;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    /* Empty (no selection) — hide it entirely rather than leaving a zero-width flex item. */
    #selectionLabel:empty {
        display: none;
    }
    #indicatorBar {
        display: none;
        align-items: center;
        gap: 4px;
        cursor: pointer;
    }
    #sflpagBar {
        display: none;
        align-items: center;
        gap: 4px;
    }
    #sflpagValue {
        min-width: 2ch;
        text-align: center;
    }
    #indicatorList {
        display: none;
        margin-bottom: 6px;
    }
    .indicator-btn {
        display: inline-block;
        min-width: 20px;
        margin: 2px;
        padding: 1px 4px;
        text-align: center;
        border: 1px solid #555555;
        color: #888888;
        background: ${bg};
        cursor: pointer;
        font-family: inherit;
        font-size: 11px;
    }
    .indicator-btn.on {
        color: ${bg};
        background: ${fg};
        border-color: ${fg};
    }
    /* The indicators' menu (saved sets, all on/off...), next to the Indicators toggle: as small as the indicator buttons, in the preview's colors */
    #indicatorMenuBtn {
        display: none;
        background: ${bg};
        color: ${fg};
        border: 1px solid #555555;
        font-family: inherit;
        font-size: 11px;
        padding: 0 2px;
        min-width: 18px;
        height: 18px;
        cursor: pointer;
    }
    canvas {
        background: ${bg};
        border: 1px solid #333333;
        cursor: default;
    }
    /* Nothing to show (see 'notFound'): only the reason why, above the buttons that don't need a record */
    #notice {
        display: none;
        margin-bottom: 8px;
    }
    body.unavailable #notice {
        display: block;
    }
    body.unavailable :is(#pendingRefsIcon, #info, #toolbarRow2, #toolbarRow3, #toolbarRow4, #indicatorList, #functionKeyList, #screen) {
        display: none !important;
    }
    #functionKeyList {
        display: none;
        margin-bottom: 6px;
    }
    .function-key-badge {
        display: inline-block;
        margin: 2px;
        padding: 1px 6px;
        border: 1px solid ${fg};
        color: ${fg};
        background: ${bg};
        font-family: inherit;
        font-size: 11px;
    }
    .function-key-badge.active {
        color: ${bg};
        background: ${fg};
    }
    .function-key-separator {
        display: inline-block;
        margin: 0 4px;
        color: ${fg};
        opacity: 0.5;
        font-size: 11px;
    }
    .function-key-badge.sfl-toggle {
        border-color: ${sflToggleColor};
        color: ${sflToggleColor};
    }
    .function-key-badge.sfl-toggle.active {
        color: ${bg};
        background: ${sflToggleColor};
    }
    .function-key-badge.sfl-toggle.disabled {
        border-color: #666666;
        color: #666666;
        cursor: default;
    }
</style>
</head>
<body>
<div id="notice"></div>
<div id="toolbarRow1" class="toolbar-row">
    <span id="pendingRefsIcon">⚠</span>
    <span id="info">Loading...</span>
    <button id="focusModeBtn" title="Hide the source code editor to focus on the preview (tree view stays visible)">🗖 Focus</button>
    <button id="configBtn" title="Configure the preview (colors)">⚙ Configuration</button>
    <button id="manualBtn" title="Open the DSPF-edit manual">? Manual</button>
</div>
<div id="toolbarRow2" class="toolbar-row">
    <span id="formatBar">
        <label for="formatSelect">Format: </label>
        <select id="formatSelect"></select>
    </span>
    <span id="toolbar">
        <label for="overlayBtn">Overlay: </label>
        <button id="overlayBtn" title="Choose records to show dimmed behind this one">(none) ▾</button>
        <div id="overlayPopup">
            <input id="overlaySearch" type="text" placeholder="Filter records..." spellcheck="false">
            <div id="overlayList"></div>
        </div>
    </span>
    <span id="menuBar" title="Command line of the Create Menu (CRTMNU) command: it isn't in the source, so choose the one the menu is created with">
        <label for="menuCmdLinSelect">Command line: </label>
        <select id="menuCmdLinSelect">
            <option value="*LONG">Long</option>
            <option value="*SHORT">Short</option>
            <option value="*NONE">None</option>
        </select>
        <label title="Display function keys (DSPKEY): the legend at the bottom, with the command line above it"><input type="checkbox" id="menuKeysToggle"> Function keys</label>
    </span>
    <span id="sflpagBar">
        <label>Page rows: </label>
        <button id="sflpagMinusBtn" title="Decrease SFLPAG (SFLSIZ stays SFLPAG + 1)">-</button>
        <span id="sflpagValue"></span>
        <button id="sflpagPlusBtn" title="Increase SFLPAG (SFLSIZ stays SFLPAG + 1)">+</button>
    </span>
</div>
<div id="toolbarRow3" class="toolbar-row">
    <span id="actionBar">
        <button id="addFieldBtn" title="Click, then click a point in the screen to place a new field there">+ Field</button>
        <button id="addConstantBtn" title="Click, then click a point in the screen to place a new constant there">+ Constant</button>
        <button id="menuCommandsBtn" title="The command each option of the menu runs (its MENUQQ member)">☰ Commands</button>
        <button id="compileMenuBtn" title="Create the menu on the IBM i: its display file, message file and menu object">▶ Compile</button>
        <button id="gridDotsBtn" title="Show a dot in every empty character cell, to see spacing between fields/constants">⋅ Grid</button>
        <button id="hiddenBtn" title="Show the elements that aren't visible right now (conditioned on indicators that are off, or DSPATR(ND)) as dotted outlines. They can't be selected">◌ Hidden</button>
        <button id="areaSelectBtn" title="Drag a rectangle to select every field/constant it touches (Ctrl/Cmd adds to the current selection). While on, clicking an element doesn't select or move it, and a window is moved by dragging its border">⬚ Area</button>
        <button id="selectionCenterBtn" title="Center horizontally" disabled>↔ Center</button>
        <button id="selectionMenuBtn" title="More actions (color, attributes, copy, delete...)" disabled>⋮ Actions</button>
    </span>
</div>
<div id="toolbarRow4" class="toolbar-row">
    <label id="indicatorBar"><input type="checkbox" id="indicatorsToggle"> Indicators</label>
    <button id="indicatorMenuBtn" title="Saved indicator sets, and turning every indicator on or off">⋮</button>
    <span id="selectionLabel"></span>
</div>
<div id="indicatorList"></div>
<div id="functionKeyList"></div>
<canvas id="screen"></canvas>
<script>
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
    // part of currentItems, so nothing can click/select/drag them; only drawn as ghosts.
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
    let blinkOn = true;
    let dragState = null;
    let resizeState = null;
    let moveWindowState = null;
    let elementResizeState = null;
    let currentElementHandleRect = null;
    let currentElementHandleRectLeft = null;
    let selectedLineIndices = new Set();
    // Set by a Ctrl+click toggle (see the canvas 'mousedown' handler), cleared by the next mousedown.
    let suppressNextContextMenu = false;
    let currentRecordName = null;
    let placingKind = null; // null | 'constant' | 'field'
    let showGridDots = false;
    let areaSelectMode = false;
    let showHidden = false;
    // Rectangle ("marquee") selection in progress: the anchor cell, the cell under the cursor, and
    // the selection it started from — kept so a Ctrl/Cmd marquee adds to it, and Escape restores it.
    let marqueeState = null;

    function clamp(value, min, max) {
        return Math.min(Math.max(value, min), max);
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

        // A DSPATR(ND) element can still be clicked (see findItemAt), so it keeps its selection box.
        if (selectedLineIndices.has(item.lineIndex) && !item.hiddenReason) {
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
            ctx.fillStyle = '${bg}';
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
            ctx.strokeStyle = item.reverseImage ? '${bg}' : item.color;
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
    function drawMenuReservedArea(size) {
        if (typeof menuTextLastRow !== 'number') {
            return;
        }
        const hatch = (x, y, w, h) => {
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
        };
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

        ctx.fillStyle = '${bg}';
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

            ctx.fillStyle = '${bg}';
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
                const fg = border.reverseImage ? '${bg}' : border.color;
                const bg = border.reverseImage ? border.color : '${bg}';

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
                    ghostText = newLength >= item.name.length
                        ? ' '.repeat(newLength - item.name.length) + item.name
                        : item.name.slice(item.name.length - newLength);
                    ghostCol = item.col + item.length - newLength;
                } else {
                    ghostText = item.kind === 'constant'
                        ? (newLength >= item.name.length ? item.name + ' '.repeat(newLength - item.name.length) : item.name.slice(0, newLength))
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

            const handleItem = items.find(i => i.lineIndex === selectedLineIndex && (i.kind === 'field' || i.kind === 'constant') && i.isResizable);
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

            const handleItemLeft = items.find(i => i.lineIndex === selectedLineIndex && i.kind === 'constant' && i.isResizableLeft);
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

            ctx.fillStyle = '${bg}';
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
                    ctx.fillStyle = '${bg}';
                    ctx.fillRect(boxX, titleY, boxWidth, CHAR_H);
                }
                ctx.save();
                ctx.strokeStyle = currentWindowTitle.reverseImage ? '${bg}' : currentWindowTitle.hexColor;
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
                const fg = currentWindowTitle.reverseImage ? '${bg}' : currentWindowTitle.hexColor;
                const bg = currentWindowTitle.reverseImage ? currentWindowTitle.hexColor : '${bg}';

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
            const drawIconButton = (x, y, glyph, title) => {
                ctx.fillStyle = '#dddddd';
                ctx.fillRect(x, y, MENU_ICON_SIZE, MENU_ICON_SIZE);
                ctx.strokeStyle = '#666666';
                ctx.strokeRect(x + 0.5, y + 0.5, MENU_ICON_SIZE - 1, MENU_ICON_SIZE - 1);

                ctx.fillStyle = '${bg}';
                ctx.font = (MENU_ICON_SIZE - 2) + 'px ' + fontFamily;
                const glyphWidth = ctx.measureText(glyph).width;
                ctx.fillText(glyph, x + (MENU_ICON_SIZE - glyphWidth) / 2, y + MENU_ICON_SIZE / 2);

                return { x, y, width: MENU_ICON_SIZE, height: MENU_ICON_SIZE };
            };

            // "Window actions" button in the frame's top-right corner: always available (even
            // before a title exists), and where future menu-based actions can be added.
            const menuX = (currentOuterFrame.col - 1 + currentOuterFrame.cols) * CHAR_W - MENU_ICON_SIZE - 2;
            const menuY = (currentOuterFrame.row - 1) * CHAR_H + (CHAR_H - MENU_ICON_SIZE) / 2;
            currentMenuIconRect = drawIconButton(menuX, menuY, '⋮', 'Window actions');

            // "Center horizontally" button, a one-click action next to it (no menu needed). The
            // window's other alignments (left/right, top/center/bottom) are in the menu's "Align...".
            const centerX = menuX - MENU_ICON_SIZE - 2;
            const centerY = menuY;
            currentCenterIconRect = drawIconButton(centerX, centerY, '↔', 'Center horizontally');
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

        updateSelectionBar();
    }

    // Selected field/constant's actions live in the toolbar strip, not floating over the canvas:
    // a constant can be a single character (narrower than an icon button), and hovering it is also
    // how a drag starts, so icons drawn on top of it would fight the drag gesture. Kept in sync
    // from draw() itself, so it never goes stale (selection cleared, item edited/removed, etc.)
    // relative to whatever was last rendered.
    function updateSelectionBar() {
        const items = currentItems.filter(i => selectedLineIndices.has(i.lineIndex) && i.isInteractive);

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
        selectionCenterBtn.disabled = !hasSelection || multi;
        selectionMenuBtn.disabled = !hasSelection;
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
        if (hit) {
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
        return lines.join('\\n');
    }

    function findItemAt(ev) {
        // Only the real, interactive instance can be clicked/selected/dragged: an overlaid
        // background record is reference-only, and subfile page-repeat ghosts aren't real lines.
        const { row, col } = cellAt(ev);
        return currentItems.find(item =>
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
        addConstantBtn.classList.toggle('active', placingKind === 'constant');
        addFieldBtn.classList.toggle('active', placingKind === 'field');
        canvas.style.cursor = placingKind ? 'crosshair' : '';
        canvas.title = placingKind === 'copy-field' ? 'Click a point in the screen to place the copy of the field'
            : placingKind === 'copy-constant' ? 'Click a point in the screen to place the copy of the constant'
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

    // Actions applies to the whole selection — one item or several.
    selectionMenuBtn.addEventListener('click', () => {
        if (selectedLineIndices.size > 0) {
            vscode.postMessage({ type: 'elementMenu', lineIndices: [...selectedLineIndices] });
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

        // Delete/Backspace (Mac laptop keyboards only have the latter) removes the current
        // selection, same as "Actions... > Delete" — but only when focus isn't inside a text
        // input/select/checkbox in the toolbar, where the key should edit that control's own value
        // instead.
        if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedLineIndices.size > 0) {
            const target = ev.target;
            const isFormControl = target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
            if (!isFormControl) {
                ev.preventDefault();
                vscode.postMessage({ type: 'deleteSelection', lineIndices: [...selectedLineIndices] });
            }
        }
    });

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
                : 'copyElementAt';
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
            const draggedItems = currentItems.filter(i => selectedLineIndices.has(i.lineIndex) && i.isInteractive);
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
            const availableFormats = message.availableFormats || [];
            // A menu image is always 24x80 (DSPMOD(*DS3)) and only takes constants, as in SDA
            formatBar.style.display = (availableFormats.length > 0 && !message.isMenu) ? 'inline-flex' : 'none';
            addFieldBtn.style.display = message.isMenu ? 'none' : '';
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
            if (placingKind === 'copy-field' || placingKind === 'copy-constant') {
                setPlacingKind(null);
            }
        } else if (message.type === 'selectLine') {
            selectedLineIndices = new Set([message.lineIndex]);
            draw(currentSize, currentItems, currentBackgroundItems, currentWindowFrame, currentWindowTitles, currentOuterFrame);
        } else if (message.type === 'startCopyPlacement') {
            setPlacingKind(message.kind === 'field' ? 'copy-field' : 'copy-constant');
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
</script>
</body>
</html>`;
    };
};
