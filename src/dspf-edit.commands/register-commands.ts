/*
    Christian Larsen, 2025
    "Display file DDS edit"
    commands/register-commands.ts
*/

import * as vscode from 'vscode';
import { DdsTreeProvider } from '../dspf-edit.providers/dspf-edit.providers';

import { changePosition } from './dspf-edit.change-position';
import { centerPosition } from './dspf-edit.center';
import { editConstant, addConstant } from './dspf-edit.edit-constant';
import { registerFieldCommands } from './dspf-edit.edit-field';
import { viewStructure } from './dspf-edit.view-structure';
import { copyRecord } from './dspf-edit.copy-record';
import { deleteRecord } from './dspf-edit.delete-record';
import { newRecord } from './dspf-edit.new-record';
import { displaySizes } from './dspf-edit.display-sizes';
import { goToLineHandler } from './dspf-edit.goto-line';
import { addButtons } from './dspf-edit.add-buttons';
import { addCommandsRecord } from './dspf-edit.add-commands-record';
import { addColor } from './dspf-edit.add-color';
import { addAttribute } from './dspf-edit.add-attribute';
import { addKeyCommand } from './dspf-edit.add-keys';
import { addSflDropSflFold } from './dspf-edit.sfldrop-sflfold';
import { addOverlaySflEnd } from './dspf-edit.overlay-sflend';
import { addCursorLocation } from './dspf-edit.cursor-location';
import { addSubfileRecordNumber } from './dspf-edit.subfile-record-number';
import { subfileColumns } from './dspf-edit.subfile-columns';
import { selectionFieldChoices } from './dspf-edit.selection-field';
import { addChginpdft } from './dspf-edit.add-chginpdft';
import { setReferenceFile } from './dspf-edit.set-reference-file';
import { addValidityCheck } from './dspf-edit.add-validity-check';
import { keyingOptions } from './dspf-edit.keying-options';
import { splitFieldLines } from './dspf-edit.split-field-lines';
import { editingKeywords } from './dspf-edit.add-editing-keywords';
import { addErrorMessage } from './dspf-edit.add-error-messages';
import { addIndicators } from './dspf-edit.add-indicators';
import { fillConstant } from './dspf-edit.fill-constant';
import { windowResize, windowPosition } from './dspf-edit.window-resize';
import { windowTitle } from './dspf-edit.window-title';
import { sortElements } from './dspf-edit.sort-elements';
import { subfileSettings } from './dspf-edit.subfile-settings';
import { hiddenFieldsWindow } from './dspf-edit.hidden-fields-window';
import { copyField } from './dspf-edit.copy-field';
import { removeElement } from './dspf-edit.remove-element';
import { removeAttribute } from './dspf-edit.remove-attribute';
import { renameField, renameRecord } from './dspf-edit.rename';
import { previewRecord } from './dspf-edit.preview-record';
import { resolveReferencedFieldCommand, resolveAllReferencedFieldsCommand } from './dspf-edit.resolve-referenced-field';
import { PreviewColorsPanel } from '../dspf-edit.webview/dspf-edit.preview-colors-panel';
import { RecordPreviewPanel } from '../dspf-edit.webview/dspf-edit.record-preview-panel';
import { resetPreviewColors } from '../dspf-edit.utils/dspf-edit.preview-colors';

export const commands = [
    { name: 'viewStructure', handler: viewStructure, needsTreeProvider: true },
    { name: 'previewRecord', handler: previewRecord, needsTreeProvider: true },
    { name: 'addConstant', handler: addConstant, needsTreeProvider: false },
    { name: 'editConstant', handler: editConstant, needsTreeProvider: false },
    { name: 'registerFieldCommands', handler: registerFieldCommands, needsTreeProvider: false },
    { name: 'changePosition', handler: changePosition, needsTreeProvider: false },
    { name: 'centerPosition', handler: centerPosition, needsTreeProvider: false },
    { name: 'copyRecord', handler: copyRecord, needsTreeProvider: false },
    { name: 'deleteRecord', handler: deleteRecord, needsTreeProvider: false },
    { name: 'newRecord', handler: newRecord, needsTreeProvider: false },
    { name: 'displaySizes', handler: displaySizes, needsTreeProvider: false },
    { name: 'goToLine', handler: goToLineHandler, needsTreeProvider: false },
    { name: 'addButtons', handler: addButtons, needsTreeProvider: false },
    { name: 'addCommandsRecord', handler: addCommandsRecord, needsTreeProvider: false },
    { name: 'addColor', handler: addColor, needsTreeProvider: false },
    { name: 'addAttribute', handler: addAttribute, needsTreeProvider: false },
    { name: 'addKey', handler: addKeyCommand, needsTreeProvider: false },
    { name: 'addSflDropSflFold', handler: addSflDropSflFold, needsTreeProvider: false },
    { name: 'addOverlaySflEnd', handler: addOverlaySflEnd, needsTreeProvider: false },
    { name: 'addCursorLocation', handler: addCursorLocation, needsTreeProvider: false },
    { name: 'addSubfileRecordNumber', handler: addSubfileRecordNumber, needsTreeProvider: false },
    { name: 'subfileSettings', handler: subfileSettings, needsTreeProvider: false },
    { name: 'subfileColumns', handler: subfileColumns, needsTreeProvider: false },
    { name: 'selectionFieldChoices', handler: selectionFieldChoices, needsTreeProvider: false },
    { name: 'addChginpdft', handler: addChginpdft, needsTreeProvider: false },
    { name: 'setReferenceFile', handler: setReferenceFile, needsTreeProvider: false },
    { name: 'addValidityCheck', handler: addValidityCheck, needsTreeProvider: false },
    { name: 'keyingOptions', handler: keyingOptions, needsTreeProvider: false },
    { name: 'splitFieldLines', handler: splitFieldLines, needsTreeProvider: false },
    { name: 'addEditingKeywords', handler: editingKeywords, needsTreeProvider: false },
    { name: 'addErrorMessage', handler: addErrorMessage, needsTreeProvider: false },
    { name: 'addIndicators', handler: addIndicators, needsTreeProvider: false },
    { name: 'fillConstant', handler: fillConstant, needsTreeProvider: false },
    { name: 'windowResize', handler: windowResize, needsTreeProvider: false },
    { name: 'windowPosition', handler: windowPosition, needsTreeProvider: false },
    { name: 'windowTitle', handler: windowTitle, needsTreeProvider: false },
    { name: 'sortElements', handler: sortElements, needsTreeProvider: false },
    { name: 'hiddenFieldsWindow', handler: hiddenFieldsWindow, needsTreeProvider: false },
    { name: 'copyField', handler: copyField, needsTreeProvider: false },
    { name: 'removeElement', handler: removeElement, needsTreeProvider: false },
    { name: 'removeAttribute', handler: removeAttribute, needsTreeProvider: false },
    { name: 'renameField', handler: renameField, needsTreeProvider: false },
    { name: 'renameRecord', handler: renameRecord, needsTreeProvider: false },
    { name: 'resolveReferencedField', handler: resolveReferencedFieldCommand, needsTreeProvider: true },
    { name: 'resolveAllReferencedFields', handler: resolveAllReferencedFieldsCommand, needsTreeProvider: true }

];

/**
 * Register all commands defined
 * @param context - Context
 * @param treeProvider - Tree Provider
 * @param commands - List of commands to register
 */
export function registerCommands(
    context: vscode.ExtensionContext,
    treeProvider: DdsTreeProvider
) {
    commands.forEach(cmd => {
        if (cmd.needsTreeProvider) {
            (cmd.handler as (ctx: vscode.ExtensionContext, tp: DdsTreeProvider) => void)(context, treeProvider);
        } else {
            (cmd.handler as (ctx: vscode.ExtensionContext) => void)(context);
        };
    });

    context.subscriptions.push(
        vscode.commands.registerCommand('dspf-edit.filterTreeView', () => {
            treeProvider.showFilterMenu();
        }),

        vscode.commands.registerCommand('dspf-edit.collapse-tree', () => treeProvider.collapseToRecords()),

        vscode.commands.registerCommand('dspf-edit.showAllElements', () => {
            treeProvider.showAll();
        }),

        vscode.commands.registerCommand('dspf-edit.hideAllElements', () => {
            treeProvider.hideAll();
        }),

        vscode.commands.registerCommand('dspf-edit.toggleFields', () => {
            treeProvider.toggleVisibility('field');
        }),

        vscode.commands.registerCommand('dspf-edit.toggleConstants', () => {
            treeProvider.toggleVisibility('constant');
        }),

        vscode.commands.registerCommand('dspf-edit.reset-preview-colors', async () => {
            const resetAny = await resetPreviewColors();
            RecordPreviewPanel.refreshTheme();
            vscode.window.showInformationMessage(
                resetAny
                    ? 'DSPF Edit: preview colors reset to default.'
                    : 'DSPF Edit: preview colors were already at their default.'
            );
        }),

        vscode.commands.registerCommand('dspf-edit.configure-preview-colors', async (from?: unknown) => {
            // The preview's Configuration button opens the panel as it was left; the command, which
            // is named after the colors, with them open.
            await PreviewColorsPanel.show(from === 'configuration' ? [] : ['groupPreview', 'colors']);
        })

    );

};

