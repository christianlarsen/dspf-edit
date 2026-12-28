/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.subfile-settings.ts
*/

import * as vscode from 'vscode';
import { FieldInfo, getAvailableDisplayFormats } from '../dspf-edit.model/dspf-edit.model';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { ExtensionState } from '../dspf-edit.states/state';
import { pickDisplayFormat } from '../dspf-edit.utils/dspf-edit.display-size';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { getNewSubfileSettings } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import {
    SubfileChanges, SubfileInSource, SubfileKeywordId, applySubfileChanges, fieldsLeftUnused, findSubfileNameProblems, readSubfile, subfileKeywordText
} from '../dspf-edit.utils/dspf-edit.subfile-source';
import { applyWorkspaceEdit } from '../dspf-edit.utils/dspf-edit.workspace-edit';
import {
    NewSubfileFormValues, SUBFILE_ROWS, SubfileRow, newSubfileFormValues, readNewSubfileForm, settingsWithValues
} from '../dspf-edit.webview/dspf-edit.new-subfile-form';
import { validateFieldNameFormat } from './dspf-edit.edit-field';
import { definitionText } from './dspf-edit.hidden-fields-window';

/**
 * The "Subfile Settings" window of a subfile control record: a list of the subfile keywords and the
 * program's hidden fields (NRR, NBR), each checked if the record has it. Unchecking one takes it
 * out, checking one adds it with the values shown, and its pencil changes its values, or the
 * field's name. Nothing is written until Enter, which makes all the changes as one edit; Escape
 * leaves the source as it was. With two display sizes, SFLSIZ and SFLPAG are those of the size
 * selected in the preview. Opened from the record's right-click in the tree and from the
 * preview's Actions menu.
 *
 * The keywords, their values and the checks are the ones of the Configuration panel's Subfiles form.
 */

// INTERFACES AND TYPES

type ListItem = vscode.QuickPickItem & { row?: SubfileRow; field?: FieldInfo };
type ListResult = 'apply' | ListItem | undefined;

/** What the window has so far, on top of what the source has. */
export interface PendingSettings {
    values: NewSubfileFormValues;
    /** SFLDSP has no check box in the form: whether the record has it, or will. */
    hasDisplay: boolean;
    /** Program's fields unchecked, by the name they have in the source. */
    removedFields: Set<string>;
    /** New names of the program's fields, by the name they have in the source. */
    renamedFields: Record<string, string>;
};

const EDIT_BUTTON: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Change its values' };
const RENAME_BUTTON: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Rename' };

/** The form's rows that are keywords. The program's fields have a row each. */
const KEYWORD_ROWS = SUBFILE_ROWS.filter(row => row.controls[0].key !== 'programFields');

/** What the form says of SFLSIZ and SFLPAG is about proposing them. */
const SIZE_DESCRIPTION = 'Records in the subfile, and in each page';

// COMMAND REGISTRATION

/**
 * Registers the "Subfile Settings" command.
 * @param context - The VS Code extension context
 */
export function subfileSettings(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('dspf-edit.subfile-settings', async (node: DdsNode) => {
            const record = node?.ddsElement;
            if (record?.kind !== 'record' || !record.attributes?.some(attribute => /^SFLCTL\(/i.test(attribute.value.trim()))) {
                vscode.window.showWarningMessage('Select a subfile control record (SFLCTL) to see its settings.');
                return;
            };
            await showSubfileSettingsWindow(record.name);
        })
    );
};

// WINDOW

/**
 * Shows the record's subfile settings until they're applied or the window is closed.
 * @param recordName - The subfile control record
 */
export async function showSubfileSettingsWindow(recordName: string): Promise<void> {
    try {
        const { document } = checkForEditorAndDocument();
        if (!document) {
            return;
        };
        const lines = linesOf(document);
        parseDocument(lines.join('\n'));
        const formats = getAvailableDisplayFormats();
        const formatName = formats.length > 1 ? await pickDisplayFormat(formats) : undefined;
        if (formats.length > 1 && !formatName) {
            return;
        };
        const format = formats.find(each => each.name === formatName);
        const sizeText = format && `${format.rows}x${format.cols} (${format.name})`;
        const subfile = readSubfile(lines, recordName, getNewSubfileSettings(), formatName);
        if (!subfile) {
            return;
        };

        const pending = pendingSettings(subfile);
        let focus: string | undefined;
        while (true) {
            const result = await showSettingsList(recordName, subfile, pending, focus, sizeText);
            if (!result) {
                return;
            };
            if (result !== 'apply') {
                focus = keyOf(result);
                if (result.field) {
                    await renameProgramField(lines, recordName, subfile, pending, result.field.name.toUpperCase());
                } else if (result.row) {
                    await changeValues(lines, recordName, subfile, pending, result.row);
                };
                continue;
            };

            const { changes, errors } = readSubfileChanges(lines, recordName, subfile, pending);
            if (!changes) {
                const [control, error] = Object.entries(errors)[0];
                focus = KEYWORD_ROWS.find(row => row.controls.some(({ key }) => key === control))?.title ?? control;
                vscode.window.showWarningMessage(`${focus.replace('field.', '')}: ${error}`);
                continue;
            };
            // Cancelling the question about the unused fields goes back to the list.
            if (await write(document, lines, recordName, subfile, changes, formatName)) {
                return;
            };
        };
    } catch (error) {
        console.error('Error in subfile settings window:', error);
        vscode.window.showErrorMessage('An error occurred while changing the subfile settings.');
    };
};

/** What the window starts from: the subfile as it is. */
export function pendingSettings(subfile: SubfileInSource): PendingSettings {
    return { values: newSubfileFormValues(subfile.settings), hasDisplay: subfile.hasDisplay, removedFields: new Set(), renamedFields: {} };
};

/** The settings' entry a row is about: 'end' for SFLEND. */
const idOf = (row: SubfileRow) => row.controls[0].key.split('.')[0] as SubfileKeywordId;

/** What identifies an item of the list: the row's title, or `field.NAME`. */
const keyOf = (item: ListItem) => item.row?.title ?? `field.${item.field?.name.toUpperCase()}`;

const lockOf = (subfile: SubfileInSource, row: SubfileRow) => subfile.locked[idOf(row)] ?? (idOf(row) === 'size' ? subfile.locked.page : undefined);

/** Whether the field is the one SFLRCDNBR is on in the source: its name is then that keyword's value. */
const hasRecordNumber = (subfile: SubfileInSource, name: string) =>
    subfile.settings.recordNumber.include && !subfile.locked.recordNumber && subfile.settings.recordNumber.field === name;

/** The name a program's field will have. */
const nameOf = (subfile: SubfileInSource, pending: PendingSettings, name: string) =>
    hasRecordNumber(subfile, name) ? String(pending.values['recordNumber.field']) : pending.renamedFields[name] ?? name;

function isChecked(pending: PendingSettings, item: ListItem): boolean {
    if (item.field) {
        return !pending.removedFields.has(item.field.name.toUpperCase());
    };
    const row = item.row!;
    return idOf(row) === 'size' ? true : idOf(row) === 'display' ? pending.hasDisplay : pending.values[row.include!] === true;
};

/**
 * The window's list: the keywords, and the program's hidden fields.
 * @param sizeText - The display size SFLSIZ and SFLPAG are for, if the file has two
 */
export function subfileSettingItems(subfile: SubfileInSource, pending: PendingSettings, sizeText?: string): ListItem[] {
    const settings = settingsWithValues(subfile.settings, pending.values);
    const keywords = KEYWORD_ROWS.map((row): ListItem => {
        const id = idOf(row);
        const reason = lockOf(subfile, row);
        const sizes = (['size', 'page'] as const).filter(key => settings[key]);
        const label = id === 'size' ? sizes.map(key => subfileKeywordText(settings, key)).join(' ') || row.title : subfileKeywordText(settings, id);
        const hasCondition = row.controls.some(control => control.kind === 'indicator');
        return {
            row,
            label: reason ? `$(lock) ${label}` : label,
            description: [
                hasCondition ? String(pending.values[`${id}.condition`]).toUpperCase() || 'No indicator' : '',
                id === 'size' && sizeText ? `Only for ${sizeText}` : '',
                id === 'size' ? SIZE_DESCRIPTION : row.description
            ].filter(Boolean).join('  ·  '),
            ...(reason ? { detail: reason } : {}),
            buttons: reason ? [] : [EDIT_BUTTON]
        };
    });
    const fields = subfile.programFields.map((field): ListItem => ({
        field,
        label: nameOf(subfile, pending, field.name.toUpperCase()),
        description: [definitionText(field), ...field.attributes.map(attribute => attribute.value)].join('  ·  '),
        buttons: [RENAME_BUTTON]
    }));
    return [
        { label: 'Keywords', kind: vscode.QuickPickItemKind.Separator },
        ...keywords,
        ...(fields.length > 0 ? [{ label: 'Hidden fields', kind: vscode.QuickPickItemKind.Separator }] : []),
        ...fields
    ];
};

/**
 * Takes what's checked in the list into the pending settings.
 * @returns The items that have to be checked: SFLSIZ, SFLDSP and the locked keywords can't be
 * unchecked, and SFLRCDNBR goes with the field it's on
 */
export function takeChecks(subfile: SubfileInSource, pending: PendingSettings, items: ListItem[], checked: readonly ListItem[]): ListItem[] {
    const { values } = pending;
    const rows = items.filter(item => item.row || item.field);
    for (const item of rows.filter(each => checked.includes(each) !== isChecked(pending, each))) {
        const isNow = checked.includes(item);
        if (item.field) {
            const name = item.field.name.toUpperCase();
            if (isNow) {
                pending.removedFields.delete(name);
            } else {
                pending.removedFields.add(name);
                if (!subfile.locked.recordNumber && values['recordNumber.field'] === nameOf(subfile, pending, name)) {
                    values['recordNumber.include'] = false;
                };
            };
            continue;
        };
        const row = item.row!;
        const id = idOf(row);
        if (id === 'size' || lockOf(subfile, row) || (id === 'display' && subfile.hasDisplay)) {
            continue;
        };
        if (id === 'display') {
            pending.hasDisplay = isNow;
            continue;
        };
        values[row.include!] = isNow;
        if (isNow && id === 'recordNumber') {
            [...pending.removedFields].filter(name => nameOf(subfile, pending, name) === values['recordNumber.field'])
                .forEach(name => pending.removedFields.delete(name));
        };
        // SFLDROP and SFLFOLD must use the same key: one being added takes the other's.
        const other = { drop: 'fold', fold: 'drop' }[id as string];
        if (isNow && other && values[`${other}.include`]) {
            values[`${id}.key`] = values[`${other}.key`];
        };
    };
    return rows.filter(item => isChecked(pending, item));
};

/**
 * Shows the list and resolves to 'apply', to the item whose pencil was pressed, or to undefined
 * when closed. What's checked and unchecked goes to the pending settings.
 * @param focus - The item to start on: the one changed last
 * @param sizeText - The display size it's for, if the file has two
 */
function showSettingsList(recordName: string, subfile: SubfileInSource, pending: PendingSettings, focus: string | undefined, sizeText: string | undefined): Promise<ListResult> {
    return new Promise(resolve => {
        const items = subfileSettingItems(subfile, pending, sizeText);
        const rows = items.filter(item => item.row || item.field);
        const quickPick = vscode.window.createQuickPick<ListItem>();
        quickPick.canSelectMany = true;
        quickPick.items = items;
        quickPick.selectedItems = rows.filter(item => isChecked(pending, item));
        const focused = rows.find(item => keyOf(item) === focus);
        if (focused) {
            quickPick.activeItems = [focused];
        };
        quickPick.title = `Subfile settings of record ${recordName}${sizeText ? ` — ${sizeText}` : ''}`;
        quickPick.placeholder = 'Pencil to change values — Enter to apply, Escape to cancel';
        quickPick.matchOnDescription = true;
        quickPick.ignoreFocusOut = true;

        let settled = false;
        const finish = (result: ListResult) => {
            if (settled) {
                return;
            };
            settled = true;
            resolve(result);
            quickPick.hide();
        };
        quickPick.onDidChangeSelection(selection => {
            if (settled) {
                return;
            };
            const wanted = takeChecks(subfile, pending, items, selection);
            if (wanted.length !== selection.length || wanted.some(item => !selection.includes(item))) {
                quickPick.selectedItems = wanted;
            };
        });
        quickPick.onDidAccept(() => finish('apply'));
        quickPick.onDidTriggerItemButton(event => finish(event.item));
        quickPick.onDidHide(() => {
            finish(undefined);
            quickPick.dispose();
        });
        quickPick.show();
    });
};

// CHANGING A FIELD OR A KEYWORD

/** Asks for the new name of one of the program's hidden fields. */
async function renameProgramField(lines: string[], recordName: string, subfile: SubfileInSource, pending: PendingSettings, name: string): Promise<void> {
    const withName = (newName: string): PendingSettings => {
        const onKeyword = hasRecordNumber(subfile, name);
        // SFLRCDNBR, if it's being added to this field, goes with its name.
        const isAddedTo = !subfile.settings.recordNumber.include && pending.values['recordNumber.field'] === nameOf(subfile, pending, name);
        const renamedFields = { ...pending.renamedFields };
        delete renamedFields[name];
        return {
            ...pending,
            values: onKeyword || isAddedTo ? { ...pending.values, 'recordNumber.field': newName } : pending.values,
            renamedFields: onKeyword || newName === name ? renamedFields : { ...renamedFields, [name]: newName }
        };
    };
    const typed = await vscode.window.showInputBox({
        title: `${name} — Name`,
        prompt: 'New name of the hidden field',
        value: nameOf(subfile, pending, name),
        ignoreFocusOut: true,
        validateInput: text => {
            const newName = text.trim().toUpperCase();
            if (newName === name) {
                return null;
            };
            const errors = readSubfileChanges(lines, recordName, subfile, withName(newName)).errors ?? {};
            return validateFieldNameFormat(newName) ?? errors[`field.${name}`] ?? (hasRecordNumber(subfile, name) ? errors['recordNumber.field'] : undefined) ?? null;
        }
    });
    if (typed !== undefined) {
        const { values, renamedFields } = withName(typed.trim().toUpperCase());
        pending.values = values;
        pending.renamedFields = renamedFields;
        pending.removedFields.delete(name);
    };
};

/** The values with one of them changed. SFLDROP's key is also SFLFOLD's, if both are checked. */
export function withValue(subfile: SubfileInSource, values: NewSubfileFormValues, key: string, value: string): NewSubfileFormValues {
    const other = { 'drop.key': 'fold', 'fold.key': 'drop' }[key];
    const changesOther = other && values[`${other}.include`] === true && !subfile.locked[other as SubfileKeywordId];
    return { ...values, [key]: value, ...(changesOther ? { [`${other}.key`]: value } : {}) };
};

/** What the pending settings change in the record, or what's wrong with them, by control. */
export function readSubfileChanges(
    lines: string[],
    recordName: string,
    subfile: SubfileInSource,
    pending: PendingSettings
): { changes: SubfileChanges; errors?: undefined } | { changes?: undefined; errors: Record<string, string> } {
    const { settings, errors } = readNewSubfileForm(pending.values, newSubfileFormValues(subfile.settings));
    if (!settings) {
        return { errors };
    };
    const removedFields = [...pending.removedFields];
    const renamedFields = Object.fromEntries(Object.entries(pending.renamedFields).filter(([name]) => !pending.removedFields.has(name)));
    // Without SFLRCDNBR, the field it was on is renamed as any other.
    const { field } = subfile.settings.recordNumber;
    const newName = nameOf(subfile, pending, field);
    if (hasRecordNumber(subfile, field) && !settings.recordNumber.include && newName !== field && !removedFields.includes(field)) {
        renamedFields[field] = newName;
    };
    const problems = findSubfileNameProblems(lines, recordName, settings, renamedFields);
    return Object.keys(problems).length > 0 ? { errors: problems }
        : { changes: { settings, renamedFields, removedFields, addDisplay: pending.hasDisplay } };
};

/** Asks for the values of a row's keyword, which gets checked. */
async function changeValues(lines: string[], recordName: string, subfile: SubfileInSource, pending: PendingSettings, row: SubfileRow): Promise<void> {
    const items = subfileSettingItems(subfile, pending);
    const item = items.find(each => each.row === row)!;
    const next: PendingSettings = { ...pending, values: { ...pending.values }, removedFields: new Set(pending.removedFields) };
    takeChecks(subfile, next, items, [...items.filter(each => (each.row || each.field) && isChecked(pending, each)), item]);

    for (const [index, { key, label, kind, options }] of row.controls.entries()) {
        const title = `${row.title} — ${label}${row.controls.length > 1 ? ` (${index + 1}/${row.controls.length})` : ''}`;
        const errorIn = (text: string) =>
            readSubfileChanges(lines, recordName, subfile, { ...next, values: withValue(subfile, next.values, key, text) }).errors?.[key];
        const answer = kind === 'select'
            ? await askOption(title, options ?? [], String(next.values[key]))
            : await vscode.window.showInputBox({
                title,
                prompt: PROMPTS[kind],
                value: String(next.values[key]),
                ignoreFocusOut: true,
                validateInput: text => errorIn(text) ?? null
            });
        if (answer === undefined) {
            return;
        };
        next.values = withValue(subfile, next.values, key, answer.trim().toUpperCase());
    };
    Object.assign(pending, next);
};

const PROMPTS: Partial<Record<SubfileRow['controls'][number]['kind'], string>> = {
    indicator: '80 for on, N80 for off, blank for none',
    name: 'Its hidden field. A field with a new name is renamed, or created if the record doesn\'t have it',
    key: 'CF01 to CF24, or CA01 to CA24',
    number: 'From 1 to 9999'
};

/** Asks for one of a keyword's options, the one it has first. */
async function askOption(title: string, options: string[], current: string): Promise<string | undefined> {
    const selection = await vscode.window.showQuickPick(
        [current, ...options.filter(option => option !== current)].map(label => ({ label, description: label === current ? 'Current' : '' })),
        { title, placeHolder: 'Select one — Escape to go back', ignoreFocusOut: true }
    );
    return selection?.label;
};

/**
 * Writes the changes as one edit, asking first about the hidden fields left without a keyword.
 * @returns Whether the window is done: false when that question is cancelled
 */
async function write(
    document: vscode.TextDocument, lines: string[], recordName: string, subfile: SubfileInSource, changes: SubfileChanges, displayFormat: string | undefined
): Promise<boolean> {
    // The program's fields have a check box of their own.
    const unused = fieldsLeftUnused(lines, recordName, changes.settings)
        .filter(name => !subfile.programFields.some(field => field.name.toUpperCase() === name));
    if (unused.length > 0) {
        const one = unused.length === 1;
        const answer = await vscode.window.showWarningMessage(
            `No keyword will use ${one ? 'field' : 'fields'} ${unused.join(', ')} any more. Delete ${one ? 'it' : 'them'} too?`,
            { modal: true, detail: 'Your program may still use ' + (one ? 'it.' : 'them.') },
            'Delete', 'Keep'
        );
        if (!answer) {
            return false;
        };
        if (answer === 'Delete') {
            changes.removedFields.push(...unused);
        };
    };
    if (linesOf(document).join('\n') !== lines.join('\n')) {
        vscode.window.showWarningMessage('The source has changed in the meantime. Nothing was written.');
        return true;
    };

    const edit = lineEdit(document, lines, withSharedModel(() => applySubfileChanges(lines, recordName, changes, getNewSubfileSettings(), displayFormat)));
    if (edit && await applyWorkspaceEdit(edit, 'change the subfile settings')) {
        vscode.window.showInformationMessage(`Subfile settings of record ${recordName} updated.`);
    };
    return true;
};

function linesOf(document: vscode.TextDocument): string[] {
    return document.getText().split(/\r?\n/);
};

/**
 * Runs work that parses half-edited sources, and brings the model shared with the tree and the
 * preview back to the source they show after it.
 */
function withSharedModel<T>(work: () => T): T {
    try {
        return work();
    } finally {
        if (ExtensionState.lastDdsDocument) {
            parseDocument(ExtensionState.lastDdsDocument.getText());
        };
    };
};

/** A single edit from the first line that's different to the last one, or undefined if none is. */
export function lineEdit(document: vscode.TextDocument, lines: string[], newLines: string[]): vscode.WorkspaceEdit | undefined {
    let start = 0;
    while (start < lines.length && start < newLines.length && lines[start] === newLines[start]) {
        start++;
    };
    let end = lines.length;
    let newEnd = newLines.length;
    while (end > start && newEnd > start && lines[end - 1] === newLines[newEnd - 1]) {
        end--;
        newEnd--;
    };
    if (start === end && start === newEnd) {
        return undefined;
    };

    // Whole lines with their line breaks; at the end of the source, the break before them instead.
    const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    const added = newLines.slice(start, newEnd);
    const edit = new vscode.WorkspaceEdit();
    if (end < lines.length) {
        edit.replace(document.uri, new vscode.Range(start, 0, end, 0), added.map(line => line + eol).join(''));
    } else {
        const from = start > 0 ? document.lineAt(start - 1).range.end : new vscode.Position(0, 0);
        const text = added.join(eol);
        edit.replace(document.uri, new vscode.Range(from, document.lineAt(lines.length - 1).range.end), start > 0 && added.length > 0 ? eol + text : text);
    };
    return edit;
};
