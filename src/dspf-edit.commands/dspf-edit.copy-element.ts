/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.commands/dspf-edit.copy-element.ts
*/

// The steps "Copy field" and "Copy constant" share: checking the selected element, choosing the
// target record, choosing where the copy goes (same place, a row and column, or next to another
// element), and inserting the new lines at the end of the target record.

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { fieldsPerRecords, findRecord, getPositionBounds } from '../dspf-edit.model/dspf-edit.model';
import { validateNumericRange } from '../dspf-edit.utils/dspf-edit.input-validation';
import { findRecordEndInsertionPoint } from '../dspf-edit.utils/dspf-edit.source-lines';
import { insertHiddenField, usageOfLine } from './dspf-edit.hidden-fields';

/** What is being copied, as it reads in messages ("Only fields can be copied", ...). */
export type CopyKind = 'field' | 'constant';

/** Where the copy goes on the screen. */
export interface CopyPosition {
    row: number;
    column: number;
};

/** The position and width of the element being copied. */
export interface CopySource {
    row: number;
    col: number;
    length: number;
};

/** A field or constant already in the target record. */
interface ExistingElementInfo {
    name: string;
    text: string;
    row: number;
    column: number;
    width: number;
    lineIndex: number;
    type: 'field' | 'constant';
};

/** Result of checking the selected node. */
interface ValidationResult {
    isValid: boolean;
    errorMessage?: string;
};

// CHECKING THE SOURCE

/**
 * Checks that the selected node is an element of the kind being copied.
 * @param node - The DDS node selected in the tree
 * @param kind - What is being copied
 * @returns Validation result with an error message when not valid
 */
export function validateNodeForCopy(node: DdsNode, kind: CopyKind): ValidationResult {
    if (!node?.ddsElement) {
        return {
            isValid: false,
            errorMessage: "Invalid node selected. Please select a valid DDS element."
        };
    };

    if (node.ddsElement.kind !== kind) {
        return {
            isValid: false,
            errorMessage: `Only ${kind}s can be copied. Please select a ${kind} element.`
        };
    };

    return { isValid: true };
};

/**
 * Finds the record whose lines include the given line.
 * @param lineIndex - Line index where the element is defined
 * @returns Record name or null if not found
 */
export function findRecordContainingLine(lineIndex: number): string | null {
    for (const record of fieldsPerRecords) {
        if (lineIndex >= record.startIndex && lineIndex <= record.endIndex) {
            return record.record;
        };
    };
    return null;
};

// CHOOSING THE TARGET

/**
 * Asks for the record to copy to, with the source record first in the list.
 * @param sourceRecord - Name of the source record
 * @param placeHolder - The quick pick's placeholder text
 * @returns Selected target record name or null if cancelled
 */
export async function promptForTargetRecord(sourceRecord: string, placeHolder: string): Promise<string | null> {
    // Get all available records from the global state
    const availableRecords = fieldsPerRecords.map(r => r.record);

    if (availableRecords.length === 0) {
        vscode.window.showErrorMessage('No records found in the current file.');
        return null;
    };

    // Put source record first, keep the rest in their original order
    const recordOptions = [
        {
            label: sourceRecord,
            description: '(Source record)',
            detail: 'Copy to same record',
            value: sourceRecord
        },
        ...availableRecords
            .filter(record => record !== sourceRecord)
            .map(record => ({
                label: record,
                description: '',
                detail: `Copy to different record: ${record}`,
                value: record
        }))
    ];

    const selection = await vscode.window.showQuickPick(recordOptions, {
        title: 'Select target record',
        placeHolder,
        canPickMany: false,
        ignoreFocusOut: true
    });

    return selection ? selection.value : null;
};

/**
 * Asks where the copy goes:
 * 1. Same position as the source (when it is free in the target record)
 * 2. Absolute position (the user enters row and column)
 * 3. Relative to an existing element
 *
 * @param kind - What is being copied
 * @param source - Position and width of the source element
 * @param targetRecord - Name of the target record
 * @param displayName - Name shown in the row/column prompts
 * @param title - Title of the positioning method quick pick
 * @returns Target position or null if cancelled
 */
export async function collectTargetPosition(kind: CopyKind, source: CopySource, targetRecord: string, displayName: string, title: string): Promise<CopyPosition | null> {
    // Ask for positioning method
    const positioningType = await vscode.window.showQuickPick(
        [
            {
                label: "Same position as source",
                description: `Row: ${source.row}, Column: ${source.col}`,
                value: "same"
            },
            {
                label: "Absolute position",
                description: "Enter specific row and column",
                value: "absolute"
            },
            {
                label: "Relative to existing element",
                description: "Position relative to an existing field or constant",
                value: "relative"
            }
        ],
        {
            title,
            placeHolder: "Select positioning method"
        }
    );

    if (!positioningType) {
        return null;
    };

    switch (positioningType.value) {
        case "same":
            // Verify the position fits the target record's screen area and is free
            if (!isWithinBounds(targetRecord, source.row, source.col, source.length)) {
                vscode.window.showWarningMessage('Source position is outside the screen area of the target record. Please choose a different position.');
                return await collectTargetPosition(kind, source, targetRecord, displayName, title);
            };
            if (isPositionAvailable(targetRecord, source.row, source.col, source.length)) {
                return { row: source.row, column: source.col };
            } else {
                vscode.window.showWarningMessage('Source position is occupied in target record. Please choose a different position.');
                return await collectTargetPosition(kind, source, targetRecord, displayName, title);
            };

        case "absolute":
            return await getAbsolutePosition(kind, displayName, targetRecord);

        case "relative":
            return await getRelativePosition(kind, targetRecord, source.length);

        default:
            return null;
    };
};

/**
 * Asks for a row and a column, within the target record's screen area (a window's own area for
 * a window record; below the subfile header for a subfile record).
 * @param kind - What is being copied
 * @param displayName - Name shown in the prompts' titles
 * @param targetRecord - Name of the target record
 * @returns Absolute position or null if cancelled
 */
async function getAbsolutePosition(kind: CopyKind, displayName: string, targetRecord: string): Promise<CopyPosition | null> {
    const { minRow, maxRows, maxCols } = getPositionBounds(targetRecord);

    // Get row position
    const row = await vscode.window.showInputBox({
        title: `Position for ${kind} '${displayName}' - Row`,
        prompt: minRow > 1
            ? `Enter row position (${minRow}-${maxRows}) — rows above ${minRow} are occupied by the subfile header`
            : `Enter row position (1-${maxRows})`,
        placeHolder: "10",
        validateInput: (value) => validateNumericRange(value, minRow, maxRows, "Row")
    });
    if (!row) {
        return null;
    };

    // Get column position
    const column = await vscode.window.showInputBox({
        title: `Position for ${kind} '${displayName}' - Column`,
        prompt: `Enter column position (1-${maxCols})`,
        placeHolder: "20",
        validateInput: (value) => validateNumericRange(value, 1, maxCols, "Column")
    });
    if (!column) {
        return null;
    };

    return {
        row: Number(row),
        column: Number(column)
    };
};

/**
 * Asks for an existing element of the target record and a side of it (above, below, to the
 * right), and places the copy there.
 * @param kind - What is being copied
 * @param targetRecord - Name of the target record
 * @param length - Width of the element being placed
 * @returns Relative position or null if cancelled or off the screen
 */
async function getRelativePosition(kind: CopyKind, targetRecord: string, length: number): Promise<CopyPosition | null> {
    // Get existing elements in the target record
    const existingElements = getExistingElementsInRecord(targetRecord);

    if (existingElements.length === 0) {
        vscode.window.showInformationMessage("No existing fields or constants found in target record. Using absolute positioning.");
        return await getAbsolutePosition(kind, kind, targetRecord);
    };

    // Show elements for selection
    const selectedElement = await vscode.window.showQuickPick(
        existingElements.map(element => ({
            label: `${element.name} (${element.type})`,
            description: `Row: ${element.row}, Col: ${element.column}, Width: ${element.width}`,
            detail: `Line: ${element.lineIndex + 1}`,
            element: element
        })),
        {
            title: "Select reference element",
            placeHolder: "Choose the field or constant to position relative to"
        }
    );

    if (!selectedElement) {
        return null;
    };

    // Ask for relative position
    const relativePosition = await vscode.window.showQuickPick(
        [
            {
                label: "Above",
                description: "Position above the selected element",
                value: "above"
            },
            {
                label: "Below",
                description: "Position below the selected element",
                value: "below"
            },
            {
                label: "To the right",
                description: "Position to the right of the selected element",
                value: "right"
            }
        ],
        {
            title: "Relative position",
            placeHolder: `Where should the ${kind} be positioned?`
        }
    );

    if (!relativePosition) {
        return null;
    };

    // Calculate new position based on reference element
    const referenceElement = selectedElement.element;
    let newRow: number;
    let newColumn: number;

    switch (relativePosition.value) {
        case "above":
            newRow = referenceElement.row - 1;
            newColumn = referenceElement.column;
            break;
        case "below":
            newRow = referenceElement.row + 1;
            newColumn = referenceElement.column;
            break;
        case "right":
            newRow = referenceElement.row;
            newColumn = referenceElement.column + referenceElement.width + 1;
            break;
        default:
            return null;
    };

    // Validate position bounds
    const { minRow, maxRows, maxCols } = getPositionBounds(targetRecord);
    if (newRow < minRow || newRow > maxRows) {
        vscode.window.showErrorMessage(
            minRow > 1
                ? `Invalid row position: ${newRow}. It's occupied by the subfile header. Must be between ${minRow} and ${maxRows}.`
                : `Invalid row position: ${newRow}. Must be between 1 and ${maxRows}.`
        );
        return null;
    };

    if (newColumn < 1 || newColumn + length - 1 > maxCols) {
        const kindLabel = kind.charAt(0).toUpperCase() + kind.slice(1);
        vscode.window.showErrorMessage(`Invalid column position: ${newColumn}. ${kindLabel} would extend beyond screen width (maximum column ${maxCols}).`);
        return null;
    };

    return {
        row: newRow,
        column: newColumn
    };
};

/**
 * Whether an element of the given width at this row and column fits the record's screen area (a
 * window's own area for a window record; below the subfile header for a subfile record).
 */
function isWithinBounds(recordName: string, row: number, col: number, length: number): boolean {
    const { minRow, maxRows, maxCols } = getPositionBounds(recordName);
    return row >= minRow && row <= maxRows && col >= 1 && col + length - 1 <= maxCols;
};

/**
 * Whether a position is free: no existing field or constant of the record overlaps it.
 * @param recordName - Name of the record to check
 * @param row - Row position to check
 * @param col - Column position to check
 * @param length - Width of the element to place
 */
export function isPositionAvailable(recordName: string, row: number, col: number, length: number): boolean {
    const existingElements = getExistingElementsInRecord(recordName);

    // Check if any existing element overlaps with the proposed position
    for (const element of existingElements) {
        if (element.row === row) {
            // Same row - check for column overlap
            const elementEndCol = element.column + element.width - 1;
            const newEndCol = col + length - 1;

            // Check for overlap
            if ((col >= element.column && col <= elementEndCol) ||
                (newEndCol >= element.column && newEndCol <= elementEndCol) ||
                (col <= element.column && newEndCol >= elementEndCol)) {
                return false;
            };
        };
    };

    return true;
};

/**
 * The fields and constants of a record that are on the screen, sorted by row and then column.
 * Hidden fields (they have no position) are left out.
 * @param recordName - Name of the record
 */
function getExistingElementsInRecord(recordName: string): ExistingElementInfo[] {
    const record = findRecord(recordName);
    if (!record) {
        return [];
    };

    const elements: ExistingElementInfo[] = [];

    for (const field of record.fields) {
        if (field.row > 0 && field.col > 0) {
            elements.push({
                name: field.name,
                text: field.name,
                row: field.row,
                column: field.col,
                width: field.length,
                lineIndex: field.lineIndex,
                type: 'field'
            });
        };
    };

    for (const constant of record.constants) {
        elements.push({
            name: constant.name || 'Constant',
            text: constant.name || 'Constant',
            row: constant.row,
            column: constant.col,
            width: constant.length,
            lineIndex: constant.lineIndex,
            type: 'constant'
        });
    };

    // Sort by row first, then column
    elements.sort((a, b) => {
        if (a.row !== b.row) {
            return a.row - b.row;
        };
        return a.column - b.column;
    });

    return elements;
};

// INSERTING THE COPY

/**
 * Inserts the copy's lines at the end of the target record, in one edit.
 * @param editor - The VS Code text editor instance
 * @param kind - What is being copied
 * @param targetRecord - Name of the target record
 * @param lines - The DDS source lines to insert
 */
export async function insertCopiedLines(editor: vscode.TextEditor, kind: CopyKind, targetRecord: string, lines: string[]): Promise<void> {
    // A hidden field goes with the other hidden fields, at the top of the record.
    if (kind === 'field' && lines.length > 0 && usageOfLine(lines[0]) === 'H') {
        if (!(await insertHiddenField(editor, targetRecord, lines.join('\n')))) {
            throw new Error(`Failed to insert copied ${kind} into the document.`);
        };
        return;
    };

    const workspaceEdit = new vscode.WorkspaceEdit();
    const uri = editor.document.uri;

    // Find insertion point in target record
    const insertLineIndex = findRecordEndInsertionPoint(targetRecord);

    // Build full block text with line breaks
    let blockText = lines.join('\n');

    // Ensure final newline if we're not at end of file
    if (insertLineIndex < editor.document.lineCount) {
        blockText += '\n';
    };

    // Create the insertion position
    const insertPosition = new vscode.Position(insertLineIndex, 0);

    // Insert newline if we're at the end of the document
    if (insertPosition.line >= editor.document.lineCount) {
        workspaceEdit.insert(uri, insertPosition, '\n');
    };

    // Insert the block at once
    workspaceEdit.insert(uri, insertPosition, blockText);

    const success = await vscode.workspace.applyEdit(workspaceEdit);
    if (!success) {
        throw new Error(`Failed to insert copied ${kind} into the document.`);
    };
};
