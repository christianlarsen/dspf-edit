/*
    Christian Larsen, 2025
    "Display file DDS edit"
    dspf-edit.copy-constant.ts
*/

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { ConstantInfo, DdsConstant, AttributeWithIndicators } from '../dspf-edit.model/dspf-edit.model';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { menuPlacementRefusal } from './dspf-edit.menu-members';
import { DDS_COL, KEYWORD_LINE_PREFIX, positionLine } from '../dspf-edit.utils/dspf-edit.dds-line';
import { CONSTANT_COPY, CopyPosition, validateNodeForCopy, findRecordContainingLine, promptForTargetRecord, collectTargetPosition, isPositionAvailable, insertCopiedLines } from './dspf-edit.copy-element';

/**
 * Interface for constant copy configuration
 */
interface CopyConstantConfig {
    sourceConstant: ConstantInfo;
    sourceRecord: string;
    targetRecord: string;
    newName?: string; 
    targetPosition: CopyPosition;
};

// COMMAND REGISTRATION

/**
 * Registers the copy constant command for the VS Code extension
 * 
 * @param context The VS Code extension context for registering commands and subscriptions
 */
export function copyConstant(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.copy-constant", async (node: DdsNode) => {
            await handleCopyConstantCommand(node);
        })
    );
};

// COMMAND HANDLER

/**
 * Main command handler for copying DDS constants
 * 
 * @param node The selected DDS node from the tree view
 */
async function handleCopyConstantCommand(node: DdsNode): Promise<void> {
    try {
        // Check for editor and document
        const { editor, document } = checkForEditorAndDocument();
        if (!document || !editor) {
            return;
        };

        // Validate the selected node
        const validationResult = validateNodeForCopy(node, CONSTANT_COPY);
        if (!validationResult.isValid) {
            vscode.window.showWarningMessage(validationResult.errorMessage!);
            return;
        };

        if (node.ddsElement.kind !== "constant") {
            vscode.window.showWarningMessage("Only constants can be copied.");
            return;
        };
        
        const sourceElement = toConstantInfo(node.ddsElement as DdsConstant);
                
        // Find the source record
        const sourceRecord = findRecordContainingLine(sourceElement.lineIndex);
        if (!sourceRecord) {
            vscode.window.showErrorMessage(`Could not determine source record for constant '${sourceElement.name}'.`);
            return;
        };

        // Collect copy configuration from user
        const copyConfig = await collectCopyConfiguration(editor, sourceElement, sourceRecord);
        if (!copyConfig) {
            return; // User cancelled
        };

        // Generate the copied constant lines (including all attributes and indicators)
        const copiedConstantLines = await generateCopiedConstantLines(editor, copyConfig);

        // Insert the copied constant into the target record
        await insertCopiedLines(editor, CONSTANT_COPY, copyConfig.targetRecord, copiedConstantLines);
        await vscode.commands.executeCommand('cursorRight');
        await vscode.commands.executeCommand('cursorLeft');

        // Show success message
        vscode.window.showInformationMessage(
            `Constant successfully copied to record '${copyConfig.targetRecord}'.`
        );

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        vscode.window.showErrorMessage(`Failed to copy constant: ${errorMessage}`);
        console.error('Error in copyConstant command:', error);
    };
};

/**
 * Copies a constant to a new position within the same record, triggered by the preview's "Copy"
 * placement mode (select a constant → Actions → Copy → click a spot in the preview) rather than
 * the tree's interactive command. Skips every prompt the tree version shows — target record is
 * always the constant's own record, its text is kept unchanged, and the position is whatever was
 * clicked — so the whole action completes in one click, while still keeping every attribute/color/
 * indicator the source constant carries (via the same `generateCopiedConstantLines` the tree
 * command uses).
 * @param editor - The active text editor
 * @param sourceNode - The DDS node for the constant being copied
 * @param targetRecord - The record to copy into (always the source constant's own record)
 * @param targetRow - Row to place the copy at (already validated against the record's screen area)
 * @param targetCol - Column to place the copy at
 */
export async function copyConstantToPosition(
    editor: vscode.TextEditor,
    sourceNode: DdsNode,
    targetRecord: string,
    targetRow: number,
    targetCol: number
): Promise<void> {
    if (sourceNode.ddsElement.kind !== 'constant') {
        return;
    };
    const sourceConstant = toConstantInfo(sourceNode.ddsElement as DdsConstant);

    if (!isPositionAvailable(CONSTANT_COPY, targetRecord, targetRow, targetCol, sourceConstant.length)) {
        vscode.window.showWarningMessage('That position is already occupied in this record.');
        return;
    };

    const copyConfig: CopyConstantConfig = {
        sourceConstant,
        sourceRecord: targetRecord,
        targetRecord,
        newName: undefined,
        targetPosition: { row: targetRow, column: targetCol }
    };

    const copiedConstantLines = await generateCopiedConstantLines(editor, copyConfig);
    await insertCopiedLines(editor, CONSTANT_COPY, targetRecord, copiedConstantLines);
    await vscode.commands.executeCommand('cursorRight');
    await vscode.commands.executeCommand('cursorLeft');

    vscode.window.showInformationMessage(
        `Constant copied at position ${targetRow}, ${targetCol}.`
    );
};

/**
 * Converts a parsed DDS constant element into an internal ConstantInfo structure.
 * 
 * This function maps the properties from the raw `DdsConstant` (produced by the DDS parser)
 * into the normalized `ConstantInfo` format used internally by the extension.
 * 
 * @param constant The DDS constant element to convert
 * @returns A `ConstantInfo` object containing the mapped properties
 */
function toConstantInfo(constant: DdsConstant): ConstantInfo {
    return {
        name: constant.name,
        row: constant.row,
        col: constant.column,
        length: calculateConstantLength(constant),
        attributes: constant.attributes?.map(attr => ({
            value: attr.value,
            indicators: attr.indicators,
            lineIndex: attr.lineIndex,
            lastLineIndex: attr.lastLineIndex ?? attr.lineIndex
        })) ?? [],
        lineIndex: constant.lineIndex,
        lastLineIndex: constant.lineIndex 
    };
};

/**
 * Calculates the display length of a constant based on its text content
 * For DDS constants, this is typically the length of the displayed text
 * 
 * @param constant The DDS constant to calculate length for
 * @returns The display width of the constant
 */
function calculateConstantLength(constant: DdsConstant): number {
    // For constants, the length is the display width of the text content
    // The 'name' field in DdsConstant actually contains the display text
    return constant.name ? constant.name.length : 1;
};

/**
 * Collects complete configuration for copying a constant
 * 
 * @param editor The active VS Code text editor
 * @param sourceConstant The source constant to copy
 * @param sourceRecord The record containing the source constant
 * @returns The copy configuration or null if cancelled
 */
async function collectCopyConfiguration(editor: vscode.TextEditor, sourceConstant: ConstantInfo, sourceRecord: string): Promise<CopyConstantConfig | null> {
    
    // Step 1: Ask for target record (default to same record)
    const targetRecord = await promptForTargetRecord(sourceRecord, `Choose record to copy constant to (default: ${sourceRecord})`);
    if (!targetRecord) {
        return null;
    };

    // Step 2: Get constant content
    const newName = await promptForCopiedConstantContent(sourceConstant, targetRecord);
    if (newName === null) {
        return null; // User cancelled
    };

    // Step 3: Get target position
    const targetPosition = await collectTargetPosition(CONSTANT_COPY, sourceConstant, targetRecord, newName || 'constant',
        `Choose position for copied constant in record '${targetRecord}'`);
    if (!targetPosition) {
        return null;
    };

    // On a menu, nothing goes on the rows the created menu keeps for itself
    const menuRefusal = menuPlacementRefusal(editor.document, undefined, targetPosition.row, targetPosition.column);
    if (menuRefusal) {
        vscode.window.showWarningMessage(menuRefusal);
        return null;
    };

    return {
        sourceConstant,
        sourceRecord,
        targetRecord,
        newName: newName || undefined,
        targetPosition
    };
};

/**
 * Prompts for the content of the copied constant
 * 
 * @param sourceConstant The source constant information
 * @param targetRecord The target record name
 * @returns The new constant content or null if cancelled
 */
async function promptForCopiedConstantContent(sourceConstant: ConstantInfo, targetRecord: string): Promise<string | null> {
    
    // Remove the apostrophes
    const defaultName = sourceConstant.name.slice(1, -1);

    const newName = await vscode.window.showInputBox({
        title: `Copy constant to record '${targetRecord}'`,
        prompt: "Enter the new constant content or leave it without changes",
        placeHolder: defaultName,
        value: defaultName,
        validateInput: (value: string) => validateCopiedConstantName(value)
    });

    // Return null if user cancelled, empty string for unnamed constant
    return newName === undefined ? null : newName;
};

/**
 * Validates the name for the copied constant
 * 
 * @param value The constant name to validate
 * @returns Error message if invalid, null if valid
 */
function validateCopiedConstantName(value: string): string | null {
    
    // Empty is not valid
    if (value === '') {
        return null;
    };
    return null;
};

/**
 * Generates the DDS lines for the copied constant using model data
 * 
 * @param editor The active VS Code text editor
 * @param config The copy configuration
 * @returns Array of generated DDS lines
 */
async function generateCopiedConstantLines(editor: vscode.TextEditor, config: CopyConstantConfig): Promise<string[]> {
    const lines: string[] = [];

    // Generate the new constant content lines
    const newConstantValue = config.newName ? `'${config.newName}'` : `'${config.sourceConstant.name.slice(1, -1)}'`;
    const constantContentLines = generateConstantContentLines(config, newConstantValue);
    
    // Add the constant content lines
    lines.push(...constantContentLines);
    
    // Add attribute lines from the model
    for (const attribute of config.sourceConstant.attributes) {
        const attributeLines = await generateAttributeLines(editor, attribute, config.targetPosition);
        lines.push(...attributeLines);
    };

    return lines;
};

/**
 * Generates the content lines for the constant (main line + continuation lines if needed)
 * 
 * @param config The copy configuration
 * @param newConstantValue The new constant value to use
 * @returns Array of generated constant content lines
 */
function generateConstantContentLines(config: CopyConstantConfig, newConstantValue: string): string[] {
    const lines: string[] = [];
    
    // Create base line with position (row at raw 38-41, column at raw 41-44, each 3 chars wide)
    const baseLine = positionLine(config.targetPosition.row, config.targetPosition.column);

    // Check if the new constant fits in a single line (36 characters or less)
    if (newConstantValue.length <= 36) {
        // Single line: just add the constant value
        const singleLine = baseLine + newConstantValue;
        lines.push(singleLine.trimEnd());

    } else {
        // Multi-line: split the constant across multiple lines
        let remainingText = newConstantValue;
        
        // First line: take first 35 characters and add continuation marker
        const firstChunk = remainingText.substring(0, 35);
        remainingText = remainingText.substring(35);
        const firstLine = baseLine + firstChunk.padEnd(35, ' ') + '-';
        lines.push(firstLine.trimEnd());

        // Continuation lines
        while (remainingText.length > 0) {
            const nextChunk = remainingText.substring(0, 35);
            remainingText = remainingText.substring(35);
            
            // Check if this is the last chunk
            const isLastChunk = remainingText.length === 0;
            const continuationChar = isLastChunk ? ' ' : '-';
            
            // Create continuation line: "     A" + spaces to position 44 + chunk + continuation marker
            const contLine = KEYWORD_LINE_PREFIX + nextChunk.padEnd(35, ' ') + continuationChar;
            lines.push(contLine.trimEnd());
            
            if (isLastChunk) {
                break;
            };
        };
    };

    return lines;
};

/**
 * Generates attribute lines from the model data, handling long attribute values
 * 
 * @param editor The active VS Code text editor
 * @param attribute The attribute to generate lines for
 * @param targetPosition The target position for the attribute
 * @returns Array of generated attribute lines
 */
async function generateAttributeLines(editor: vscode.TextEditor, attribute: AttributeWithIndicators, targetPosition: { row: number; column: number}): Promise<string[]> {
    const lines: string[] = [];
    
    // Extract the attribute value from the original attribute
    const attributeValue = extractAttributeValue(editor, attribute);
    
    if (!attributeValue) {
        // If we can't extract the value, fall back to copying original lines
        return copyOriginalAttributeLines(editor, attribute);
    };

    // Generate new attribute lines with proper positioning
    const attributeLines = generateAttributeContentLines(attribute, attributeValue, targetPosition);
    lines.push(...attributeLines);

    return lines;
};

/**
 * Extracts the attribute value from the original attribute lines
 * 
 * @param editor The active VS Code text editor
 * @param attribute The attribute to extract value from
 * @returns The extracted attribute value or null if extraction fails
 */
function extractAttributeValue(editor: vscode.TextEditor, attribute: AttributeWithIndicators): string | null {
    const document = editor.document;
    let attributeValue = '';
    
    try {
        for (let lineIndex = attribute.lineIndex; lineIndex <= attribute.lastLineIndex; lineIndex++) {
            if (lineIndex >= document.lineCount) {
                break;
            };
            
            const line = document.lineAt(lineIndex).text;
            
            if (lineIndex === attribute.lineIndex) {
                // First line: extract everything after the keyword
                const keywordMatch = line.match(/\s+A\s+.*?\s+\d+\s+\d+(.+)/);
                if (keywordMatch) {
                    attributeValue += keywordMatch[1].replace(/\s*-\s*$/, ''); // Remove continuation marker
                };
            } else {
                // Continuation lines: extract content from position 44 onwards
                const continuationContent = line.substring(DDS_COL.KEYWORD_START).replace(/\s*-?\s*$/, ''); // Remove continuation marker and trailing spaces
                attributeValue += continuationContent;
            };
        };
        
        return attributeValue.trim();
    } catch (error) {
        console.error('Error extracting attribute value:', error);
        return null;
    };
};

/**
 * Generates the content lines for an attribute (main line + continuation lines if needed)
 * 
 * @param attribute The attribute information
 * @param attributeValue The attribute value to use
 * @param targetPosition The target position for the attribute
 * @returns Array of generated attribute content lines
 */
function generateAttributeContentLines(
    attribute: AttributeWithIndicators,
    attributeValue: string,
    targetPosition: { row: number; column: number }
): string[] {
    const lines: string[] = [];
    
    // Create base line with position for the attribute (row at raw 38-41, column at raw 41-44, each 3 chars wide)
    const baseLine = positionLine(targetPosition.row, targetPosition.column);

    // Check if the attribute value fits in a single line (36 characters or less)
    if (attributeValue.length <= 36) {
        // Single line: just add the attribute value
        const singleLine = baseLine + attributeValue;
        lines.push(singleLine.trimEnd());
    } else {
        // Multi-line: split the attribute value across multiple lines
        let remainingText = attributeValue;
        
        // First line: take first 35 characters and add continuation marker
        const firstChunk = remainingText.substring(0, 35);
        remainingText = remainingText.substring(35);
        const firstLine = baseLine + firstChunk.padEnd(35, ' ') + '-';
        lines.push(firstLine.trimEnd());

        // Continuation lines
        while (remainingText.length > 0) {
            const nextChunk = remainingText.substring(0, 35);
            remainingText = remainingText.substring(35);
            
            // Check if this is the last chunk
            const isLastChunk = remainingText.length === 0;
            const continuationChar = isLastChunk ? ' ' : '-';
            
            // Create continuation line: "     A" + spaces to position 44 + chunk + continuation marker
            const contLine = KEYWORD_LINE_PREFIX + nextChunk.padEnd(35, ' ') + continuationChar;
            lines.push(contLine.trimEnd());
            
            if (isLastChunk) {
                break;
            };
        };
    };

    return lines;
};

/**
 * Fallback function to copy original attribute lines when value extraction fails
 * 
 * @param editor The active VS Code text editor
 * @param attribute The attribute to copy original lines from
 * @returns Array of original attribute lines
 */
function copyOriginalAttributeLines(editor: vscode.TextEditor, attribute: AttributeWithIndicators): string[] {
    const document = editor.document;
    const lines: string[] = [];

    // Get the original attribute lines from the document
    for (let lineIndex = attribute.lineIndex; lineIndex <= attribute.lastLineIndex; lineIndex++) {
        if (lineIndex >= document.lineCount) {
            break;
        };
        
        const originalLine = document.lineAt(lineIndex).text;
        lines.push(originalLine);
    };

    return lines;
};
