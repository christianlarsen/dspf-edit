/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.commands/dspf-edit.copy-elements.ts
*/

// Copy / Paste of fields and constants in the preview. "Copy" keeps the selected elements: their
// source lines as they are at that moment, and where they are on the screen. "Paste" puts them
// in the record of any preview, with a click: the copied group keeps its layout, its top-left
// corner going where the click was. What is copied stays until something else is copied, so it
// can be pasted as many times as needed, in other records or sources too.

import * as vscode from 'vscode';
import { FieldsPerRecord, AttributeWithIndicators } from '../dspf-edit.model/dspf-edit.model';
import { DDS_COL, replaceAt, formatPositionNumber } from '../dspf-edit.utils/dspf-edit.dds-line';
import { findRecordEndInsertionPoint } from '../dspf-edit.utils/dspf-edit.source-lines';
import { isPureIndicatorContinuationLine } from './dspf-edit.add-indicators';

// TYPES

/** A screen area one element takes: a row, the column it starts at, and its width. */
export interface ScreenSpan {
    row: number;
    col: number;
    width: number;
};

/** One copied field or constant. Positions are the record's own, not the canvas'. */
export interface CopiedElement {
    kind: 'field' | 'constant';
    /** The field's name, or the constant's text with its quotes. */
    name: string;
    /** Its source lines: indicator lines before it, its own line and its keywords. */
    lines: string[];
    /** Which of `lines` is the element's own line (the one with its name and position). */
    elementLine: number;
    /** Its position on the screen. */
    row: number;
    col: number;
    /** What it takes on the screen: one span, or several for a field shown on several lines. */
    spans: ScreenSpan[];
};

/** What was copied, and from where. */
export interface CopiedElements {
    sourceRecord: string;
    elements: CopiedElement[];
};

/** A copied element, placed at the position it gets when pasted. */
export interface PlacedElement {
    element: CopiedElement;
    row: number;
    col: number;
    spans: ScreenSpan[];
};

// WHAT IS COPIED

let copied: CopiedElements | undefined;

/** What was last copied, if anything. */
export function getCopiedElements(): CopiedElements | undefined {
    return copied;
};

/** Keeps the elements as the ones to paste, replacing what was copied before. */
export function setCopiedElements(elements: CopiedElements | undefined): void {
    copied = elements && elements.elements.length > 0 ? elements : undefined;
};

// COPYING

/**
 * The source lines of a field or constant of a record: the indicator lines right before it, its
 * own line(s) and its keywords.
 * @param document - The source
 * @param recordInfo - The record the element belongs to
 * @param lineIndex - The element's own line
 * @returns The lines, and which of them is the element's own; undefined when no field or constant
 * of the record is on that line
 */
export function readElementLines(
    document: vscode.TextDocument,
    recordInfo: FieldsPerRecord,
    lineIndex: number
): { lines: string[]; elementLine: number } | undefined {
    const element = recordInfo.fields.find(f => f.lineIndex === lineIndex)
        ?? recordInfo.constants.find(c => c.lineIndex === lineIndex);
    if (!element) {
        return undefined;
    };

    let start = lineIndex;
    while (start > 0 && isPureIndicatorContinuationLine(document.lineAt(start - 1).text)) {
        start--;
    };
    const end = Math.min(lastLineOf(element.lastLineIndex, element.attributes), document.lineCount - 1);

    const lines: string[] = [];
    for (let i = start; i <= end; i++) {
        lines.push(document.lineAt(i).text);
    };
    return { lines, elementLine: lineIndex - start };
};

/** The last line of an element: its own last line, or its last keyword's. */
function lastLineOf(lastLineIndex: number, attributes: AttributeWithIndicators[]): number {
    return attributes.reduce((last, attr) => Math.max(last, attr.lastLineIndex ?? attr.lineIndex), lastLineIndex);
};

// PASTING

/**
 * Where each copied element goes when the group's top-left corner is put at a row and column:
 * every element keeps its place in the group.
 * @param elements - The copied elements
 * @param row - Row of the group's top-left corner
 * @param col - Column of the group's top-left corner
 */
export function placeElements(elements: CopiedElement[], row: number, col: number): PlacedElement[] {
    const spans = elements.flatMap(e => e.spans);
    const top = Math.min(...spans.map(s => s.row));
    const left = Math.min(...spans.map(s => s.col));
    const rowShift = row - top;
    const colShift = col - left;

    return elements.map(element => ({
        element,
        row: element.row + rowShift,
        col: element.col + colShift,
        spans: element.spans.map(s => ({ row: s.row + rowShift, col: s.col + colShift, width: s.width }))
    }));
};

/** Whether two spans share a cell. */
export function spansOverlap(a: ScreenSpan, b: ScreenSpan): boolean {
    return a.row === b.row && a.col < b.col + b.width && b.col < a.col + a.width;
};

/**
 * The name a pasted field gets: its own when the record doesn't have it, FIELD, FIELD2,
 * FIELD3... otherwise.
 * @param name - The copied field's name
 * @param isTaken - Whether a name is already used in the record (by its fields, or by a field
 * pasted along with this one)
 */
export function pastedFieldName(name: string, isTaken: (name: string) => boolean): string {
    if (!isTaken(name)) {
        return name;
    };
    if (!isTaken('FIELD')) {
        return 'FIELD';
    };
    let suffix = 2;
    while (isTaken(`FIELD${suffix}`)) {
        suffix++;
    };
    return `FIELD${suffix}`;
};

/**
 * The source lines of a pasted element: the copied ones, with its new position (and, for a field,
 * its new name) on its own line. A relative position (+n) becomes a fixed one.
 * @param element - The copied element
 * @param row - Its new row
 * @param col - Its new column
 * @param name - A field's new name
 */
export function pastedLines(element: CopiedElement, row: number, col: number, name?: string): string[] {
    return element.lines.map((line, i) => {
        if (i !== element.elementLine) {
            return line;
        };
        let pasted = line.padEnd(DDS_COL.KEYWORD_START, ' ');
        if (element.kind === 'field' && name) {
            pasted = replaceAt(pasted, DDS_COL.NAME_START, name.padEnd(DDS_COL.NAME_END - DDS_COL.NAME_START, ' '));
        };
        pasted = replaceAt(pasted, DDS_COL.ROW_START, formatPositionNumber(row));
        pasted = replaceAt(pasted, DDS_COL.COL_START, formatPositionNumber(col));
        return pasted.trimEnd();
    });
};

/**
 * Inserts the pasted elements at the end of a record, in one edit (one undo).
 * @param editor - The editor of the source
 * @param recordName - The record to paste into
 * @param blocks - The lines of each pasted element
 */
export async function insertPastedElements(editor: vscode.TextEditor, recordName: string, blocks: string[][]): Promise<boolean> {
    const document = editor.document;
    const insertLine = findRecordEndInsertionPoint(recordName);
    let text = blocks.flat().join('\n');
    let position: vscode.Position;
    if (insertLine < document.lineCount) {
        position = new vscode.Position(insertLine, 0);
        text += '\n';
    } else {
        position = document.lineAt(document.lineCount - 1).range.end;
        text = '\n' + text;
    };

    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, position, text);
    return vscode.workspace.applyEdit(edit);
};
