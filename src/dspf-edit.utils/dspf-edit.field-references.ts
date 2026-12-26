/*
    Christian Larsen, 2026
    "Display file DDS edit"
    utils/dspf-edit.field-references.ts
*/

import * as vscode from 'vscode';
import { AttributeWithIndicators, FieldsPerRecord, findRecord } from '../dspf-edit.model/dspf-edit.model';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { replaceKeywordTextInLines } from './dspf-edit.source-lines';

/**
 * The keywords of a record that use one of its fields: as a parameter, &NAME (RTNCSRLOC, SFLCSRRRN,
 * WINDOW, WDWTITLE, CHCCTL, ERRMSGID...), or by its plain name in CSRLOC. A file with a keyword that
 * names a field the record doesn't have doesn't compile, so renaming or removing a field has to look
 * at them.
 */

/** The keyword with the field's name changed. What is inside quotes is text, and stays as it is. */
export function renameFieldInKeyword(keyword: string, oldName: string, newName: string): string {
    const name = oldName.replace(/[$]/g, '\\$&');
    const end = '(?![A-Z0-9@#$_])';
    const plainName = /^CSRLOC\(/i.test(keyword.trim()) ? `|(?<=[(\\s])${name}${end}` : '';
    const pattern = new RegExp(`'(?:[^']|'')*'|&${name}${end}${plainName}`, 'gi');
    return keyword.replace(pattern, match =>
        match.startsWith("'") ? match : match.startsWith('&') ? `&${newName}` : newName);
};

/** Whether a keyword uses the field. */
export function keywordUsesField(keyword: string, fieldName: string): boolean {
    // '&' can't be part of a name, so the result only differs when there was something to rename.
    return renameFieldInKeyword(keyword, fieldName, '&') !== keyword;
};

/** The keyword's name: "RTNCSRLOC" for "RTNCSRLOC(&RCD &FLD)". */
function keywordName(keyword: string): string {
    return keyword.trim().split(/[\s(]/)[0].toUpperCase();
};

/**
 * The record's keywords that use the field: its own, and those of its fields and constants.
 * @param removedLines - Lines of fields and constants to leave out, as they are being removed
 */
export function findKeywordsUsingField(record: FieldsPerRecord, fieldName: string, removedLines: ReadonlySet<number> = new Set()): AttributeWithIndicators[] {
    const elements = [...record.fields, ...record.constants].filter(element => !removedLines.has(element.lineIndex));
    return [
        ...(record.attributes ?? []).map(attribute => ({ ...attribute, lastLineIndex: attribute.lastLineIndex ?? attribute.lineIndex })),
        ...elements.flatMap(element => element.attributes ?? [])
    ].filter(attribute => keywordUsesField(attribute.value, fieldName));
};

/**
 * Changes a name in every keyword that has it.
 * @param keywords - The keywords to look at, from the source as last parsed
 * @param rename - Gives a keyword's text with the name changed, or the same text if it doesn't have it
 * @returns The names of the keywords changed, or undefined if one couldn't be
 */
export async function renameInKeywords(
    editor: vscode.TextEditor,
    keywords: () => AttributeWithIndicators[],
    rename: (keyword: string) => string
): Promise<string[] | undefined> {
    const changed: string[] = [];
    while (true) {
        // Read again each time: a longer name can make a keyword take one more line.
        parseDocument(editor.document.getText());
        const next = keywords().find(keyword => rename(keyword.value) !== keyword.value);
        if (!next) {
            return [...new Set(changed)];
        };
        if (!(await replaceKeywordTextInLines(editor, next.lineIndex, next.lastLineIndex, next.value, rename(next.value)))) {
            return undefined;
        };
        changed.push(keywordName(next.value));
    };
};

/**
 * After a field is renamed, changes its name in the record's keywords that use it.
 * @returns The names of the keywords changed, or undefined if one couldn't be
 */
export async function renameFieldInKeywords(editor: vscode.TextEditor, recordName: string, oldName: string, newName: string): Promise<string[] | undefined> {
    if (oldName.toUpperCase() === newName.toUpperCase()) {
        return [];
    };
    return renameInKeywords(
        editor,
        () => {
            const record = findRecord(recordName);
            return record ? findKeywordsUsingField(record, oldName) : [];
        },
        keyword => renameFieldInKeyword(keyword, oldName, newName)
    );
};
