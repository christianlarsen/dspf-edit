/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.subfile-settings.ts
*/

import * as vscode from 'vscode';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { runWithDdsEditor } from '../dspf-edit.utils/dspf-edit.run-command';
import { SubfileSettingsPanel } from '../dspf-edit.webview/dspf-edit.subfile-settings-panel';

/**
 * Registers the "Subfile Settings" command for subfile control (SFLCTL) records: a window with the
 * record's subfile keywords, indicators and hidden fields (see SubfileSettingsPanel).
 * @param context - The VS Code extension context
 */
export function subfileSettings(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('dspf-edit.subfile-settings', async (node: DdsNode) => {
            await runWithDdsEditor('opening the subfile settings', async ({ document }) => {
                const record = node?.ddsElement;
                if (record?.kind !== 'record' || !record.attributes?.some(attribute => /^SFLCTL\(/i.test(attribute.value.trim()))) {
                    vscode.window.showWarningMessage('Select a subfile control record (SFLCTL) to see its settings.');
                    return;
                };
                SubfileSettingsPanel.show(document, record.name);
            });
        })
    );
};
