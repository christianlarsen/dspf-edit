/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.dds-line.ts
*/

// DDS SOURCE LINE LAYOUT
//
// One place for the fixed columns of a DDS "A" specification line, so the rest of the code can
// say what it reads or writes (the name, the position, the keywords) instead of where it is.
//
// The manual counts positions from 1; JavaScript strings count from 0. Every offset here is the
// 0-based string index, and every *_END is exclusive, so `line.substring(START, END)` is the area.
//
//   Manual position   0-based offset   Area
//   1-5               0-4              Sequence number
//   6                 5                Form type ('A')
//   7                 6                And/Or ('A'/'O') or comment ('*')
//   8-16              7-15             Conditioning indicators (3 x 3)
//   17                16               Type of name ('R' record, 'H' help, ' ' field/constant)
//   19-28             18-27            Name
//   29                28               Reference ('R')
//   30-34             29-33            Length
//   35                34               Data type / keyboard shift
//   36-37             35-36            Decimal positions
//   38                37               Usage (I/O/B/H/M/P)
//   39-41             38-40            Row
//   42-44             41-43            Column
//   45-80             44-79            Keywords / constant text

/** 0-based offsets of the DDS "A" specification columns. *_END is exclusive. */
export const DDS_COL = {
    FORM_TYPE: 5,
    CONDITION_START: 6,
    CONDITION_END: 16,
    NAME_TYPE: 16,
    NAME_START: 18,
    NAME_END: 28,
    REFERENCE: 28,
    LENGTH_START: 29,
    LENGTH_END: 34,
    DATA_TYPE: 34,
    DECIMALS_START: 35,
    DECIMALS_END: 37,
    USAGE: 37,
    ROW_START: 38,
    ROW_END: 41,
    COL_START: 41,
    COL_END: 44,
    KEYWORD_START: 44,
    KEYWORD_END: 80,
} as const;

/** Width of the keyword area (manual positions 45-80). */
export const KEYWORD_AREA_WIDTH = DDS_COL.KEYWORD_END - DDS_COL.KEYWORD_START;

/** An empty "A" line up to the keyword area: prefix for a keyword or continuation line. */
export const KEYWORD_LINE_PREFIX = '     A'.padEnd(DDS_COL.KEYWORD_START, ' ');

/** An empty "A" line up to the position area: prefix for a new constant. */
export const POSITION_LINE_PREFIX = '     A'.padEnd(DDS_COL.ROW_START, ' ');

// READING

/** The name area (manual positions 19-28), trimmed. */
export function getNameArea(line: string): string {
    return line.substring(DDS_COL.NAME_START, DDS_COL.NAME_END).trim();
};

/** The row area (manual positions 39-41), untrimmed (e.g. '  5' or '005'). */
export function getRowArea(line: string): string {
    return line.substring(DDS_COL.ROW_START, DDS_COL.ROW_END);
};

/** The column area (manual positions 42-44), untrimmed. */
export function getColArea(line: string): string {
    return line.substring(DDS_COL.COL_START, DDS_COL.COL_END);
};

/**
 * The keyword area (manual positions 45-80), untrimmed. Anything past column 80 (a sequence
 * area some editors keep) is left out.
 */
export function getKeywordArea(line: string): string {
    return line.substring(DDS_COL.KEYWORD_START, DDS_COL.KEYWORD_END);
};

/** Everything before the keyword area (manual positions 1-44). */
export function getSpecArea(line: string): string {
    return line.substring(0, DDS_COL.KEYWORD_START);
};

// WRITING

/**
 * Replaces the text at `index` with `replacement`, keeping the rest of the line. A line shorter
 * than `index` is padded with blanks first, so the replacement always lands in its column.
 */
export function replaceAt(line: string, index: number, replacement: string): string {
    const padded = line.padEnd(index, ' ');
    return padded.substring(0, index) + replacement + padded.substring(index + replacement.length);
};

/** Pads a line with blanks up to the keyword area (manual position 45). */
export function padToKeywordArea(line: string): string {
    return line.padEnd(DDS_COL.KEYWORD_START, ' ');
};

/**
 * Formats a row for the row area (3 characters). A row written zero-padded ('005') keeps that
 * style; anything else is right-aligned with blanks.
 * @param newRow - The new row number
 * @param currentRowField - The row area as it is now, to keep its padding style
 */
export function formatRowField(newRow: number, currentRowField: string): string {
    const zeroPadded = /^0\d\d$/.test(currentRowField);
    return String(newRow).padStart(3, zeroPadded ? '0' : ' ');
};

/** Formats a row or column number for its 3-character area, right-aligned with blanks. */
export function formatPositionNumber(value: number): string {
    return String(value).padStart(3, ' ');
};

/**
 * Writes a new row and column into a line (manual positions 39-44). The row keeps its current
 * padding style (see `formatRowField`).
 */
export function setPosition(line: string, row: number, col: number): string {
    const padded = padToKeywordArea(line);
    const rowField = formatRowField(row, getRowArea(padded));
    return replaceAt(padded, DDS_COL.ROW_START, rowField + formatPositionNumber(col));
};

/** A new "A" line holding only a row and column, ready for constant text or keywords. */
export function positionLine(row: number, col: number): string {
    return POSITION_LINE_PREFIX + formatPositionNumber(row) + formatPositionNumber(col);
};

// QUOTED LITERALS

/**
 * The text a quoted DDS literal shows on screen: inside the quotes, each single quote is coded
 * twice ('Avenant d''annulation' shows Avenant d'annulation).
 * @param coded - The literal's text as coded between its quotes
 */
export function unescapeDdsQuotes(coded: string): string {
    return coded.replace(/''/g, "'");
};

/**
 * The reverse of unescapeDdsQuotes: the text to write between a literal's quotes so it shows `text`.
 * @param text - The text as it shows on screen
 */
export function escapeDdsQuotes(text: string): string {
    return text.replace(/'/g, "''");
};

// LINE KINDS

/** Whether a line starts a record: an "A" spec with 'R' as the type of name (manual position 17). */
export function isRecordDefinitionLine(line: string): boolean {
    return line.startsWith('     A') && line.length > DDS_COL.NAME_TYPE && line.charAt(DDS_COL.NAME_TYPE) === 'R';
};
