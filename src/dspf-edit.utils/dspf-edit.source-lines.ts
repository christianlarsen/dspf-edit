/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.source-lines.ts
*/

// Reading and writing keyword lines in the source: where an element's new lines go, finding a
// keyword's continuation lines, and removing, replacing or inserting keyword text.

import * as vscode from 'vscode';
import { getContinuationChar, joinContinuedKeywordParts } from '../dspf-edit.parser/dspf-edit.parser';
import { DDS_COL, getNameArea, getKeywordArea, getSpecArea, padToKeywordArea, KEYWORD_LINE_PREFIX } from './dspf-edit.dds-line';
import { applyWorkspaceEdit } from './dspf-edit.workspace-edit';
import { findRecord } from '../dspf-edit.model/dspf-edit.model';

/**
 * Determines if a line is a DDS attribute line.
 * @param line - The line text to check
 * @returns True if the line contains attribute definitions
 */
export function isAttributeLine(line: string): boolean {
    // If line is a "record", returns false
    if (line.length > 16 && line[16] === 'R') {
        return false;
    };
    // If there is a field, returns false
    const fieldName = line.substring(18, 27).trim();
    if (fieldName !== '') {
        return false;
    };
    // If the line has its own row/col position, it starts a new constant, not a continuation
    if (line.length > 43 && line.charAt(40) !== ' ' && line.charAt(43) !== ' ') {
        return false;
    };

    // Rest of cases
    // Checks for COLOR, DSPATR, EDTCDE... ???
    const trimmed = line.trim();
    const attributes = line.substring(DDS_COL.KEYWORD_START).trim();

    return trimmed.startsWith('A ') && attributes.length > 0;
};

/**
 * Finds the insertion point after a DDS element for adding attributes.
 * @param editor - The active text editor
 * @param element - The DDS element
 * @returns Line index for insertion or -1 if not found
 */
export function findElementInsertionPoint(editor: vscode.TextEditor, element: { lineIndex: number }): number {
    return findElementEnd(editor.document.lineCount, index => editor.document.lineAt(index).text, element.lineIndex);
};

/**
 * The line below the last one of an element (a record's keywords, a field or a constant), on any
 * source: findElementInsertionPoint for one that isn't in an editor.
 * @param lineCount - The source's number of lines
 * @param lineText - Gives the text of a line
 * @param elementLineIndex - The element's own line
 */
export function findElementEnd(lineCount: number, lineText: (index: number) => string, elementLineIndex: number): number {

    // Look for the last line that belongs to the field/constant
    // Skip commented lines
    let insertionPoint = elementLineIndex + 1;
    
    while (insertionPoint < lineCount) {
        const line = lineText(insertionPoint);

        // Skip commented lines (column 7 = '*', regardless of column 6 being 'A' or blank)
        if (line.length > 6 && line.charAt(6) === '*') {
            insertionPoint++;
            continue;
        };
        // If the line is a new record, breaks
        if (line.charAt(16) === 'R') {
            break;
        }
        // If the line has a new field, breaks
        if (getNameArea(line) !== '') {
            break;
        };
        // If the line has a constant, breaks
        if (line.charAt(40) !== ' ' && line.charAt(43) !== ' ') {
            break;
        };

        insertionPoint++;
    };
    
    return insertionPoint;
};

/**
 * Finds the insertion point after a DDS record for adding attributes (must be the first line after the
 * record declaration)
 * @param editor - The active text editor
 * @param element - The DDS element
 * @returns Line index for insertion or -1 if not found
 */
export function findElementInsertionPointRecordFirstLine(editor: vscode.TextEditor, element: { lineIndex: number }): number {
    const elementLineIndex = element.lineIndex;
    
    // Look for the line after the element definition
    // Skip any existing attribute lines
    let insertionPoint = elementLineIndex + 1;
    
    // Skip existing attribute lines (lines that start with "     A" and have attributes)
    while (insertionPoint < editor.document.lineCount) {
        const line = editor.document.lineAt(insertionPoint).text;
        if (line.length > 6 && line.charAt(6) === '*') {
            insertionPoint ++;
            continue;
        };
        if (line.trim().startsWith('A ')) {
            break;
        };
        insertionPoint++;
    };

    return insertionPoint;
};

/**
 * Finds the insertion point in DDS file for adding attributes at file level
 * @param editor - The active text editor
 * @returns Line index for insertion or -1 if not found
 */
export function findElementInsertionPointFileFirstLine(editor: vscode.TextEditor): number {
    const elementLineIndex = 0;

    let insertionPoint = elementLineIndex;

    // Skip existing attribute lines (lines that start with "     A" and have attributes)
    while (insertionPoint < editor.document.lineCount) {
        const line = editor.document.lineAt(insertionPoint).text;
        if (line.length > 6 && line.charAt(6) === '*') {
            insertionPoint ++;
            continue;
        };
        if (line.trim().startsWith('A ')) {
            break;
        };
        insertionPoint++;
    };

    return insertionPoint;
};

/**
 * Finds the last physical line a keyword area starting at `startLine` continues onto, by following
 * its trailing continuation character(s), '-' or '+' — the same rule the parser itself uses (see
 * extractAttributes in dspf-edit.parser.ts). Pass the result as removeKeywordTextFromLines's `lastLineIndex` so it can
 * see (and, once a keyword is removed, re-flow) the whole keyword area rather than just its own
 * first line.
 * @param document - The text document
 * @param startLine - The keyword area's first line
 */
export function findKeywordContinuationEndLine(document: vscode.TextDocument, startLine: number): number {
    let endLine = startLine;
    while (endLine < document.lineCount - 1) {
        const part = getKeywordArea(document.lineAt(endLine).text);
        if (!getContinuationChar(part)) {
            break;
        };
        endLine++;
    };
    return endLine;
};

/**
 * Removes one keyword's own text (e.g. "COLOR(RED)") from the DDS keyword area (columns 45-80) of
 * the line(s) it occupies. Handles two things a naive "delete the whole line range" approach gets
 * wrong: the range may span more than one physical line via a trailing continuation hyphen (e.g.
 * "EDTCDE(3) DSPATR(HI) COLOR(RED) DSP-" continuing onto "ATR(RI)" below), and those line(s) may be
 * shared with sibling keywords that must survive. Reconstructs the joined logical keyword text
 * across the range, removes `value` from it, and re-paginates whatever remains back across the same
 * starting line(s) — re-inserting a continuation hyphen only where content still doesn't fit on one
 * line, and deleting any line(s) left over once the remainder needs fewer lines than before.
 * @param editor - The active text editor
 * @param lineIndex - The keyword's own first line
 * @param lastLineIndex - The keyword's own last line (equal to lineIndex when it doesn't continue)
 * @param value - The keyword's own text, exactly as parsed (e.g. "COLOR(RED)")
 * @param preserveFirstLine - True when `lineIndex` is a field/constant's own definition line (whose
 * columns 1-44 must survive even when nothing else is left in its keyword area) rather than a
 * standalone attribute line (which can be deleted outright in that case)
 */
export async function removeKeywordTextFromLines(
    editor: vscode.TextEditor,
    lineIndex: number,
    lastLineIndex: number,
    value: string,
    preserveFirstLine: boolean = false
): Promise<boolean> {
    return rewriteKeywordArea(editor, lineIndex, lastLineIndex, preserveFirstLine, joined => {
        let start = joined.indexOf(value);
        if (start === -1) {
            vscode.window.showErrorMessage(`Could not locate the attribute's text on its source line(s).`);
            return null;
        };
        let end = start + value.length;
        if (joined[start - 1] === ' ') {
            start -= 1;
        } else if (joined[end] === ' ') {
            end += 1;
        };
        return (joined.slice(0, start) + joined.slice(end)).replace(/\s+$/, '');
    });
};

/**
 * Replaces one keyword's own text with another (e.g. "DSPATR(UL HI)" with "DSPATR(UL)") in the DDS
 * keyword area of the line(s) it occupies, with the same continuation-aware, sibling-preserving
 * re-pagination as removeKeywordTextFromLines.
 * @param editor - The active text editor
 * @param lineIndex - The keyword's own first line
 * @param lastLineIndex - The keyword's own last line (equal to lineIndex when it doesn't continue)
 * @param value - The keyword's own text, exactly as parsed
 * @param newValue - The text to put in its place
 */
export async function replaceKeywordTextInLines(
    editor: vscode.TextEditor,
    lineIndex: number,
    lastLineIndex: number,
    value: string,
    newValue: string
): Promise<boolean> {
    return rewriteKeywordArea(editor, lineIndex, lastLineIndex, true, joined => {
        const start = joined.indexOf(value);
        if (start === -1) {
            vscode.window.showErrorMessage(`Could not locate the attribute's text on its source line(s).`);
            return null;
        };
        return joined.slice(0, start) + newValue + joined.slice(start + value.length);
    });
};

/**
 * Removes every match of any of `patterns` (e.g. EDTCDE()/EDTWRD()/EDTMSK() at once) from the DDS
 * keyword area of the line(s) it occupies, with the same continuation-aware, sibling-preserving
 * re-pagination as removeKeywordTextFromLines — used where several *kinds* of keyword need removing
 * together rather than one specific keyword's exact text.
 * @param editor - The active text editor
 * @param lineIndex - The keyword area's first line
 * @param lastLineIndex - The keyword area's last line (equal to lineIndex when it doesn't continue)
 * @param patterns - Regexes to remove (each applied with a global flag's worth of repeats via `replace`)
 * @param preserveFirstLine - See removeKeywordTextFromLines
 */
export async function removeKeywordPatternsFromLines(
    editor: vscode.TextEditor,
    lineIndex: number,
    lastLineIndex: number,
    patterns: RegExp[],
    preserveFirstLine: boolean = false
): Promise<boolean> {
    return rewriteKeywordArea(editor, lineIndex, lastLineIndex, preserveFirstLine, joined => {
        let result = joined;
        for (const pattern of patterns) {
            result = result.replace(pattern, '');
        };
        return result.replace(/\s{2,}/g, ' ').trim();
    });
};

/**
 * Shared plumbing for removeKeywordTextFromLines/removeKeywordPatternsFromLines: reconstructs the
 * joined logical keyword text across `[lineIndex, lastLineIndex]` (stripping each line's continuation
 * character, '-' or '+', matching how the parser itself reconstructs a continued value), hands it to
 * `computeRemaining`, and re-paginates whatever comes back across the same starting line(s) —
 * re-inserting a continuation hyphen only where content still doesn't fit on one line, and deleting
 * any line(s) left over once the remainder needs fewer lines than before.
 * @param computeRemaining - Returns the new joined keyword text, or null to abort (already reported
 * to the user) when it couldn't find what it was looking for
 */
async function rewriteKeywordArea(
    editor: vscode.TextEditor,
    lineIndex: number,
    lastLineIndex: number,
    preserveFirstLine: boolean,
    computeRemaining: (joined: string) => string | null
): Promise<boolean> {
    const document = editor.document;
    const uri = document.uri;

    const lineCount = lastLineIndex - lineIndex + 1;
    const rawParts: string[] = [];
    for (let i = lineIndex; i <= lastLineIndex; i++) {
        rawParts.push(getKeywordArea(document.lineAt(i).text));
    };

    const joined = joinContinuedKeywordParts(rawParts);
    const remaining = computeRemaining(joined);
    if (remaining === null) {
        return false;
    };

    const workspaceEdit = new vscode.WorkspaceEdit();

    if (remaining.trim().length === 0) {
        if (preserveFirstLine) {
            const line = document.lineAt(lineIndex);
            workspaceEdit.replace(uri, line.range, getSpecArea(line.text).replace(/\s+$/, ''));
            if (lastLineIndex > lineIndex) {
                deleteLineRange(workspaceEdit, document, uri, lineIndex + 1, lastLineIndex);
            };
        } else {
            deleteLineRange(workspaceEdit, document, uri, lineIndex, lastLineIndex);
        };
        return applyWorkspaceEdit(workspaceEdit, 'delete the attribute');
    };

    const chunks = paginateKeywordText(remaining);

    // Each line keeps its own columns 1-44: the first one carries the indicators, its
    // continuation lines carry none.
    for (let i = 0; i < Math.min(chunks.length, lineCount); i++) {
        const prefix = padToKeywordArea(getSpecArea(document.lineAt(lineIndex + i).text));
        const newText = (prefix + chunks[i]).replace(/\s+$/, '');
        workspaceEdit.replace(uri, document.lineAt(lineIndex + i).range, newText);
    };

    if (chunks.length < lineCount) {
        deleteLineRange(workspaceEdit, document, uri, lineIndex + chunks.length, lastLineIndex);
    } else if (chunks.length > lineCount) {
        // Grown (a replacement longer than what it replaced): the extra continuation lines go in
        // right below the last one, never over whatever line follows it.
        const extra = chunks.slice(lineCount).map(chunk => (KEYWORD_LINE_PREFIX + chunk).replace(/\s+$/, ''));
        workspaceEdit.insert(uri, document.lineAt(lastLineIndex).range.end, extra.map(line => '\n' + line).join(''));
    };

    return applyWorkspaceEdit(workspaceEdit, 'delete the attribute');
};

/**
 * Splits keyword text into the parts that go in positions 45-80 of consecutive lines: up to 35
 * characters per continued line (leaving room for a trailing '-'), and up to 36 on the final line.
 * A line is cut right after a blank when it has one, so that names aren't split in two; a '-'
 * continuation keeps that blank, as it keeps everything before it.
 * @param text - The keyword area's whole text, e.g. "RTNCSRLOC(&CSRRCD &CSRFLD &CSRPOS)"
 */
export function paginateKeywordText(text: string): string[] {
    const chunks: string[] = [];
    let rest = text;
    while (rest.length > 36) {
        const blank = rest.lastIndexOf(' ', 34);
        const cut = blank > 0 ? blank + 1 : 35;
        chunks.push(rest.substring(0, cut) + '-');
        rest = rest.substring(cut);
    };
    chunks.push(rest);
    return chunks;
};

/**
 * Inserts an unconditioned keyword on line(s) of its own at `insertionPoint`, continued with '-'
 * when it doesn't fit in positions 45-80.
 * @param editor - The active text editor
 * @param insertionPoint - The line it goes in at (see findElementInsertionPoint)
 * @param keywordText - The keyword, e.g. "RTNCSRLOC(&CSRRCD &CSRFLD)"
 */
export async function insertKeywordLines(editor: vscode.TextEditor, insertionPoint: number, keywordText: string): Promise<boolean> {
    const lines = paginateKeywordText(keywordText).map(chunk => KEYWORD_LINE_PREFIX + chunk).join('\n');
    const workspaceEdit = new vscode.WorkspaceEdit();
    const atEnd = insertionPoint >= editor.document.lineCount;
    workspaceEdit.insert(editor.document.uri, new vscode.Position(insertionPoint, 0), atEnd ? `\n${lines}` : `${lines}\n`);
    return applyWorkspaceEdit(workspaceEdit, `add ${keywordText}`);
};

/** Deletes a contiguous range of whole lines (inclusive), handling end-of-document edge cases. */
function deleteLineRange(
    workspaceEdit: vscode.WorkspaceEdit,
    document: vscode.TextDocument,
    uri: vscode.Uri,
    startLine: number,
    endLine: number
): void {
    const docLength = document.getText().length;
    let startOffset: number;
    let endOffset: number;

    if (endLine === document.lineCount - 1) {
        if (startLine === 0) {
            startOffset = 0;
            endOffset = docLength;
        } else {
            startOffset = document.offsetAt(document.lineAt(startLine - 1).range.end);
            endOffset = docLength;
        };
    } else {
        startOffset = document.offsetAt(new vscode.Position(startLine, 0));
        endOffset = document.offsetAt(document.lineAt(endLine).rangeIncludingLineBreak.end);
    };

    workspaceEdit.delete(uri, new vscode.Range(document.positionAt(startOffset), document.positionAt(endOffset)));
};

/**
 * Parses indicators from a DDS line at positions 8-10, 11-13, 14-16.
 * @param lineText - The DDS line text
 * @returns Array of indicator codes found
 */
export function parseIndicatorsFromLine(lineText: string): string[] {
    const indicators: string[] = [];

    // Check positions 8-10, 11-13, 14-16 (0-based: 7-9, 10-12, 13-15) — column 7 (0-based 6) is
    // the condition marker (blank/'A'/'O'), not part of any indicator slot; see
    // dspf-edit.add-indicators.ts's setIndicatorsOnLine/createIndicatorContinuationLine, which
    // write indicators at this same offset.
    const positions = [7, 10, 13];

    for (const pos of positions) {
        if (lineText.length > pos + 2) {
            const indicator = lineText.substring(pos, pos + 3).trim();
            if (indicator && /^N?[0-9]{1,2}$/.test(indicator)) {
                indicators.push(indicator);
            };
        };
    };

    return indicators;
};

/**
 * The line where a new field or constant goes in a record: right after the record's last line.
 * @param recordName - The record to add to
 * @returns The line index to insert at, or 0 when the record isn't found
 */
export function findRecordEndInsertionPoint(recordName: string): number {
    const record = findRecord(recordName);
    if (!record) {
        return 0;
    };
    return record.endIndex + 1;
};
