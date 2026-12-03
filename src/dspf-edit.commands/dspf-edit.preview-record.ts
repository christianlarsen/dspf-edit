/*
    Christian Larsen, 2025
    "RPG structure"
    dspf-edit.preview-record.ts
*/

import * as vscode from 'vscode';
import { DdsNode, DdsTreeProvider } from '../dspf-edit.providers/dspf-edit.providers';
import { fieldsPerRecords, getRecordSize, getDefaultSize } from '../dspf-edit.model/dspf-edit.model';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.helper';
import { RecordPreviewPanel } from '../dspf-edit.webview/dspf-edit.record-preview-panel';

/**
 * Registers the "Preview Screen Layout" command for DDS records, and keeps the preview panel
 * (when open) following the tree selection: clicking a different record retargets it, and clicking
 * a field/constant highlights it in the preview (retargeting first if it belongs to another record).
 * @param context - The VS Code extension context
 * @param treeProvider - The tree provider, used to refresh the preview when the DDS source is re-parsed
 */
export function previewRecord(context: vscode.ExtensionContext, treeProvider: DdsTreeProvider): void {
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.preview-record", (node: DdsNode) => {
            handlePreviewRecordCommand(node, treeProvider, showRecordInMainPreview);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.preview-record-new-tab", (node: DdsNode) => {
            handlePreviewRecordCommand(node, treeProvider, showRecordInOwnTab);
        })
    );

    // Used by double-clicking an overlay, with just the record's name: goes to the record's own
    // tab if it has one, as selecting it in the tree does.
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.preview-record-by-name", (recordName: string) => {
            showRecordInPreview(recordName, treeProvider);
        })
    );

    // Invoked by the "Preview (DSPF-edit)" CodeLens (see dspf-edit.record-codelens-provider.ts)
    // with just the record's name, rather than a tree node.
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.preview-record-main-by-name", (recordName: string) => {
            showRecordInMainPreview(recordName, treeProvider);
        })
    );

    // Invoked by the "Preview in New Tab" CodeLens, also with just the record's name.
    context.subscriptions.push(
        vscode.commands.registerCommand("dspf-edit.preview-record-new-tab-by-name", (recordName: string) => {
            showRecordInOwnTab(recordName, treeProvider);
        })
    );

    const treeView = treeProvider.getTreeView();
    if (treeView) {
        context.subscriptions.push(
            treeView.onDidChangeSelection(event => {
                try {
                    const element = event.selection[0]?.ddsElement;
                    if (element?.kind === 'record') {
                        followRecord(element.name, treeProvider);
                    } else if (element?.kind === 'field' || element?.kind === 'constant') {
                        if (RecordPreviewPanel.isTreeSync(element.lineIndex)) {
                            return;
                        };
                        // The main preview already showing the record isn't brought forward
                        if (element.recordname !== RecordPreviewPanel.getCurrentRecordName() || RecordPreviewPanel.showOwnTab(element.recordname)) {
                            followRecord(element.recordname, treeProvider);
                        };
                        RecordPreviewPanel.selectLineIfOpen(element.recordname, element.lineIndex);
                    };
                } catch (error) {
                    console.error('Error updating record preview on selection change:', error);
                };
            })
        );
    };
};

/**
 * Shows the record selected in the tree in its own tab, or in the main preview panel if it's open.
 * Never opens a preview.
 * @param recordName - Name of the record selected, or of the selected field/constant's record
 * @param treeProvider - The tree provider, whose refresh event drives the panel's updates
 */
function followRecord(recordName: string, treeProvider: DdsTreeProvider): void {
    if (!RecordPreviewPanel.showOwnTab(recordName) && RecordPreviewPanel.isOpen()) {
        showRecordInPreview(recordName, treeProvider);
    };
};

/**
 * Handles the preview commands: opens (or reveals) the preview panel for the selected record.
 * @param node - The DDS node containing the record to preview
 * @param treeProvider - The tree provider, whose refresh event drives the panel's updates
 * @param show - How to show the record: in the main preview panel or in its own tab
 */
function handlePreviewRecordCommand(
    node: DdsNode,
    treeProvider: DdsTreeProvider,
    show: (recordName: string, treeProvider: DdsTreeProvider) => void
): void {
    try {
        if (!node || !node.ddsElement) {
            vscode.window.showWarningMessage("No record selected to preview.");
            return;
        };

        const element = node.ddsElement;

        if (element.kind !== "record") {
            vscode.window.showWarningMessage("Only records can be previewed.");
            return;
        };

        const { document } = checkForEditorAndDocument();
        if (!document) {
            return;
        };

        show(element.name, treeProvider);

    } catch (error) {
        console.error('Error previewing record:', error);
        vscode.window.showErrorMessage(`An error occurred while previewing the record: ${error instanceof Error ? error.message : String(error)}`);
    };
};

/**
 * Shows the given record in its own tab if it has one, or else in the main preview panel, creating it
 * if needed, and keeps it refreshed on every subsequent tree/model refresh.
 * @param recordName - Name of the record to preview
 * @param treeProvider - The tree provider, whose refresh event drives the panel's updates
 */
function showRecordInPreview(recordName: string, treeProvider: DdsTreeProvider): void {
    if (!RecordPreviewPanel.showOwnTab(recordName)) {
        keepRefreshed(RecordPreviewPanel.getOrCreate(recordName, treeProvider), recordName, treeProvider);
    };
};

/**
 * Shows the given record in the main preview panel, creating it if needed, even when the record has
 * a tab of its own: asking for the preview explicitly (tree command, CodeLens) opens that one.
 * @param recordName - Name of the record to preview
 * @param treeProvider - The tree provider, whose refresh event drives the panel's updates
 */
function showRecordInMainPreview(recordName: string, treeProvider: DdsTreeProvider): void {
    keepRefreshed(RecordPreviewPanel.getOrCreate(recordName, treeProvider), recordName, treeProvider);
};

/**
 * Shows the given record in its own tab, opening it if needed. The other previews stay as they are.
 * @param recordName - Name of the record to preview
 * @param treeProvider - The tree provider, whose refresh event drives the panel's updates
 */
function showRecordInOwnTab(recordName: string, treeProvider: DdsTreeProvider): void {
    if (!RecordPreviewPanel.showOwnTab(recordName)) {
        keepRefreshed(RecordPreviewPanel.createOwnTab(recordName, treeProvider), recordName, treeProvider);
    };
};

/** Shows the record in the panel, now and on every tree/model refresh. */
function keepRefreshed(panel: RecordPreviewPanel, recordName: string, treeProvider: DdsTreeProvider): void {
    const refresh = () => {
        const recordInfo = fieldsPerRecords.find(r => r.record === recordName);
        const size = getRecordSize(recordName) ?? getDefaultSize();
        panel.update(recordInfo, size);
    };

    panel.setRefreshSource(treeProvider.onDidChangeTreeData, refresh);
    refresh();
};
