/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.display-sizes.ts
*/

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { getAvailableDisplayFormats } from '../dspf-edit.model/dspf-edit.model';
import { applyWorkspaceEdit } from '../dspf-edit.utils/dspf-edit.workspace-edit';
import { STANDARD_DISPLAY_SIZES } from '../dspf-edit.utils/dspf-edit.display-size';
import { planDisplaySizeChange } from '../dspf-edit.utils/dspf-edit.display-size-change';
import { runWithDdsEditor } from '../dspf-edit.utils/dspf-edit.run-command';

// COMMAND REGISTRATION

/**
 * Registers the "Display Sizes..." command: which display sizes the file declares, and which one is
 * the primary (the first in DSPSIZ, the one a display that can show both uses). Adds a size, removes
 * one, or changes the primary — see dspf-edit.display-size-change.ts for what that does to the source.
 * @param context - The VS Code extension context
 */
export function displaySizes(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('dspf-edit.display-sizes', async (node: DdsNode) => {
            await handleDisplaySizesCommand(node);
        })
    );
};

// COMMAND HANDLER

function sizesText(sizes: string[]): string {
    return sizes.map(name => {
        const size = STANDARD_DISPLAY_SIZES.find(s => s.name === name)!;
        return `${size.rows}x${size.cols}`;
    }).join(' and ');
};

interface SizeItem extends vscode.QuickPickItem {
    name: string;
};

const MOVE_UP: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('arrow-up'), tooltip: 'Move up' };
const MOVE_DOWN: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('arrow-down'), tooltip: 'Move down' };

/**
 * Asks which sizes the file declares and in which order, like STRSDA's display size screen: each
 * size checked or not, moved up or down with the arrows on its row. The first checked one is the
 * primary. Undefined when cancelled.
 * @param current - The size names declared now, primary first
 */
function pickDisplaySizes(current: string[]): Promise<string[] | undefined> {
    const order = [...current, ...STANDARD_DISPLAY_SIZES.map(s => s.name).filter(name => !current.includes(name))];
    const quickPick = vscode.window.createQuickPick<SizeItem>();
    quickPick.title = 'Display Sizes: the first one checked is the primary';
    quickPick.placeholder = 'A display that can show both sizes uses the primary one';
    quickPick.canSelectMany = true;
    quickPick.ignoreFocusOut = true;
    quickPick.matchOnDescription = false;

    // Checking a size only records it: redrawing the list then would clear the selection first,
    // and that clear comes back as a change. Only the arrows redraw it, keeping what's checked.
    let checked = new Set(current);
    // The active row shows its arrows: the first one, then the one just moved
    const refresh = (activeName = order[0]) => {
        quickPick.items = order.map((name, index) => {
            const size = STANDARD_DISPLAY_SIZES.find(s => s.name === name)!;
            return { name, label: `${index + 1}   ${size.rows}x${size.cols}`, description: name, buttons: [MOVE_UP, MOVE_DOWN] };
        });
        quickPick.selectedItems = quickPick.items.filter(item => checked.has(item.name));
        quickPick.activeItems = quickPick.items.filter(item => item.name === activeName);
    };
    refresh();

    return new Promise(resolve => {
        let done = false;
        const finish = (result: string[] | undefined) => {
            if (!done) {
                done = true;
                resolve(result);
                quickPick.dispose();
            };
        };
        quickPick.onDidChangeSelection(selection => {
            checked = new Set(selection.map(item => item.name));
        });
        quickPick.onDidTriggerItemButton(event => {
            const index = order.indexOf(event.item.name);
            const target = event.button === MOVE_UP ? index - 1 : index + 1;
            if (target < 0 || target >= order.length) {
                return;
            };
            [order[index], order[target]] = [order[target], order[index]];
            refresh(event.item.name);
        });
        quickPick.onDidAccept(() => {
            const selected = new Set(quickPick.selectedItems.map(item => item.name));
            const picked = order.filter(name => selected.has(name));
            if (picked.length === 0) {
                vscode.window.showWarningMessage('Check at least one display size.');
                return;
            };
            finish(picked);
        });
        quickPick.onDidHide(() => finish(undefined));
        quickPick.show();
    });
};

async function handleDisplaySizesCommand(node: DdsNode): Promise<void> {
    await runWithDdsEditor('changing the display sizes', async ({ editor, document }) => {
        if (node?.ddsElement && node.ddsElement.kind !== 'file') {
            vscode.window.showWarningMessage('Display sizes are changed on the file.');
            return;
        };

        const declared = getAvailableDisplayFormats().map(f => f.name);
        const unknown = declared.filter(name => !STANDARD_DISPLAY_SIZES.some(s => s.name === name));
        if (unknown.length > 0) {
            vscode.window.showWarningMessage(`This file names its display sizes ${unknown.join(', ')}. Only *DS3 (24x80) and *DS4 (27x132) can be changed here.`);
            return;
        };
        // No DSPSIZ: the file is 24x80
        const current = declared.length > 0 ? declared : ['*DS3'];

        const pickedSizes = await pickDisplaySizes(current);
        if (!pickedSizes || pickedSizes.join(',') === current.join(',')) {
            return;
        };
        const picked = { sizes: pickedSizes };

        const lines = document.getText().split(/\r?\n/);
        const plan = planDisplaySizeChange(lines, current, picked.sizes);
        if (plan.refusal) {
            vscode.window.showWarningMessage(plan.refusal);
            return;
        };

        if (plan.removed.length > 0) {
            const answer = await vscode.window.showWarningMessage(
                `Remove ${plan.removed.length === 1 ? 'this line' : `these ${plan.removed.length} lines`} for ${sizesText(current.filter(name => !picked.sizes.includes(name)))}?`,
                { modal: true, detail: plan.removed.join('\n') },
                'Remove'
            );
            if (answer !== 'Remove') {
                return;
            };
        };

        if (!(await replaceChangedLines(editor, lines, plan.lines))) {
            return;
        };

        vscode.window.showInformationMessage(picked.sizes.length === 2
            ? `The file now declares ${sizesText(picked.sizes)}, with ${sizesText([picked.sizes[0]])} as its primary size.`
            : `The file now declares ${sizesText(picked.sizes)} only.`);
    });
};

/**
 * Writes the new source as one edit, from the first line that changes to the last one, so the rest
 * of the document (and the cursor, when it's outside) stays as it was.
 */
async function replaceChangedLines(editor: vscode.TextEditor, before: string[], after: string[]): Promise<boolean> {
    let first = 0;
    while (first < before.length && first < after.length && before[first] === after[first]) {
        first++;
    };
    let lastBefore = before.length - 1;
    let lastAfter = after.length - 1;
    while (lastBefore >= first && lastAfter >= first && before[lastBefore] === after[lastAfter]) {
        lastBefore--;
        lastAfter--;
    };
    if (first > lastBefore && first > lastAfter) {
        return true;
    };

    const document = editor.document;
    const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    const newText = after.slice(first, lastAfter + 1).join(eol);
    const workspaceEdit = new vscode.WorkspaceEdit();

    if (lastBefore < first) {
        // Only lines added: they go in before line `first`
        workspaceEdit.insert(document.uri, new vscode.Position(first, 0), newText + eol);
    } else if (lastAfter < first) {
        // Only lines removed: take them out with their line breaks
        const end = lastBefore + 1 < document.lineCount ? new vscode.Position(lastBefore + 1, 0) : document.lineAt(lastBefore).range.end;
        const start = lastBefore + 1 < document.lineCount || first === 0 ? new vscode.Position(first, 0) : document.lineAt(first - 1).range.end;
        workspaceEdit.delete(document.uri, new vscode.Range(start, end));
    } else {
        workspaceEdit.replace(document.uri, new vscode.Range(first, 0, lastBefore, document.lineAt(lastBefore).text.length), newText);
    };
    return applyWorkspaceEdit(workspaceEdit, 'change the display sizes');
};
