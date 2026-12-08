/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.webview/dspf-edit.preview-window.ts
*/

// Windows for the preview: the WINDOW keyword in effect, its border (WDWBORDER), titles
// (WDWTITLE) and which record owns the window another record is shown in.

import { describeFieldDefinition } from '../dspf-edit.commands/dspf-edit.hidden-fields';
import { findRecord } from '../dspf-edit.model/dspf-edit.model';
import { WindowDefinition, pickForActiveFormat, parseWindowDefinition } from '../dspf-edit.parser/dspf-edit.parser';
import { getDdsColorMap } from '../dspf-edit.utils/dspf-edit.preview-colors';
import { getEffectiveSize } from './dspf-edit.preview-record-info';

// A WINDOW(row col numRows numCols) keyword gives the *border's* corner and the *content* area's
// size. The content sits inset from the border: 1 row above/below, and 2 columns to the left and
// right (confirmed against real STRSDA output: the border sits at column 0, column 1 stays blank,
// and content starts at column 2 — symmetric on the right).
export const WINDOW_BORDER_TOP = 1;

export const WINDOW_BORDER_BOTTOM = 1;

export const WINDOW_BORDER_LEFT = 2;

export const WINDOW_BORDER_RIGHT = 2;

/**
 * Finds the record's WINDOW() keyword, if any. When the record is conditioned by more than one
 * display format (one WINDOW() line per format), picks the one matching activeFormat.
 * @param recordName - Name of the record to inspect
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function findWindowAttribute(recordName: string, activeFormat?: string): (WindowDefinition & { lineIndex: number; hasOwnMessageLine: boolean }) | undefined {
    const record = findRecord(recordName);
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
export interface WindowTitle {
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
export function parseWdwTitleParams(value: string): {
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
export function findWindowTitles(recordName: string, activeFormat?: string): WindowTitle[] {
    const ownerName = getEffectiveSize(recordName, activeFormat)?.sharedFromRecord;

    for (const name of ownerName ? [recordName, ownerName] : [recordName]) {
        const rec = findRecord(name);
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
export function resolveTitleAppearance(title: WindowTitle, border: WindowBorder): WindowTitle & {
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
export interface WindowBorder {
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
export const DEFAULT_WDWBORDER_CHARS = ['.', '.', '.', ':', ':', ':', '.', ':'];

/** WDWBORDER's own default color when none is coded at any level. */
export const DEFAULT_WDWBORDER_COLOR = 'BLU';

/**
 * Parses the *COLOR/*DSPATR/*CHAR parameters out of one WDWBORDER(...) keyword's raw value —
 * whichever subset it specifies (at least one is required, but never all three).
 * @param value - The raw WDWBORDER(...) keyword text
 */
export function parseWdwBorderParams(value: string): { color?: string; dspatr?: string[]; chars?: string[] } {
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
export function combineWdwBorderLevel(values: string[]): { color?: string; dspatr?: string[]; chars?: string[] } {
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

/**
 * Finds the record that actually owns a shared window, i.e. the one named by
 * WINDOW(other-record-name) (or, transitively, the SFL/SFLCTL pair that inherited it). Used to
 * automatically show that owner as background too, since it commonly carries the WDWTITLE and
 * other static text (e.g. function-key footers) that belong to the window as a whole.
 * @param recordName - Name of the record to inspect
 */
export function findWindowOwnerRecordName(recordName: string, activeFormat?: string): string | undefined {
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
export function windowOwnerOf(recordName: string, activeFormat?: string): string | undefined {
    const size = getEffectiveSize(recordName, activeFormat);
    if (size?.source !== 'window') {
        return undefined;
    };
    return size.sharedFromRecord ?? recordName;
};
