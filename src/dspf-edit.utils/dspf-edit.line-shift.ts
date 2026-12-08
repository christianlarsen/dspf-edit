/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.line-shift.ts
*/

/** The part of a text document change that tells where each line ends up after it. */
export interface LineChange {
    range: {
        start: { line: number; character: number };
        end: { line: number; character: number };
    };
    text: string;
};

/** Number of lines a change adds (positive) or removes (negative). */
function lineDelta(change: LineChange): number {
    return change.text.split('\n').length - 1 - (change.range.end.line - change.range.start.line);
};

/** Whether any of the changes replaces several lines, or adds lines: the ones that can move others. */
export function changesLines(changes: readonly LineChange[]): boolean {
    return changes.some(change => change.range.end.line !== change.range.start.line || change.text.includes('\n'));
};

/**
 * Where a line is after a change, or undefined when the change removes it (or rewrites it along with
 * others, when there's no telling which of the new lines it is).
 */
function shiftLineOnce(line: number, change: LineChange): number | undefined {
    const { start, end } = change.range;
    const delta = lineDelta(change);

    if (line < start.line) {
        return line;
    };
    if (line > end.line) {
        return line + delta;
    };

    // Changed from the middle of the line on: its beginning is still there
    if (line === start.line && start.character > 0) {
        return line;
    };

    // The change ends right where the line begins: the line itself isn't touched, unless what's left
    // of the first changed line swallows it
    if (line === end.line && end.character === 0) {
        if (start.character === 0 ? (change.text === '' || change.text.endsWith('\n')) : change.text.endsWith('\n')) {
            return line + delta;
        };
        return start.line === end.line ? line : undefined;
    };

    // Rewritten from its beginning
    return start.line === end.line ? line : undefined;
};

/**
 * Where a source line is after the changes of one edit, or undefined when they remove it.
 * @param line - Zero-based line before the edit
 * @param changes - The edit's changes, all of them in terms of the source before it
 */
export function shiftLine(line: number, changes: readonly LineChange[]): number | undefined {
    const bottomUp = [...changes].sort((a, b) =>
        b.range.start.line - a.range.start.line || b.range.start.character - a.range.start.character);
    let shifted: number | undefined = line;
    for (const change of bottomUp) {
        if (shifted === undefined) {
            return undefined;
        };
        shifted = shiftLineOnce(shifted, change);
    };
    return shifted;
};
