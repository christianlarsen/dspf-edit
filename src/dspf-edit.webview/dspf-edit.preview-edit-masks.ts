/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.webview/dspf-edit.preview-edit-masks.ts
*/

// Editing masks for the preview: how a numeric, date or time field looks once EDTCDE,
// EDTWRD, a user edit code (5-9) or a time format is applied.

import { AttributeWithIndicators } from '../dspf-edit.model/dspf-edit.model';
import { getDateSeparator } from '../dspf-edit.utils/dspf-edit.date-format';
import { getDecimalSeparators } from '../dspf-edit.utils/dspf-edit.decimal-format';
import { UserEditDescription, getUserEditDescription } from '../dspf-edit.utils/dspf-edit.user-edit-codes';

/**
 * Whether a field is numeric, per DDS's own Type/decimal-positions default rules: 'A' is always
 * alphanumeric, anything else non-blank (Y, S, L, T, Z, ...) is always numeric. A blank Type is
 * ambiguous on its own — it's alphanumeric only when the decimal-positions column is also blank; a
 * blank Type with decimal positions given (even 0) is a plain zoned-numeric field.
 * @param type - DDS data type code (position 35), possibly blank
 * @param rawDecimals - The field's decimal positions as parsed, `undefined` when left blank
 */
export function isNumericFieldType(type: string | undefined, rawDecimals: number | undefined): boolean {
    const trimmedType = (type || '').trim();
    return trimmedType !== '' ? trimmedType !== 'A' : rawDecimals !== undefined;
};

/**
 * Extracts a field's EDTWRD() mask (the text between its quotes), if it carries one.
 * @param attributes - The element's DDS attributes
 */
export function getEditWordMask(attributes: AttributeWithIndicators[] | undefined): string | null {
    const attr = attributes?.find(a => /^EDTWRD\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    return attr.value.match(/^EDTWRD\(\s*'([^']*)'\s*\)$/i)?.[1] ?? null;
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
export const EDIT_CODE_INFO: Record<string, { comma: boolean; sign: '' | '-' | 'CR'; signLeading?: boolean }> = {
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
export function getEditCode(attributes: AttributeWithIndicators[] | undefined): string | null {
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
export function getEditCodeCurrencySymbol(attributes: AttributeWithIndicators[] | undefined): string | null {
    const attr = attributes?.find(a => /^EDTCDE\(/i.test(a.value));
    if (!attr) {
        return null;
    };

    const modifier = attr.value.match(/^EDTCDE\(\s*[1-4A-DJ-Q]\s+(\S)\s*\)/i)?.[1];
    return modifier && modifier !== '*' ? modifier : null;
};

/** True when a field's EDTCDE() carries the asterisk-fill modifier (see getEditCodeCurrencySymbol). */
export function hasEditCodeAsteriskFill(attributes: AttributeWithIndicators[] | undefined): boolean {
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
export const DATE_EDIT_CODE_DIGIT_GROUPS: Record<'W' | 'Y', Record<number, number[]>> = {
    W: { 5: [2, 3], 6: [4, 2], 7: [4, 3], 8: [4, 2, 2] },
    Y: { 3: [2, 1], 4: [2, 2], 5: [2, 2, 1], 6: [2, 2, 2], 7: [3, 2, 2], 8: [2, 2, 4] }
};

/**
 * Builds the slash-grouped mask for a field carrying EDTCDE(W) or EDTCDE(Y) — e.g. "  -  -  " for a
 * 6-digit field, matching STRSDA's "66-66-66" for EDTCDE(Y) and "6666-66" for EDTCDE(W).
 * @param length - The field's total digit length (decimals aren't used — see DATE_EDIT_CODE_DIGIT_GROUPS)
 * @param code - 'W' or 'Y'
 */
export function getDateEditCodeMask(length: number, code: 'W' | 'Y'): string | null {
    const groups = DATE_EDIT_CODE_DIGIT_GROUPS[code][length];
    if (!groups) {
        return null;
    };

    return groups.map(size => ' '.repeat(size)).join(getDateSeparator());
};

/**
 * Builds an EDTWRD-mask-shaped string (blanks mark digit positions, everything else is literal)
 * for a field carrying EDTCDE(code), from the standard DDS edit-code table above — the same extra
 * width (commas, decimal point, sign) SDA/RDi reserve when previewing an edited numeric field.
 * @param length - The field's digit length
 * @param decimals - The field's decimal positions
 * @param code - The EDTCDE code (1-4, A-D, J-Q, W, Y)
 */
export function getEditCodeMask(length: number, decimals: number, code: string): string | null {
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
export const MASK_LITERAL_BLANK = '\u00a0';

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
export function fitUserEditMask(mask: string | null, digits: number, fromRight: boolean): string {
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
export function getUserEditCodeMask(length: number, decimals: number, description: UserEditDescription): string {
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
export function getUneditedNumericMask(type: string | undefined, usage: string | undefined, length: number, rawDecimals: number | undefined): string | null {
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
export const FIXED_TIME_FORMAT_SEPARATOR: Record<string, string> = { '*ISO': '.', '*USA': ':', '*EUR': '.', '*JIS': ':' };

/**
 * Resolves a Type-T field's TIMFMT() format name, defaulting to *ISO per the manual ("If you do not
 * specify the TIMFMT keyword, the default is *ISO") — applies even with no TIMFMT() at all, matching
 * how an unedited numeric field still gets a default mask (see getUneditedNumericMask).
 * @param attributes - The field's active DDS attributes
 */
export function getTimeFormat(attributes: AttributeWithIndicators[] | undefined): string {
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
export function getTimeSeparator(attributes: AttributeWithIndicators[] | undefined, format: string): string {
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
export function getTimeFormatMask(attributes: AttributeWithIndicators[] | undefined): string {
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
export function getEditingMask(attributes: AttributeWithIndicators[] | undefined, type: string | undefined, usage: string | undefined, length: number, decimals: number, rawDecimals: number | undefined): string | null {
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
