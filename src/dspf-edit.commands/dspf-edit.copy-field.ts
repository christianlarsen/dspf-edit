/*
    Christian Larsen, 2025
    "Display file DDS edit"
    dspf-edit.copy-field.ts
*/

// Copies a hidden field (usage H), from the "Hidden Fields" window: to its own record or another
// one, with a new name. Fields and constants on the screen are copied in the preview instead,
// with Copy and Paste in its Actions (see dspf-edit.copy-elements.ts).

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { DdsField, fieldsPerRecords, fieldExistsInRecord, findRecord } from '../dspf-edit.model/dspf-edit.model';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { DDS_COL, replaceAt } from '../dspf-edit.utils/dspf-edit.dds-line';
import { readElementLines } from './dspf-edit.copy-elements';
import { insertHiddenField } from './dspf-edit.hidden-fields';

/** Longest name a field can have. */
const MAX_NAME_LENGTH = 10;

// COMMAND REGISTRATION

/**
 * Registers the "Copy Field" command, offered by the "Hidden Fields" window for a hidden field.
 * @param context - The VS Code extension context
 */
export function copyField(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.copy-field", async (node: DdsNode) => {
            await copyHiddenField(node);
        })
    );
};

// COMMAND HANDLER

/**
 * Copies a hidden field: asks for the record to copy it to and its new name, then adds it after
 * that record's hidden fields, with all its keywords.
 * @param node - The hidden field's node
 */
async function copyHiddenField(node: DdsNode): Promise<void> {
    const { editor } = checkForEditorAndDocument();
    if (!editor || node?.ddsElement?.kind !== 'field') {
        return;
    };
    const field = node.ddsElement as DdsField;
    if (!field.hidden) {
        vscode.window.showWarningMessage('Fields on the screen are copied in the preview: select them, then use "Copy" and "Paste" in its Actions.');
        return;
    };

    const sourceRecord = findRecord(field.recordname);
    const source = sourceRecord ? readElementLines(editor.document, sourceRecord, field.lineIndex) : undefined;
    if (!sourceRecord || !source) {
        vscode.window.showErrorMessage(`Could not find field '${field.name}' in the source.`);
        return;
    };

    const targetRecord = await promptForTargetRecord(sourceRecord.record);
    if (!targetRecord) {
        return;
    };
    const newName = await promptForFieldName(field.name, targetRecord);
    if (!newName) {
        return;
    };

    const lines = source.lines.map((line, i) => i === source.elementLine
        ? replaceAt(line.padEnd(DDS_COL.NAME_END, ' '), DDS_COL.NAME_START, newName.padEnd(MAX_NAME_LENGTH, ' ')).trimEnd()
        : line);
    if (!(await insertHiddenField(editor, targetRecord, lines.join('\n')))) {
        vscode.window.showErrorMessage(`Could not copy field '${field.name}'.`);
        return;
    };

    vscode.window.showInformationMessage(`Field '${field.name}' copied as '${newName}' in record '${targetRecord}'.`);
};

// PROMPTS

/**
 * Asks for the record to copy to, with the source record first in the list.
 * @param sourceRecord - Name of the source record
 * @returns The chosen record, or null if cancelled
 */
async function promptForTargetRecord(sourceRecord: string): Promise<string | null> {
    const recordOptions = [
        { label: sourceRecord, description: '(Source record)', value: sourceRecord },
        ...fieldsPerRecords
            .map(r => r.record)
            .filter(record => record !== sourceRecord)
            .map(record => ({ label: record, description: '', value: record }))
    ];

    const selection = await vscode.window.showQuickPick(recordOptions, {
        title: 'Select target record',
        placeHolder: 'Choose record to copy field to.',
        ignoreFocusOut: true
    });
    return selection ? selection.value : null;
};

/**
 * Asks for the copy's name, suggesting one the target record doesn't have yet.
 * @param sourceName - The copied field's name
 * @param targetRecord - The record the copy goes to
 * @returns The new name, or null if cancelled
 */
async function promptForFieldName(sourceName: string, targetRecord: string): Promise<string | null> {
    const defaultName = suggestedName(sourceName, targetRecord);
    const newName = await vscode.window.showInputBox({
        title: `Copy field '${sourceName}' to record '${targetRecord}'`,
        prompt: "Enter the new field name (max 10 characters, no spaces, cannot start with number)",
        placeHolder: defaultName,
        value: defaultName,
        validateInput: (value: string) => validateFieldName(value, targetRecord)
    });
    return newName?.trim().toUpperCase() || null;
};

/**
 * A name the target record doesn't have: the field's own, or it with a 01-99 suffix, or a
 * shorter one, NEWFIELD as a last resort.
 * @param originalName - The copied field's name
 * @param targetRecord - The record the copy goes to
 */
function suggestedName(originalName: string, targetRecord: string): string {
    if (!fieldExistsInRecord(originalName, targetRecord)) {
        return originalName;
    };
    const base = originalName.substring(0, Math.min(originalName.length, 8));
    for (let counter = 1; counter <= 99; counter++) {
        const name = `${base}${counter.toString().padStart(2, '0')}`;
        if (!fieldExistsInRecord(name, targetRecord)) {
            return name;
        };
    };
    for (let i = originalName.length - 1; i >= 1; i--) {
        const name = originalName.substring(0, i);
        if (!fieldExistsInRecord(name, targetRecord)) {
            return name;
        };
    };
    return 'NEWFIELD';
};

/**
 * Checks a name for the copy: a valid DDS name the target record doesn't have yet.
 * @param value - The name entered
 * @param targetRecord - The record the copy goes to
 * @returns The problem, or null when the name is valid
 */
function validateFieldName(value: string, targetRecord: string): string | null {
    const name = value.trim();
    if (name === '') {
        return "Field name cannot be empty.";
    };
    if (name.length > MAX_NAME_LENGTH) {
        return `Field name must be ${MAX_NAME_LENGTH} characters or fewer.`;
    };
    if (/\s/.test(name)) {
        return "Field name cannot contain spaces.";
    };
    if (/^\d/.test(name)) {
        return "Field name cannot start with a number.";
    };
    if (!/^[A-Za-z@#$][A-Za-z0-9@#$_]*$/.test(name)) {
        return "Field name can only contain letters, numbers, @, #, $, and _, and must start with a letter, @, #, or $.";
    };
    if (fieldExistsInRecord(name.toUpperCase(), targetRecord)) {
        return `Field '${name.toUpperCase()}' already exists in record '${targetRecord}'.`;
    };
    return null;
};
