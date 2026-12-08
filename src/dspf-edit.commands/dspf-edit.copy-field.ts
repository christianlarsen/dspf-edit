/*
    Christian Larsen, 2025
    "Display file DDS edit"
    dspf-edit.copy-field.ts
*/

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { FieldInfo, DdsField, fieldExistsInRecord } from '../dspf-edit.model/dspf-edit.model';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { DDS_COL, replaceAt, formatPositionNumber } from '../dspf-edit.utils/dspf-edit.dds-line';
import { FIELD_COPY, CopyPosition, validateNodeForCopy, findRecordContainingLine, promptForTargetRecord, collectTargetPosition, isPositionAvailable, insertCopiedLines } from './dspf-edit.copy-element';

/**
 * Interface for field copy configuration
 * Contains all necessary information to copy a field from source to target
 */
interface CopyFieldConfig {
    sourceField: FieldInfo;
    sourceRecord: string;
    targetRecord: string;
    newName: string;
    targetPosition: CopyPosition | null;
};

/**
 * Constants for field copying operations
 * Defines column positions and limits for DDS field formatting
 */
const COPY_CONSTANTS = {
    MAX_NAME_LENGTH: 10
} as const;

// COMMAND REGISTRATION

/**
 * Registers the copy field command for the VS Code extension
 * 
 * This function sets up the command handler that will be called when users
 * invoke the copy field command from the tree view context menu or command palette.
 * 
 * @param context - The VS Code extension context for registering commands and subscriptions
 */
export function copyField(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.copy-field", async (node: DdsNode) => {
            await handleCopyFieldCommand(node);
        })
    );
};

// COMMAND HANDLER

/**
 * Main command handler for copying DDS fields
 * 
 * This function orchestrates the entire field copying process:
 * 1. Validates the selected node
 * 2. Collects configuration from the user
 * 3. Generates the copied field lines
 * 4. Inserts the field into the target record
 * 
 * @param node - The selected DDS node from the tree view
 */
async function handleCopyFieldCommand(node: DdsNode): Promise<void> {
    try {
        // Check for editor and document
        const { editor, document } = checkForEditorAndDocument();
        if (!document || !editor) {
            return;
        };

        // Validate the selected node
        const validationResult = validateNodeForCopy(node, FIELD_COPY);
        if (!validationResult.isValid) {
            vscode.window.showWarningMessage(validationResult.errorMessage!);
            return;
        };

        // Ensure we're working with a field
        if (node.ddsElement.kind !== "field") {
            vscode.window.showWarningMessage("Only fields can be copied.");
            return;
        };
        
        // Convert the DDS element to internal FieldInfo format
        const sourceElement = toFieldInfo(node.ddsElement as DdsField);
                
        // Find the record containing the source field
        const sourceRecord = findRecordContainingLine(sourceElement.lineIndex);
        if (!sourceRecord) {
            vscode.window.showErrorMessage(`Could not determine source record for field '${sourceElement.name}'.`);
            return;
        };

        // Check if the field is hidden (no screen position)
        const isHidden = isFieldHidden(node.ddsElement as DdsField);

        // Collect copy configuration from user
        const copyConfig = await collectCopyConfiguration(editor, sourceElement, sourceRecord, isHidden);
        if (!copyConfig) {
            return; // User cancelled
        };

        // Generate the copied field lines (including all attributes and indicators)
        const copiedFieldLines = await generateCopiedFieldLines(editor, copyConfig, isHidden);

        // Insert the copied field into the target record
        await insertCopiedLines(editor, FIELD_COPY, copyConfig.targetRecord, copiedFieldLines);
        await vscode.commands.executeCommand('cursorRight');
        await vscode.commands.executeCommand('cursorLeft');

        // Show success message
        const positionInfo = isHidden ? "(hidden field)" : `at position ${copyConfig.targetPosition!.row}, ${copyConfig.targetPosition!.column}`;
        vscode.window.showInformationMessage(
            `Field '${copyConfig.sourceField.name}' successfully copied to '${copyConfig.newName}' in record '${copyConfig.targetRecord}' ${positionInfo}.`
        );

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        vscode.window.showErrorMessage(`Failed to copy field: ${errorMessage}`);
        console.error('Error in copyField command:', error);
    };
};

/**
 * Copies a field to a new position within the same record, triggered by the preview's "Copy"
 * placement mode (select a field → Actions → Copy → click a spot in the preview) rather than the
 * tree's interactive command. Skips every prompt the tree version shows — target record is always
 * the field's own record; the new name is auto-generated as FIELD/FIELD2/FIELD3...; the position
 * is whatever was clicked — so the whole action completes in one click, while still keeping every
 * attribute/color/indicator the source field carries (via the same `generateCopiedFieldLines` the
 * tree command uses).
 * @param editor - The active text editor
 * @param sourceNode - The DDS node for the field being copied
 * @param targetRecord - The record to copy into (always the source field's own record)
 * @param targetRow - Row to place the copy at (already validated against the record's screen area)
 * @param targetCol - Column to place the copy at
 */
export async function copyFieldToPosition(
    editor: vscode.TextEditor,
    sourceNode: DdsNode,
    targetRecord: string,
    targetRow: number,
    targetCol: number
): Promise<void> {
    if (sourceNode.ddsElement.kind !== 'field') {
        return;
    };
    const sourceField = toFieldInfo(sourceNode.ddsElement as DdsField);

    if (!isPositionAvailable(FIELD_COPY, targetRecord, targetRow, targetCol, sourceField.length)) {
        vscode.window.showWarningMessage('That position is already occupied in this record.');
        return;
    };

    const newName = generateSequentialFieldName(targetRecord);
    const copyConfig: CopyFieldConfig = {
        sourceField,
        sourceRecord: targetRecord,
        targetRecord,
        newName,
        targetPosition: { row: targetRow, column: targetCol }
    };

    const copiedFieldLines = await generateCopiedFieldLines(editor, copyConfig, false);
    await insertCopiedLines(editor, FIELD_COPY, targetRecord, copiedFieldLines);
    await vscode.commands.executeCommand('cursorRight');
    await vscode.commands.executeCommand('cursorLeft');

    vscode.window.showInformationMessage(
        `Field '${sourceField.name}' copied as '${newName}' at position ${targetRow}, ${targetCol}.`
    );
};

/**
 * Generates the next available name in the FIELD/FIELD2/FIELD3... sequence for a record — the
 * fixed, no-prompt naming scheme used by the preview's one-click Copy (the tree's interactive
 * copy command instead prompts, suggesting the source field's own name as a starting point).
 * @param targetRecord - The record to check for name collisions
 */
function generateSequentialFieldName(targetRecord: string): string {
    if (!fieldExistsInRecord('FIELD', targetRecord)) {
        return 'FIELD';
    };
    let suffix = 2;
    while (fieldExistsInRecord(`FIELD${suffix}`, targetRecord)) {
        suffix++;
    };
    return `FIELD${suffix}`;
};

/**
 * Converts a parsed DDS field element into an internal FieldInfo structure
 * 
 * This function maps the properties from the raw `DdsField` (produced by the DDS parser)
 * into the normalized `FieldInfo` format used internally by the extension.
 * It handles optional properties and provides sensible defaults.
 * 
 * @param field - The DDS field element to convert
 * @returns A `FieldInfo` object containing the mapped properties
 */
function toFieldInfo(field: DdsField): FieldInfo {
    return {
        name: field.name,
        type: field.type,
        row: field.row ?? 0,
        col: field.column ?? 0,
        length: field.length ?? 1,
        attributes: field.attributes?.map(attr => ({
            value: attr.value,
            indicators: attr.indicators,
            lineIndex: attr.lineIndex,
            lastLineIndex: attr.lastLineIndex ?? attr.lineIndex
        })) ?? [],
        indicators: field.indicators,
        lineIndex: field.lineIndex,
        lastLineIndex: field.lineIndex 
    };
};

/**
 * Checks if a field is hidden based on the DDS field definition
 * 
 * Hidden fields are those that don't appear on the screen but are used
 * for data processing purposes.
 * 
 * @param field - The DDS field element to check
 * @returns True if field is hidden, false if it's visible on screen
 */
function isFieldHidden(field: DdsField): boolean {
    return field.hidden === true;
};

/**
 * Collects complete configuration for copying a field
 * 
 * This function guides the user through the process of configuring
 * how the field should be copied, including target record, new name,
 * and positioning (for visible fields).
 * 
 * @param editor - The VS Code text editor instance
 * @param sourceField - Information about the source field
 * @param sourceRecord - Name of the source record
 * @param isHidden - Whether the field is hidden (no screen position)
 * @returns Complete copy configuration or null if user cancelled
 */
async function collectCopyConfiguration(editor: vscode.TextEditor, sourceField: FieldInfo, sourceRecord: string, isHidden: boolean): Promise<CopyFieldConfig | null> {
    
    // Step 1: Ask for target record (default to same record)
    const targetRecord = await promptForTargetRecord(sourceRecord, `Choose record to copy field to.`);
    if (!targetRecord) {
        return null;
    };

    // Step 2: Get new field name
    const newName = await promptForCopiedFieldName(sourceField, targetRecord);
    if (!newName) {
        return null;
    };

    // Step 3: Get target position (only if field is not hidden)
    let targetPosition : CopyPosition | null = null;

    if (!isHidden) {
        targetPosition = await collectTargetPosition(FIELD_COPY, sourceField, targetRecord, newName,
            `Choose position for copied field '${newName}' in record '${targetRecord}'`);
        if (!targetPosition) {
            return null;
        };
    };

    return {
        sourceField,
        sourceRecord,
        targetRecord,
        newName,
        targetPosition
    };
};

/**
 * Prompts for the name of the copied field
 * 
 * Shows an input box with a suggested default name and validates
 * the input according to DDS field naming rules.
 * 
 * @param sourceField - Information about the source field
 * @param targetRecord - Name of the target record
 * @returns New field name or null if cancelled
 */
async function promptForCopiedFieldName(sourceField: FieldInfo, targetRecord: string): Promise<string | null> {
    // Suggest a default name (original name + copy suffix or increment)
    const defaultName = generateDefaultCopyName(sourceField.name, targetRecord);

    const newName = await vscode.window.showInputBox({
        title: `Copy field '${sourceField.name}' to record '${targetRecord}'`,
        prompt: "Enter the new field name (max 10 characters, no spaces, cannot start with number)",
        placeHolder: defaultName,
        value: defaultName,
        validateInput: (value: string) => validateCopiedFieldName(value, targetRecord)
    });

    return newName?.trim().toUpperCase() || null;
};

/**
 * Generates a default name for the copied field
 * 
 * Tries to create a unique name by:
 * 1. Using the original name if available
 * 2. Adding numeric suffixes (01, 02, etc.)
 * 3. Shortening the base name if needed
 * 4. Falling back to 'NEWFIELD' as last resort
 * 
 * @param originalName - The original field name
 * @param targetRecord - The target record name
 * @returns A suggested unique field name
 */
function generateDefaultCopyName(originalName: string, targetRecord: string): string {
    let baseName = originalName;
    let counter = 1;
    let suggestedName = baseName;

    // Try with original name first
    if (!fieldExistsInRecord(suggestedName, targetRecord)) {
        return suggestedName;
    };

    // Try with numeric suffix
    while (counter <= 99) {
        const suffix = counter.toString().padStart(2, '0');
        const nameWithoutSuffix = baseName.substring(0, Math.min(baseName.length, 8)); // Leave room for suffix
        suggestedName = `${nameWithoutSuffix}${suffix}`;
        
        if (suggestedName.length <= 10 && !fieldExistsInRecord(suggestedName, targetRecord)) {
            return suggestedName;
        };
        counter++;
    };

    // Fallback: try shortening the base name
    for (let i = baseName.length - 1; i >= 1; i--) {
        const shortName = baseName.substring(0, i);
        if (!fieldExistsInRecord(shortName, targetRecord)) {
            return shortName;
        };
    };

    return 'NEWFIELD';
};

/**
 * Validates the name for the copied field
 * 
 * Ensures the field name follows DDS naming conventions:
 * - Not empty
 * - Maximum 10 characters
 * - No spaces
 * - Cannot start with a number
 * - Only valid characters (letters, numbers, @, #, $, _, -)
 * - Must be unique in the target record
 * 
 * @param value - The field name to validate
 * @param targetRecord - The target record name
 * @returns Validation error message or null if valid
 */
function validateCopiedFieldName(value: string, targetRecord: string): string | null {
    const trimmedValue = value.trim();
    
    if (trimmedValue === '') {
        return "Field name cannot be empty.";
    };
    
    if (trimmedValue.length > COPY_CONSTANTS.MAX_NAME_LENGTH) {
        return `Field name must be ${COPY_CONSTANTS.MAX_NAME_LENGTH} characters or fewer.`;
    };
    
    if (/\s/.test(trimmedValue)) {
        return "Field name cannot contain spaces.";
    };
    
    if (/^\d/.test(trimmedValue)) {
        return "Field name cannot start with a number.";
    };
    
    if (!/^[A-Za-z@#$][A-Za-z0-9@#$_]*$/.test(trimmedValue)) {
        return "Field name can only contain letters, numbers, @, #, $, and _, and must start with a letter, @, #, or $.";
    };

    // Check if field already exists in target record
    if (fieldExistsInRecord(trimmedValue.toUpperCase(), targetRecord)) {
        return `Field '${trimmedValue.toUpperCase()}' already exists in record '${targetRecord}'.`;
    };
    
    return null;
};

/**
 * Generates the DDS lines for the copied field (including all attributes and indicators)
 * 
 * Creates all the DDS source lines needed for the copied field, including:
 * - Main field definition line
 * - Continuation lines for attributes
 * - Indicator specifications
 * 
 * @param editor - The VS Code text editor instance
 * @param config - Complete copy configuration
 * @param isHidden - Whether the field is hidden (no screen position)
 * @returns Array of DDS source lines for the copied field
 */
async function generateCopiedFieldLines(editor: vscode.TextEditor, config: CopyFieldConfig, isHidden: boolean): Promise<string[]> {
    const document = editor.document;
    const lines: string[] = [];

    // Get all lines for the source field (main line + continuation lines)
    const startLine = config.sourceField.lineIndex;
    let endLine = config.sourceField.lastLineIndex;
    
    // Add field attributes lines to determine the full range
    for (let i = 0; i < config.sourceField.attributes.length; i++) {
        if (config.sourceField.attributes[i].lastLineIndex > endLine) {
            endLine = config.sourceField.attributes[i].lastLineIndex;
        };
    };

    // Copy all lines from source field
    for (let lineIndex = startLine; lineIndex <= endLine; lineIndex++) {
        if (lineIndex >= document.lineCount) {
            break;
        };

        const originalLine = document.lineAt(lineIndex).text;
        let copiedLine = originalLine;

        // For the first line, update name and position
        if (lineIndex === startLine) {
            copiedLine = updateMainFieldLine(originalLine, config, isHidden);
        };
        // For continuation lines, just copy as-is (they contain attributes/indicators)
        
        lines.push(copiedLine);
    };

    return lines;
};

/**
 * Updates the main field line with new name and position
 * 
 * Modifies the DDS source line to use the new field name and position
 * while preserving all other field attributes.
 * 
 * @param originalLine - The original DDS source line
 * @param config - Complete copy configuration
 * @param isHidden - Whether the field is hidden (no screen position)
 * @returns Updated DDS source line
 */
function updateMainFieldLine(originalLine: string, config: CopyFieldConfig, isHidden: boolean): string {
    let line = originalLine.padEnd(80, ' ');

    // Update field name (columns 19-28, 0-based: 18-27)
    const paddedName = config.newName.padEnd(10, ' ');
    line = replaceAt(line, DDS_COL.NAME_START, paddedName);

    // Update position only for visible fields
    if (!isHidden && config.targetPosition) {
        // Update position (row at raw 38-41, column at raw 41-44, each 3 chars wide)
        line = replaceAt(line, DDS_COL.ROW_START, formatPositionNumber(config.targetPosition.row));
        line = replaceAt(line, DDS_COL.COL_START, formatPositionNumber(config.targetPosition.column));
    } else if (isHidden) {
        // For hidden fields, clear the position columns
        line = replaceAt(line, DDS_COL.ROW_START, '   ');
        line = replaceAt(line, DDS_COL.COL_START, '   ');
    };

    return line.trimEnd();
};
