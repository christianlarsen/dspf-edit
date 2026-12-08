/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.run-command.ts
*/

import * as vscode from 'vscode';
import { checkForEditorAndDocument } from './dspf-edit.document';

/** The DDS editor and document a command works on. */
export interface DdsEditorContext {
    editor: vscode.TextEditor;
    document: vscode.TextDocument;
};

/**
 * Runs a command's work against the current DDS editor, with the checks every command needs:
 *  - no DDS editor open: says so ("No DDS editor found.") and does nothing;
 *  - anything thrown: logged, and shown to the user as "An error occurred while <action>."
 *
 * Usage:
 *     await runWithDdsEditor('renaming the field', async ({ editor, document }) => {
 *         ...
 *     });
 *
 * @param action - What the command does, as it reads after "while" (e.g. "renaming the field")
 * @param work - The command's own work; it gets the editor and its document
 */
export async function runWithDdsEditor(action: string, work: (context: DdsEditorContext) => Promise<unknown>): Promise<void> {
    const { editor, document } = checkForEditorAndDocument();
    if (!document || !editor) {
        return;
    };

    try {
        await work({ editor, document });
    } catch (error) {
        console.error(`Error ${action}:`, error);
        vscode.window.showErrorMessage(`An error occurred while ${action}.`);
    };
};
