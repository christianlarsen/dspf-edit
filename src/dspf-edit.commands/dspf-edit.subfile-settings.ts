/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.subfile-settings.ts
*/

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { ExtensionState } from '../dspf-edit.states/state';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { getNewSubfileSettings } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import {
    SubfileChanges, SubfileInSource, SubfileKeywordId, applySubfileChanges, fieldsLeftUnused, findSubfileNameProblems, readSubfile, subfileKeywordText
} from '../dspf-edit.utils/dspf-edit.subfile-source';
import { applyWorkspaceEdit } from '../dspf-edit.utils/dspf-edit.workspace-edit';
import { NewSubfileFormValues, SUBFILE_ROWS, SubfileRow, newSubfileFormValues, readNewSubfileForm } from '../dspf-edit.webview/dspf-edit.new-subfile-form';
import { showHiddenFieldsWindow } from './dspf-edit.hidden-fields-window';

/**
 * The "Subfile Settings" window of a subfile control record: the subfile keywords it has, with
 * their values and indicators, and below them the ones that can be added. Picking one asks for its
 * values, starting from the ones it has; its trash button removes it. "Hidden Fields..." opens that
 * window. After each change the list comes back, refreshed, until it's closed with Escape. Opened
 * from the record's right-click in the tree and from the preview's Actions menu.
 *
 * The keywords, their values and the checks are the ones of the Configuration panel's Subfiles form.
 */

// INTERFACES AND TYPES

type ListItem = vscode.QuickPickItem & { row?: SubfileRow; locked?: boolean; hiddenFields?: boolean };
type ListPick = { item: ListItem; remove: boolean };

const EDIT_BUTTON: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Set/change' };
const REMOVE_BUTTON: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Remove' };

/** The form's rows that are keywords: the program's fields are in the Hidden Fields window. */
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
 * Shows the record's subfile settings until the window is closed.
 * @param recordName - The subfile control record
 */
export async function showSubfileSettingsWindow(recordName: string): Promise<void> {
    try {
        let focus: string | undefined;
        while (true) {
            const { document } = checkForEditorAndDocument();
            const subfile = document && readSubfile(linesOf(document), recordName, getNewSubfileSettings());
            if (!document || !subfile) {
                return;
            };

            const pick = await showSettingsList(recordName, subfileSettingItems(subfile), focus);
            if (!pick) {
                return;
            };
            focus = pick.item.row?.title;

            if (pick.item.hiddenFields) {
                await showHiddenFieldsWindow(recordName);
            } else if (pick.item.row) {
                await changeRow(document, recordName, subfile, pick.item.row, pick.remove);
            };
        };
    } catch (error) {
        console.error('Error in subfile settings window:', error);
        vscode.window.showErrorMessage('An error occurred while changing the subfile settings.');
    };
};

/** The settings' entry a row is about: 'end' for SFLEND. */
const idOf = (row: SubfileRow) => row.controls[0].key.split('.')[0] as SubfileKeywordId;

/** Whether the record has the row's keyword. */
function isInRecord(subfile: SubfileInSource, row: SubfileRow): boolean {
    const id = idOf(row);
    return id === 'size' ? subfile.settings.size !== '' || subfile.settings.page !== ''
        : id === 'display' ? subfile.hasDisplay
        : newSubfileFormValues(subfile.settings)[row.include!] === true;
};

/** The window's list: the keywords the record has, the ones it doesn't, and its hidden fields. */
export function subfileSettingItems(subfile: SubfileInSource): ListItem[] {
    const values = newSubfileFormValues(subfile.settings);
    const has = KEYWORD_ROWS.filter(row => isInRecord(subfile, row));
    const others = KEYWORD_ROWS.filter(row => !has.includes(row));

    const present = has.map((row): ListItem => {
        const id = idOf(row);
        const reason = subfile.locked[id] ?? (id === 'size' ? subfile.locked.page : undefined);
        const texts = (id === 'size' ? ['size' as const, 'page' as const].filter(key => subfile.settings[key]) : [id])
            .map(key => subfileKeywordText(subfile.settings, key));
        const hasCondition = row.controls.some(control => control.kind === 'indicator');
        return {
            row,
            locked: !!reason,
            label: `${reason ? '$(lock)' : '$(check)'} ${texts.join(' ')}`,
            description: [
                hasCondition ? String(values[`${id}.condition`]) || 'No indicator' : '',
                id === 'size' ? SIZE_DESCRIPTION : row.description
            ].filter(Boolean).join('  ·  '),
            ...(reason ? { detail: reason } : {}),
            buttons: reason ? [] : row.include ? [EDIT_BUTTON, REMOVE_BUTTON] : [EDIT_BUTTON]
        };
    });

    return [
        { label: 'In the record', kind: vscode.QuickPickItemKind.Separator },
        ...present,
        ...(others.length > 0 ? [{ label: 'Can be added', kind: vscode.QuickPickItemKind.Separator }] : []),
        ...others.map((row): ListItem => ({
            row, label: `$(add) ${row.title}`, description: idOf(row) === 'size' ? SIZE_DESCRIPTION : row.description
        })),
        { label: 'Fields', kind: vscode.QuickPickItemKind.Separator },
        { label: '$(eye-closed) Hidden Fields...', description: 'The ones these keywords use, and the program\'s own', hiddenFields: true }
    ];
};

/**
 * Shows the list and resolves to what was picked, or undefined when closed.
 * @param focus - The title of the row to start on: the one worked on last
 */
function showSettingsList(recordName: string, items: ListItem[], focus: string | undefined): Promise<ListPick | undefined> {
    return new Promise(resolve => {
        const quickPick = vscode.window.createQuickPick<ListItem>();
        quickPick.items = items;
        const focused = items.find(item => focus !== undefined && item.row?.title === focus);
        if (focused) {
            quickPick.activeItems = [focused];
        };
        quickPick.title = `Subfile settings of record ${recordName}`;
        quickPick.placeholder = 'Select a keyword to change or add it — Escape to close';
        quickPick.matchOnDescription = true;
        quickPick.ignoreFocusOut = true;

        let settled = false;
        const finish = (result: ListPick | undefined) => {
            if (settled) {
                return;
            };
            settled = true;
            resolve(result);
            quickPick.hide();
        };
        quickPick.onDidAccept(() => {
            const item = quickPick.selectedItems[0];
            // One that can only be changed in the source: the list says why, and stays.
            if (item && !item.locked) {
                finish({ item, remove: false });
            };
        });
        quickPick.onDidTriggerItemButton(event => finish({ item: event.item, remove: event.button === REMOVE_BUTTON }));
        quickPick.onDidHide(() => {
            finish(undefined);
            quickPick.dispose();
        });
        quickPick.show();
    });
};

// CHANGING A KEYWORD

/** The row's values to start asking from, for a keyword being added or changed. */
export function startingValues(subfile: SubfileInSource, row: SubfileRow): NewSubfileFormValues {
    const values = newSubfileFormValues(subfile.settings);
    if (row.include) {
        // SFLDROP and SFLFOLD must use the same key.
        const other = { drop: 'fold', fold: 'drop' }[idOf(row) as string];
        if (other && !values[row.include] && values[`${other}.include`]) {
            values[`${idOf(row)}.key`] = values[`${other}.key`];
        };
        values[row.include] = true;
    };
    return values;
};

/** The values with one of them changed. SFLDROP's key is also SFLFOLD's, if the record has both. */
export function withValue(subfile: SubfileInSource, values: NewSubfileFormValues, key: string, value: string): NewSubfileFormValues {
    const other = { 'drop.key': 'fold', 'fold.key': 'drop' }[key];
    const changesOther = other && values[`${other}.include`] === true && !subfile.locked[other as SubfileKeywordId];
    return { ...values, [key]: value, ...(changesOther ? { [`${other}.key`]: value } : {}) };
};

/** What the values change in the record, or what's wrong with them, by control. */
export function readSubfileChanges(
    lines: string[],
    recordName: string,
    subfile: SubfileInSource,
    values: NewSubfileFormValues
): { changes: SubfileChanges; errors?: undefined } | { changes?: undefined; errors: Record<string, string> } {
    const { settings, errors } = readNewSubfileForm(values, newSubfileFormValues(subfile.settings));
    if (!settings) {
        return { errors };
    };
    const problems = findSubfileNameProblems(lines, recordName, settings);
    return Object.keys(problems).length > 0 ? { errors: problems } : { changes: { settings, removedFields: [] } };
};

/** Asks for the values of a row's keyword and writes it, or removes it. */
async function changeRow(document: vscode.TextDocument, recordName: string, subfile: SubfileInSource, row: SubfileRow, remove: boolean): Promise<void> {
    const lines = linesOf(document);
    const errorsOf = (values: NewSubfileFormValues): Record<string, string> => readSubfileChanges(lines, recordName, subfile, values).errors ?? {};
    let values = startingValues(subfile, row);

    if (remove) {
        values[row.include!] = false;
    } else {
        // What no answer here can correct is said before asking.
        const pageError = idOf(row) === 'size' ? undefined : errorsOf(values).page;
        if (pageError) {
            vscode.window.showWarningMessage(`${row.title}: ${pageError}`);
            return;
        };
        for (const [index, { key, label, kind, options }] of row.controls.entries()) {
            const title = `${row.title} — ${label}${row.controls.length > 1 ? ` (${index + 1}/${row.controls.length})` : ''}`;
            const answer = kind === 'select'
                ? await askOption(title, options ?? [], String(values[key]))
                : await vscode.window.showInputBox({
                    title,
                    prompt: PROMPTS[kind],
                    value: String(values[key]),
                    ignoreFocusOut: true,
                    validateInput: text => errorsOf(withValue(subfile, values, key, text))[key] ?? null
                });
            if (answer === undefined) {
                return;
            };
            values = withValue(subfile, values, key, answer);
        };
    };

    const { changes, errors } = readSubfileChanges(lines, recordName, subfile, values);
    if (!changes) {
        vscode.window.showWarningMessage(`${row.title} was not changed: ${Object.values(errors)[0]}`);
        return;
    };
    changes.addDisplay = idOf(row) === 'display';
    const isNew = !isInRecord(subfile, row);
    if (await write(document, lines, recordName, changes)) {
        vscode.window.showInformationMessage(`${row.title} ${remove ? 'removed from' : isNew ? 'added to' : 'changed on'} record ${recordName}.`);
    };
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
 * @returns Whether anything was written
 */
async function write(document: vscode.TextDocument, lines: string[], recordName: string, changes: SubfileChanges): Promise<boolean> {
    const unused = fieldsLeftUnused(lines, recordName, changes.settings);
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
        return false;
    };

    const newLines = withSharedModel(() => applySubfileChanges(lines, recordName, changes, getNewSubfileSettings()));
    const edit = lineEdit(document, lines, newLines);
    return !!edit && await applyWorkspaceEdit(edit, 'change the subfile settings');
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
