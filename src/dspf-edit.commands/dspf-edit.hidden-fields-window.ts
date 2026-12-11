/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.hidden-fields-window.ts
*/

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { DdsField, FieldInfo, findRecord } from '../dspf-edit.model/dspf-edit.model';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { collectNewHiddenField, insertNewField } from './dspf-edit.edit-field';

/**
 * The "Hidden Fields" window of a record: its hidden fields (H), with their definitions, and
 * "Add Hidden Field...". Picking a field offers Edit Field, Copy and Remove; its pencil and trash
 * buttons go straight to Edit Field and Remove. After each one the list comes back, refreshed,
 * until it's closed with Escape. Opened from the record's right-click
 * in the tree and from the preview's Actions menu.
 */

// INTERFACES AND TYPES

type FieldAction = 'edit-field' | 'copy-field' | 'remove-element';
type ListPick = vscode.QuickPickItem & { add?: boolean; fieldName?: string; action?: FieldAction };

const EDIT_BUTTON: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Edit field' };
const REMOVE_BUTTON: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Remove' };

// COMMAND REGISTRATION

/**
 * Registers the "Hidden Fields" command.
 * @param context - The VS Code extension context
 */
export function hiddenFieldsWindow(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('dspf-edit.hidden-fields', async (node: DdsNode) => {
            if (node?.ddsElement?.kind !== 'record') {
                vscode.window.showWarningMessage('Select a record to see its hidden fields.');
                return;
            };
            await showHiddenFieldsWindow(node.ddsElement.name);
        })
    );
};

// WINDOW

/**
 * Shows the record's hidden fields until the window is closed.
 * @param recordName - The record whose hidden fields are listed
 */
export async function showHiddenFieldsWindow(recordName: string): Promise<void> {
    try {
        let focus: string | undefined;
        while (true) {
            const { editor } = checkForEditorAndDocument();
            if (!editor) {
                return;
            };
            parseDocument(editor.document.getText());
            const recordInfo = findRecord(recordName);
            if (!recordInfo) {
                return;
            };

            const pick = await showHiddenFieldList(recordName, hiddenFieldsOf(recordName), focus);
            if (!pick) {
                return;
            };

            if (pick.add) {
                const newField = await collectNewHiddenField(recordName);
                if (newField) {
                    await insertNewField(editor, { name: recordName }, newField.line);
                    vscode.window.showInformationMessage(`Hidden field '${newField.name}' added to record '${recordName}'.`);
                    focus = newField.name;
                };
                continue;
            };

            focus = pick.fieldName;
            if (pick.action) {
                await runFieldAction(recordName, pick.fieldName!, pick.action);
            } else {
                await showFieldActions(recordName, pick.fieldName!);
            };
        };
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        vscode.window.showErrorMessage(`Failed to show the hidden fields: ${errorMessage}`);
        console.error('Error in hidden fields window:', error);
    };
};

/** The record's hidden fields, in alphabetical order. */
function hiddenFieldsOf(recordName: string): FieldInfo[] {
    return (findRecord(recordName)?.fields ?? [])
        .filter(field => (field.usage || '').toUpperCase() === 'H')
        .sort((a, b) => a.name.localeCompare(b.name));
};

/** How a hidden field's definition reads in the list: "10A", "4S 0", "Referenced". */
function definitionText(field: FieldInfo): string {
    if (field.referenced) {
        return 'Referenced';
    };
    const type = (field.type || 'A').toUpperCase();
    const isNumeric = type !== 'A' && field.decimals !== undefined;
    return `${field.length}${type}${isNumeric ? ` ${field.decimals}` : ''}`;
};

/** The record keywords that name the field as a parameter (&NAME), e.g. "RTNCSRLOC(&RCD &FLD)". */
function recordKeywordsUsing(recordName: string, fieldName: string): string[] {
    const pattern = new RegExp(`&${fieldName.replace(/[$#@]/g, '\\$&')}(?![A-Z0-9@#$_])`, 'i');
    return (findRecord(recordName)?.attributes ?? [])
        .map(attribute => attribute.value)
        .filter(value => pattern.test(value));
};

/**
 * Shows the list and resolves to what was picked, or undefined when closed.
 * @param focus - The field to start on: the one worked on last
 */
function showHiddenFieldList(recordName: string, fields: FieldInfo[], focus: string | undefined): Promise<ListPick | undefined> {
    const items: ListPick[] = [
        { label: '$(add) Add Hidden Field...', add: true },
        { label: fields.length > 0 ? 'Hidden fields' : 'No hidden fields yet', kind: vscode.QuickPickItemKind.Separator },
        ...fields.map(field => {
            const keywords = (field.attributes ?? []).map(attribute => attribute.value);
            const usedBy = recordKeywordsUsing(recordName, field.name);
            const item: ListPick = {
                label: `$(eye-closed) ${field.name}`,
                description: [definitionText(field), ...keywords].join('  '),
                fieldName: field.name,
                buttons: [EDIT_BUTTON, REMOVE_BUTTON]
            };
            if (usedBy.length > 0) {
                item.detail = `Used by ${usedBy.join(', ')}`;
            };
            return item;
        })
    ];

    return new Promise(resolve => {
        const quickPick = vscode.window.createQuickPick<ListPick>();
        quickPick.items = items;
        const focused = items.find(item => item.fieldName === focus);
        if (focused) {
            quickPick.activeItems = [focused];
        };
        quickPick.title = `Hidden fields of record ${recordName}`;
        quickPick.placeholder = 'Select a field to change it, or add one — Escape to close';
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
        quickPick.onDidAccept(() => finish(quickPick.selectedItems[0]));
        quickPick.onDidTriggerItemButton(event => finish({
            ...event.item,
            action: event.button === REMOVE_BUTTON ? 'remove-element' : 'edit-field'
        }));
        quickPick.onDidHide(() => {
            finish(undefined);
            quickPick.dispose();
        });
        quickPick.show();
    });
};

/**
 * Offers what can be done with one hidden field, and runs it with the same command as the tree's
 * right-click. Escape goes back to the list.
 */
async function showFieldActions(recordName: string, fieldName: string): Promise<void> {
    const options: (vscode.QuickPickItem & { action: FieldAction })[] = [
        { label: '$(edit) Edit Field...', description: 'Name, kind and size', action: 'edit-field' },
        { label: '$(copy) Copy...', description: 'To this record or another one', action: 'copy-field' },
        { label: '$(trash) Remove...', action: 'remove-element' }
    ];
    const selection = await vscode.window.showQuickPick(options, {
        title: `Hidden field ${fieldName}`,
        placeHolder: 'Select an action — Escape to go back',
        ignoreFocusOut: true
    });
    if (selection) {
        await runFieldAction(recordName, fieldName, selection.action);
    };
};

/** Runs one of the tree's field commands on the field. */
async function runFieldAction(recordName: string, fieldName: string, action: FieldAction): Promise<void> {
    const node = fieldNode(recordName, fieldName);
    if (!node) {
        return;
    };
    await vscode.commands.executeCommand(`dspf-edit.${action}`, node);
};

/**
 * A tree node for the field, built from the source as it is now (the tree itself may not have
 * caught up with the last edit yet), to run the tree's own field commands on it.
 */
function fieldNode(recordName: string, fieldName: string): DdsNode | undefined {
    const { editor } = checkForEditorAndDocument();
    if (!editor) {
        return undefined;
    };
    const field = parseDocument(editor.document.getText()).find((element): element is DdsField =>
        element.kind === 'field' && element.recordname === recordName && element.name.toUpperCase() === fieldName.toUpperCase());
    return field ? new DdsNode(field.name, vscode.TreeItemCollapsibleState.None, field) : undefined;
};
