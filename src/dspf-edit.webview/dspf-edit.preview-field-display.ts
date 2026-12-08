/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.webview/dspf-edit.preview-field-display.ts
*/

// What a field or constant shows on the preview: placeholder text, default value, displayed
// width, selection field choices, color and display attributes.

import { getResolvedRef } from '../dspf-edit.ibmi/dspf-edit.ibmi-integration';
import { SYSTEM_FIELD_PLACEHOLDER, AttributeWithIndicators, RefOverrides } from '../dspf-edit.model/dspf-edit.model';
import { FieldWidthInfo } from '../dspf-edit.parser/dspf-edit.parser';
import { ExtensionState } from '../dspf-edit.states/state';
import { parseChoiceText } from '../dspf-edit.utils/dspf-edit.choice-text';
import { getDdsColorMap } from '../dspf-edit.utils/dspf-edit.preview-colors';
import { isNumericFieldType, getEditCode, getEditCodeMask, getEditingMask } from './dspf-edit.preview-edit-masks';

/** Placeholder character shown across a field's width, keyed by [isNumeric][usage]. */
export const FIELD_USAGE_PLACEHOLDER: Record<'alpha' | 'numeric', Record<string, string>> = {
    alpha: { O: 'O', B: 'B', I: 'I' },
    numeric: { O: '6', B: '9', I: '3' }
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
export function getFieldPlaceholderText(name: string, type: string | undefined, usage: string | undefined, length: number, editWordMask?: string | null, decimals?: number): string {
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
 * Extracts a field's DFTVAL() default value text, if it carries one — confirmed against the manual:
 * on an output-capable (O/B) field, this is what IBM i itself displays on the first output
 * operation, before any program value overrides it, so the preview shows it instead of a guessed
 * placeholder. Mutually exclusive with DFT/EDTCDE/EDTWRD (the manual says so directly), so there's
 * never an editing mask to reconcile it with.
 * @param attributes - The field's active DDS attributes
 */
export function getDefaultValueText(attributes: AttributeWithIndicators[] | undefined): string | null {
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
export function fitDefaultValueText(value: string, length: number): string {
    return value.length >= length ? value.slice(0, length) : value.padEnd(length, ' ');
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
export function getSystemConstantText(name: string, attributes: AttributeWithIndicators[] | undefined): string | undefined {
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
export function hasCodedLength(overrides: RefOverrides | undefined): boolean {
    return overrides?.length !== undefined;
};

/**
 * Extracts a field's CNTFLD() continuation width, if it carries one — the number of characters
 * shown per line before wrapping to the next row (same column) for a field too long to fit on one line.
 * @param attributes - The element's DDS attributes
 */
export function getContinuedFieldWidth(attributes: AttributeWithIndicators[] | undefined): number | null {
    const attr = attributes?.find(a => /^CNTFLD\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    const width = attr.value.match(/^CNTFLD\(\s*(\d+)\s*\)$/i)?.[1];
    return width ? Number(width) : null;
};

/** True when a field carries SNGCHCFLD or MLTCHCFLD (a single- or multiple-choice selection field). */
export function isChoiceField(attributes: AttributeWithIndicators[] | undefined): boolean {
    return Boolean(attributes?.some(attr => /^(SNGCHCFLD|MLTCHCFLD)\b/i.test(attr.value)));
};

/** A selection field's choice-list arrangement: how many choices per row/column, the gap between columns, and whether it shows selection indicators. */
export interface ChoiceLayout {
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
export function getChoiceLayout(attributes: AttributeWithIndicators[] | undefined): ChoiceLayout {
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
export interface ChoiceOption {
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
export function getChoiceOptions(attributes: AttributeWithIndicators[] | undefined): ChoiceOption[] {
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
export function getDisplayColor(attributes: AttributeWithIndicators[] | undefined, highIntensity: boolean): string {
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
export function hasDisplayAttribute(attributes: AttributeWithIndicators[] | undefined, code: string): boolean {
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
export function attributeGroupKey(value: string): string {
    const upper = value.toUpperCase();
    return upper.startsWith('COLOR(') ? 'COLOR' : upper;
};
