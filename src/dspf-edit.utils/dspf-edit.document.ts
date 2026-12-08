/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.document.ts
*/

// The DDS document being edited: which documents are DDS (or menu) sources, the current DDS
// editor, and refreshing the tree view when the source changes.

import * as vscode from 'vscode';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { DdsTreeProvider } from '../dspf-edit.providers/dspf-edit.providers';
import { ExtensionState } from '../dspf-edit.states/state';
import { MENU_DDS_EXTENSION, getMenuMemberKind, findCmdPromptConstantLine } from './dspf-edit.menu';

/**
 * Determines if a document is a DDS file based on its extension.
 * @param document - The VS Code text document to check
 * @returns True if the document has a DDS file extension
 */
export function isDdsFile(document: vscode.TextDocument): boolean {
    // A menu image (MNUDDS) is a display file too, so it gets the same tree and preview
    const ddsExtensions = ['.dspf', MENU_DDS_EXTENSION];
    return ddsExtensions.some(ext => document.fileName.toLowerCase().endsWith(ext));
};

/** True if the document is a menu image (MNUDDS member). */
export function isMenuImageDocument(document: vscode.TextDocument): boolean {
    return getMenuMemberKind(document.uri.path) === 'dds';
};

/**
 * True if the given line is the menu's command line prompt constant (the one after SDA's
 * "A* CMDPROMPT" comment), which the menu needs and must not be deleted.
 */
export function isMenuCmdPromptLine(document: vscode.TextDocument, lineIndex: number): boolean {
    if (!isMenuImageDocument(document)) {
        return false;
    };
    const lines = document.getText().split(/\r?\n/);
    return findCmdPromptConstantLine(lines) === lineIndex;
};

/**
 * Updates the DDS tree provider with parsed elements from the current document.
 * Handles errors gracefully by showing error messages and clearing the tree.
 * @param treeProvider - The DDS tree provider to update
 * @param document - Optional VS Code document to parse (uses active editor if not provided)
 */
export function updateTreeProvider(treeProvider: DdsTreeProvider, document?: vscode.TextDocument) {
    try {
        if (document && isDdsFile(document)) {
            const text = document.getText();
            const elements = parseDocument(text);
            treeProvider.setElements(elements);
        } else {
            treeProvider.setElements([]);
        };
        treeProvider.refresh();
    } catch (error) {
        console.error('Error updating DDS tree:', error);
        vscode.window.showErrorMessage('Error parsing DDS file');
        treeProvider.setElements([]);
        treeProvider.refresh();
    };
};

export function debounceUpdate(treeProvider: DdsTreeProvider, document?: vscode.TextDocument) {
    if (ExtensionState.updateTimeout) {
        clearTimeout(ExtensionState.updateTimeout);
    };
    ExtensionState.updateTimeout = setTimeout(() => {
        updateTreeProvider(treeProvider, document);
    }, 150);
};

export function generateIfDds(
    treeProvider: DdsTreeProvider,
    doc?: vscode.TextDocument,
    editor?: vscode.TextEditor
) {
    if (doc && doc.languageId === 'dds.dspf') {
        ExtensionState.lastDdsDocument = doc;
        ExtensionState.lastDdsEditor = editor;
        debounceUpdate(treeProvider, doc);
    } else if (ExtensionState.lastDdsDocument) {
        debounceUpdate(treeProvider, ExtensionState.lastDdsDocument);
    };
};

/**
 * Retrieves the current DDS editor and its associated document from extension state.
 * Validates that both are available before proceeding.
 * @returns An object containing the active DDS editor and document, or undefined if not found.
 */
export function checkForEditorAndDocument() : { editor : vscode.TextEditor | undefined, document :vscode.TextDocument | undefined } {

    const editor = ExtensionState.lastDdsEditor;
    const document = editor?.document ?? ExtensionState.lastDdsDocument;
    if (!document || !editor) {
        vscode.window.showErrorMessage('No DDS editor found.');
        return { editor: undefined, document: undefined};
    };

    return { editor, document };
};

/** Nudges the cursor so the tree and preview pick up the edit, as every command here does. */
export async function nudgeCursor(): Promise<void> {
    await vscode.commands.executeCommand('cursorRight');
    await vscode.commands.executeCommand('cursorLeft');
};
