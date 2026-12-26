/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.hidden-fields.ts
*/

import * as vscode from 'vscode';
import { FieldInfo, findRecord } from '../dspf-edit.model/dspf-edit.model';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { keywordUsesField } from '../dspf-edit.utils/dspf-edit.field-references';
import { findElementInsertionPoint } from '../dspf-edit.utils/dspf-edit.source-lines';
import { applyWorkspaceEdit } from '../dspf-edit.utils/dspf-edit.workspace-edit';
import { generateNewFieldLine } from './dspf-edit.edit-field';
import { DDS_COL, padToKeywordArea } from '../dspf-edit.utils/dspf-edit.dds-line';

/**
 * What the record keywords that name fields of their record share — RTNCSRLOC, SFLCSRRRN and
 * SFLRCDNBR: finding those fields, creating them as hidden fields, renaming and deleting them.
 * They usually go together in the source, right after the record's keywords, so new ones are
 * added after the hidden fields already there.
 */

// INTERFACES AND TYPES

/** The definition a keyword's hidden field is created with. */
export interface HiddenFieldDefinition {
    /** Y for a 1Y 0 control field (CHCCTL). */
    type: 'A' | 'S' | 'Y';
    length: number;
    decimals?: number;
    /** H (hidden) unless given; P for a program-to-system field, as WINDOW's line and position need */
    usage?: 'H' | 'P';
};

// READING

/**
 * The record's field with this name as it is in the source now — parsed again, since each edit
 * can move the fields below it.
 */
export function findField(editor: vscode.TextEditor, recordName: string, name: string): FieldInfo | undefined {
    parseDocument(editor.document.getText());
    return findRecord(recordName)?.fields.find(f => f.name.toUpperCase() === name);
};

/** How a definition reads, e.g. "10A H" or "4S 0 H". */
export function formatDefinition(definition: HiddenFieldDefinition): string {
    return `${definition.length}${definition.type}${definition.decimals !== undefined ? ` ${definition.decimals}` : ''} ${definition.usage ?? 'H'}`;
};

/** How an existing field is defined, e.g. "5A B" or "4S 0 H", or "a referenced field". A blank data type is character. */
export function describeFieldDefinition(field: FieldInfo): string {
    if (field.referenced) {
        return 'a referenced field';
    };
    const type = (field.type || 'A').toUpperCase();
    return `${field.length}${type}${field.decimals !== undefined && type !== 'A' ? ` ${field.decimals}` : ''} ${(field.usage || 'O').toUpperCase()}`;
};

/** True when the record's own keywords name the field as a parameter (&NAME). */
export function isNamedByRecordKeywords(editor: vscode.TextEditor, recordName: string, name: string): boolean {
    parseDocument(editor.document.getText());
    const attributes = findRecord(recordName)?.attributes ?? [];
    return attributes.some(attr => keywordUsesField(attr.value, name));
};

// EDITING

/** The source line of a hidden (or P) field, with an optional keyword on it (e.g. "SFLRCDNBR(CURSOR)"). */
export function hiddenFieldLine(name: string, definition: HiddenFieldDefinition, keywordText?: string): string {
    const usage = definition.usage ?? 'H';
    const line = generateNewFieldLine({
        name,
        position: { row: 0, column: 0 },
        usage: { type: usage, description: usage === 'P' ? 'Program-to-system' : 'Hidden' },
        isReferenced: false,
        typeConfig: { type: definition.type, size: { length: definition.length, decimals: definition.decimals } }
    });
    return keywordText ? padToKeywordArea(line) + keywordText : line;
};

/** The usage (position 38) of a field definition line, upper case; blank for output. */
export function usageOfLine(line: string): string {
    return line.charAt(DDS_COL.USAGE).toUpperCase();
};

/**
 * Where hidden fields go in a record: after the hidden (and program-to-system) fields that follow
 * the record's keywords, or right after the keywords — right after the record's name when it has
 * none — when there are none.
 * @returns The line to insert at, or undefined if the record isn't found
 */
function hiddenFieldInsertionPoint(editor: vscode.TextEditor, recordName: string): number | undefined {
    parseDocument(editor.document.getText());
    const recordInfo = findRecord(recordName);
    if (!recordInfo) {
        return undefined;
    };

    let insertionPoint = findElementInsertionPoint(editor, { lineIndex: recordInfo.startIndex });
    // Hidden and program-to-system fields alike: neither is shown, and both usually go there.
    const isUnshown = (usage?: string) => ['H', 'P'].includes((usage || '').toUpperCase());
    let hidden = recordInfo.fields.find(f => f.lineIndex === insertionPoint && isUnshown(f.usage));
    while (hidden) {
        insertionPoint = findElementInsertionPoint(editor, { lineIndex: hidden.lineIndex });
        hidden = recordInfo.fields.find(f => f.lineIndex === insertionPoint && isUnshown(f.usage));
    };
    return insertionPoint;
};

/**
 * Adds a hidden field (its definition line, and any keyword lines after it) after the hidden
 * fields at the top of the record, or right after the record's keywords when there are none.
 * They are not sorted: Sort Elements does that.
 * @param text - The field's lines, joined with line breaks
 */
export async function insertHiddenField(editor: vscode.TextEditor, recordName: string, text: string): Promise<boolean> {
    const insertionPoint = hiddenFieldInsertionPoint(editor, recordName);
    if (insertionPoint === undefined) {
        return false;
    };
    const workspaceEdit = new vscode.WorkspaceEdit();
    const atEnd = insertionPoint >= editor.document.lineCount;
    workspaceEdit.insert(editor.document.uri, new vscode.Position(insertionPoint, 0), atEnd ? `\n${text}` : `${text}\n`);
    return applyWorkspaceEdit(workspaceEdit, 'add the field');
};

/**
 * Inserts field lines, in order, after the hidden fields that follow the record's keywords — or
 * right after the keywords when there are none.
 * @param editor - The active text editor
 * @param recordName - The record they belong to
 * @param lines - The field lines, from hiddenFieldLine
 */
export async function insertHiddenFieldLines(editor: vscode.TextEditor, recordName: string, lines: string[]): Promise<boolean> {
    if (lines.length === 0) {
        return true;
    };
    return insertHiddenField(editor, recordName, lines.join('\n'));
};

/** Renames a field on its definition line (positions 19-28). */
export async function renameFieldLine(editor: vscode.TextEditor, field: FieldInfo, newName: string): Promise<boolean> {
    const line = editor.document.lineAt(field.lineIndex);
    const text = line.text.padEnd(28, ' ');
    const workspaceEdit = new vscode.WorkspaceEdit();
    workspaceEdit.replace(editor.document.uri, line.range, (text.substring(0, 18) + newName.padEnd(10, ' ') + text.substring(28)).replace(/\s+$/, ''));
    return applyWorkspaceEdit(workspaceEdit, `rename ${field.name}`);
};

/**
 * Offers to delete fields a keyword no longer uses — the program may still use them — and deletes
 * them, with their keyword lines, from the last one up.
 * @param editor - The active text editor
 * @param recordName - The record they belong to
 * @param keyword - The keyword that used them, for the question
 * @param names - The fields
 * @returns The names deleted (none if the user kept them), or undefined if an edit failed
 */
export async function deleteUnusedFields(editor: vscode.TextEditor, recordName: string, keyword: string, names: string[]): Promise<string[] | undefined> {
    if (names.length === 0) {
        return [];
    };

    const answer = await vscode.window.showWarningMessage(
        `${keyword} no longer uses ${names.length === 1 ? 'field' : 'fields'} ${names.join(', ')} in record ${recordName}. Delete ${names.length === 1 ? 'it' : 'them'}?`,
        { modal: true },
        'Delete'
    );
    if (answer !== 'Delete') {
        return [];
    };

    const fields = names.map(name => findField(editor, recordName, name)).filter((f): f is FieldInfo => !!f);
    for (const field of [...fields].sort((a, b) => b.lineIndex - a.lineIndex)) {
        const endLine = findElementInsertionPoint(editor, { lineIndex: field.lineIndex });
        const workspaceEdit = new vscode.WorkspaceEdit();
        const document = editor.document;
        const range = endLine >= document.lineCount
            ? new vscode.Range(field.lineIndex > 0 ? document.lineAt(field.lineIndex - 1).range.end : new vscode.Position(0, 0), document.lineAt(document.lineCount - 1).range.end)
            : new vscode.Range(field.lineIndex, 0, endLine, 0);
        workspaceEdit.delete(document.uri, range);
        if (!(await applyWorkspaceEdit(workspaceEdit, `delete field ${field.name}`))) {
            return undefined;
        };
    };
    return fields.map(field => field.name);
};
