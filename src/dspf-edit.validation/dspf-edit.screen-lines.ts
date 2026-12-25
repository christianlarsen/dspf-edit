/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.screen-lines.ts
*/

import { DDS_COL } from '../dspf-edit.utils/dspf-edit.dds-line';
import { parseWindowDefinition } from '../dspf-edit.parser/dspf-edit.parser';
import { findDeclaredSizes } from './dspf-edit.condition-columns';

/**
 * Checks the lines fields and constants start on, against their window and their subfile.
 * - CPD7830 (severity 30, "Start line number too large"): a field or constant of a window on the
 *   window's last line, which is its message line unless WINDOW has *NOMSGLIN, or below the window.
 * - CPD7812 ("Subfile control record overlaps subfile record"): a subfile control record with
 *   fields or constants both above and below its subfile. The control record takes every line from
 *   its first field to its last one, so the subfile can't be in between, however many lines are
 *   free around it; all above or all below compiles.
 * Both confirmed with CRTDSPF (V7R5), on a full display and in a window for CPD7812. With several
 * display sizes, each size is checked with its own WINDOW, SFLPAG and positions.
 * Pure text checks, no vscode dependency, so they can be tested on their own.
 */

export const CPD_START_LINE_TOO_LARGE = 'CPD7830';
export const CPD_CONTROL_OVERLAPS_SUBFILE = 'CPD7812';

export interface ScreenLineProblem {
    /** Zero-based source line: the field or constant (CPD7830), or the control record (CPD7812) */
    lineIndex: number;
    /** Zero-based columns to underline, end exclusive */
    startCol: number;
    endCol: number;
    message: string;
    code: string;
};

/** A field or constant that shows on the display, with the line it starts on for each size. */
interface ScreenElement {
    lineIndex: number;
    /** Its own line for each size it shows on; the location line below it when it has one for a size */
    rows: Map<string, { row: number; lineIndex: number }>;
};

interface RecordText {
    name: string;
    lineIndex: number;
    elements: ScreenElement[];
    /** WINDOW keywords by size ('' for unconditioned) */
    windows: { size?: string; text: string }[];
    sflPag: { size?: string; value: number }[];
    subfileOf?: string;
    isSubfile: boolean;
    hasSflLin: boolean;
};

/**
 * The CPD7830 and CPD7812 problems of a display file.
 * @param lines - The source lines
 */
export function findScreenLineProblems(lines: string[]): ScreenLineProblem[] {
    const sizes = findDeclaredSizes(lines).names;
    const records = readRecords(lines, sizes);
    const byName = new Map(records.map(r => [r.name.toUpperCase(), r]));
    const problems: ScreenLineProblem[] = [];

    for (const record of records) {
        problems.push(...windowLineProblems(record, records, byName, sizes));
        problems.push(...controlRecordProblems(record, byName, sizes));
    };

    return problems.sort((a, b) => a.lineIndex - b.lineIndex);
};

// CPD7830

function windowLineProblems(record: RecordText, records: RecordText[], byName: Map<string, RecordText>, sizes: string[]): ScreenLineProblem[] {
    const problems: ScreenLineProblem[] = [];
    // A subfile record is drawn in its control record's window
    const windowRecord = record.isSubfile
        ? records.find(r => r.subfileOf?.toUpperCase() === record.name.toUpperCase())
        : record;
    if (!windowRecord) {
        return problems;
    };

    for (const element of record.elements) {
        const reported = new Set<number>();
        for (const size of sizes) {
            const placed = element.rows.get(size);
            const window = resolveWindow(windowRecord, byName, size);
            if (!placed || !window || reported.has(placed.lineIndex)) {
                continue;
            };
            const sizeText = sizes.length > 1 ? ` on ${size}` : '';
            if (placed.row > window.numRows) {
                reported.add(placed.lineIndex);
                problems.push(rowProblem(placed.lineIndex,
                    `Start line number too large: line ${placed.row} is below the window${sizeText}, which has ${window.numRows} lines.`));
            } else if (placed.row === window.numRows && window.hasMessageLine) {
                reported.add(placed.lineIndex);
                problems.push(rowProblem(placed.lineIndex,
                    `Start line number too large: line ${placed.row} is the window's message line${sizeText}. Move it up, or add *NOMSGLIN to WINDOW to use that line.`));
            };
        };
    };
    return problems;
};

function rowProblem(lineIndex: number, message: string): ScreenLineProblem {
    return { lineIndex, startCol: DDS_COL.ROW_START, endCol: DDS_COL.ROW_END, message, code: CPD_START_LINE_TOO_LARGE };
};

/** The window a record is shown in on a size: its own WINDOW, or the record its WINDOW names. */
function resolveWindow(record: RecordText, byName: Map<string, RecordText>, size: string, depth = 0): { numRows: number; hasMessageLine: boolean } | undefined {
    const keyword = record.windows.find(w => w.size === size) ?? record.windows.find(w => !w.size);
    if (!keyword || depth > 5) {
        return undefined;
    };
    const definition = parseWindowDefinition(keyword.text);
    if (definition) {
        return { numRows: definition.numRows, hasMessageLine: !/\*NOMSGLIN\b/i.test(definition.options) };
    };
    const referenced = keyword.text.match(/^WINDOW\(\s*([A-Z0-9@#$_]+)\s*\)$/i)?.[1];
    const other = referenced ? byName.get(referenced.toUpperCase()) : undefined;
    return other && other !== record ? resolveWindow(other, byName, size, depth + 1) : undefined;
};

// CPD7812

function controlRecordProblems(record: RecordText, byName: Map<string, RecordText>, sizes: string[]): ScreenLineProblem[] {
    const subfile = record.subfileOf ? byName.get(record.subfileOf.toUpperCase()) : undefined;
    if (!subfile || record.hasSflLin) {
        return [];
    };

    for (const size of sizes) {
        const subfileRows = rowsOn(subfile.elements, size);
        const page = (record.sflPag.find(p => p.size === size) ?? record.sflPag.find(p => !p.size))?.value;
        if (subfileRows.length === 0 || !page) {
            continue;
        };
        const first = Math.min(...subfileRows);
        const height = Math.max(...subfileRows) - first + 1;
        const last = first + page * height - 1;

        const controlRows = rowsOn(record.elements, size);
        if (controlRows.some(row => row < first) && controlRows.some(row => row > last)) {
            const sizeText = sizes.length > 1 ? ` on ${size}` : '';
            return [{
                lineIndex: record.lineIndex,
                startCol: DDS_COL.NAME_START,
                endCol: DDS_COL.NAME_START + record.name.length,
                message: `Subfile control record overlaps subfile record: ${record.name} has fields or constants both above and below its subfile (lines ${first}-${last}${sizeText}). They must all be above it or all below it: move the ones below to another record, with OVERLAY.`,
                code: CPD_CONTROL_OVERLAPS_SUBFILE
            }];
        };
    };
    return [];
};

function rowsOn(elements: ScreenElement[], size: string): number[] {
    return elements.map(e => e.rows.get(size)?.row).filter((row): row is number => row !== undefined);
};

// READING THE SOURCE

/** The size a line applies to (*DS4, or the other size for N*DS4), or undefined for every size. */
function lineSize(line: string, sizes: string[]): string | undefined | null {
    const zone = line.substring(7, 16).trim();
    const match = zone.match(/^(N?)(\*[A-Z0-9@#$_]+)$/i);
    if (!match) {
        return undefined;
    };
    const name = match[2].toUpperCase();
    if (!sizes.includes(name)) {
        // Not a declared size: the condition-columns check reports it
        return null;
    };
    return match[1] ? (sizes.find(s => s !== name) ?? null) : name;
};

function readRecords(lines: string[], sizes: string[]): RecordText[] {
    const records: RecordText[] = [];
    let current: RecordText | undefined;
    let previous: ScreenElement | undefined;
    let previousRow: number | undefined;

    lines.forEach((line, lineIndex) => {
        if (line.trim() === '' || (line.length > 6 && line.charAt(6) === '*')) {
            return;
        };
        const padded = line.padEnd(DDS_COL.KEYWORD_START, ' ');
        const size = lineSize(padded, sizes);
        if (size === null) {
            return;
        };
        const keywords = line.substring(DDS_COL.KEYWORD_START).trim();

        if (padded.charAt(DDS_COL.NAME_TYPE) === 'R') {
            current = {
                name: padded.substring(DDS_COL.NAME_START, DDS_COL.NAME_END).trim(),
                lineIndex, elements: [], windows: [], sflPag: [],
                isSubfile: false, hasSflLin: false
            };
            records.push(current);
            previous = undefined;
            previousRow = undefined;
        };
        if (!current) {
            return;
        };

        const name = padded.substring(DDS_COL.NAME_START, DDS_COL.NAME_END).trim();
        const rowText = padded.substring(DDS_COL.ROW_START, DDS_COL.ROW_END).trim();
        const colText = padded.substring(DDS_COL.COL_START, DDS_COL.COL_END).trim();
        const isRecordLine = padded.charAt(DDS_COL.NAME_TYPE) === 'R';

        if (!isRecordLine && (rowText !== '' || colText !== '')) {
            // A blank line number is the line of the field or constant before it
            const row = rowText !== '' ? parseInt(rowText, 10) : previousRow;
            if (row === undefined || isNaN(row)) {
                return;
            };
            const isLocation = name === '' && keywords === '' && size !== undefined && previous;
            if (isLocation) {
                previous!.rows.set(size!, { row, lineIndex });
                return;
            };
            const element: ScreenElement = { lineIndex, rows: new Map() };
            for (const s of size ? [size] : sizes) {
                element.rows.set(s, { row, lineIndex });
            };
            current.elements.push(element);
            previous = element;
            previousRow = row;
        };

        // Record keywords, on the record line or on lines of their own
        if (isRecordLine || (name === '' && rowText === '' && colText === '')) {
            for (const match of keywords.matchAll(/\bWINDOW\([^)]*\)/gi)) {
                current.windows.push({ size, text: match[0] });
            };
            const pag = keywords.match(/\bSFLPAG\(\s*(\d+)\s*\)/i);
            if (pag) {
                current.sflPag.push({ size, value: parseInt(pag[1], 10) });
            };
            const ctl = keywords.match(/\bSFLCTL\(\s*([A-Z0-9@#$_]+)\s*\)/i);
            if (ctl) {
                current.subfileOf = ctl[1];
            };
            if (keywords.split(/\s+/).some(token => token.toUpperCase() === 'SFL')) {
                current.isSubfile = true;
            };
            if (/\bSFLLIN\(/i.test(keywords)) {
                current.hasSflLin = true;
            };
        };
    });

    return records;
};
