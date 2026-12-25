/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.webview/dspf-edit.preview-placement.ts
*/

// Where the previewed record's own fields and constants can't go, beyond the edges of the record:
// - a window's last line, its message line, unless WINDOW has *NOMSGLIN (CRTDSPF: CPD7830);
// - in a subfile control record, the subfile's lines, and the other side of the subfile from the
//   record's other fields and constants: they must all be above it or all below it (CPD7812).
// Rows here are on the preview's canvas, as items have them (window origin included).

export interface PlacementLimits {
    /** The last row the record's elements can start on (the line above a window's message line), or null */
    lastElementRow: number | null;
    /** A subfile control record's subfile, its first and last row, or null */
    subfileRows: { first: number; last: number } | null;
    /** Subtracted from a row to give the line the user sees in the source */
    rowOffset: number;
};

/**
 * Why elements can't start on these rows, or undefined when they can.
 * @param limits - The record's limits (see resolveActiveGeometry)
 * @param newRows - The rows the moved, added or pasted elements would start on
 * @param otherRows - The rows of the record's other fields and constants, that stay where they are
 */
export function placementRefusal(limits: PlacementLimits, newRows: number[], otherRows: number[]): string | undefined {
    const line = (row: number) => row - limits.rowOffset;

    if (limits.lastElementRow !== null) {
        const onMessageLine = newRows.find(row => row > limits.lastElementRow!);
        if (onMessageLine !== undefined) {
            return `Line ${line(limits.lastElementRow + 1)} is the window's message line: fields and constants can't go there unless the window has *NOMSGLIN.`;
        };
    };

    const subfile = limits.subfileRows;
    if (subfile) {
        const range = `lines ${line(subfile.first)}-${line(subfile.last)}`;
        if (newRows.some(row => row >= subfile.first && row <= subfile.last)) {
            return `The subfile takes ${range}: the control record's fields and constants can't go there.`;
        };
        const above = otherRows.some(row => row < subfile.first);
        const below = otherRows.some(row => row > subfile.last);
        // Already on both sides (the source checks report it): moving them to one side is the fix
        const rows = [...otherRows, ...newRows];
        if (!(above && below) && rows.some(row => row < subfile.first) && rows.some(row => row > subfile.last)) {
            const already = above !== below ? `The control record already has fields or constants ${above ? 'above' : 'below'} the subfile (${range}), so nothing of it can go on the other side.` : `The subfile takes ${range}.`;
            return `${already} A control record's fields and constants must all be above its subfile or all below it: put the others in another record, with OVERLAY.`;
        };
    };

    return undefined;
};
