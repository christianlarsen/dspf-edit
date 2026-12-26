/*
    Christian Larsen, 2026
    "Display file DDS edit"
    utils/dspf-edit.record-references.ts
*/

import * as vscode from 'vscode';
import { AttributeWithIndicators, attributesFileLevel, fieldsPerRecords } from '../dspf-edit.model/dspf-edit.model';
import { renameInKeywords } from './dspf-edit.field-references';

/** A record's name as a whole word, as the parameter list of a keyword writes it. */
function namePattern(name: string): string {
    return `${name.replace(/[$]/g, '\\$&')}(?![A-Z0-9@#$_])`;
};

/**
 * A keyword with a record's name changed, where it names a record of its own file: SFLCTL, WINDOW
 * (the record whose window it uses), ERASE, PASSRCD, HLPRCD (without a file), MNUBARCHC (its
 * pull-down record) and REFFLD (record/field *SRC). Any other keyword is returned as it is.
 */
export function renameRecordInKeyword(keyword: string, oldName: string, newName: string): string {
    const name = namePattern(oldName);
    // What goes before the name, and what has to follow it.
    const forms: [string, string][] = [
        ['(?:SFLCTL|WINDOW|PASSRCD|HLPRCD)\\(\\s*', '\\s*\\)$'],
        ['MNUBARCHC\\(\\s*\\d+\\s+', '\\s'],
        ['REFFLD\\(\\s*', '\\/[^)]*\\*SRC\\s*\\)$']
    ];
    for (const [before, after] of forms) {
        const match = new RegExp(`^(${before})${name}(?=${after})`, 'i').exec(keyword);
        if (match) {
            return match[1] + newName + keyword.substring(match[0].length);
        };
    };
    if (/^ERASE\(/i.test(keyword)) {
        return keyword.replace(new RegExp(`(?<=[(\\s])${name}`, 'gi'), () => newName);
    };
    return keyword;
};

/** Every keyword of the file as last parsed: the file's own, and its records', fields' and constants'. */
function allKeywords(): AttributeWithIndicators[] {
    const withEnd = (attribute: { value: string; lineIndex: number; lastLineIndex?: number }) =>
        ({ ...attribute, lastLineIndex: attribute.lastLineIndex ?? attribute.lineIndex });
    return [
        ...attributesFileLevel.map(withEnd),
        ...fieldsPerRecords.flatMap(record => [
            ...(record.attributes ?? []).map(withEnd),
            ...[...record.fields, ...record.constants].flatMap(element => element.attributes ?? [])
        ])
    ];
};

/**
 * After a record is renamed, changes its name in the keywords of the file that name it.
 * @returns The names of the keywords changed, or undefined if one couldn't be
 */
export function renameRecordInKeywords(editor: vscode.TextEditor, oldName: string, newName: string): Promise<string[] | undefined> {
    return renameInKeywords(editor, allKeywords, keyword => renameRecordInKeyword(keyword, oldName, newName));
};
