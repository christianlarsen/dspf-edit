/*
    Christian Larsen, 2025
    "Display file DDS edit"
    webview/dspf-edit.preview-colors-panel.ts
*/

import * as vscode from 'vscode';
import { PREVIEW_COLOR_SETTINGS, readColorSetting, resetPreviewColors, setPreviewColor } from '../dspf-edit.utils/dspf-edit.preview-colors';
import { DECIMAL_FORMAT_OPTIONS, DecimalFormat, getDecimalFormat, resetDecimalFormat, setDecimalFormat } from '../dspf-edit.utils/dspf-edit.decimal-format';
import { DATE_SEPARATOR_OPTIONS, DateSeparatorFormat, getDateSeparatorFormat, resetDateSeparatorFormat, setDateSeparatorFormat } from '../dspf-edit.utils/dspf-edit.date-format';
import { getMoveRelativeToFixed, setMoveRelativeToFixed } from '../dspf-edit.utils/dspf-edit.move-settings';
import { getOverlaySubfilePair, setOverlaySubfilePair, getOverlayKeepOnSwitch, setOverlayKeepOnSwitch } from '../dspf-edit.utils/dspf-edit.overlay-settings';
import { resolveDecimalFormatFromSystem, resolveDateSeparatorFormatFromSystem, resolveUserEditDescriptionsFromSystem } from '../dspf-edit.ibmi/dspf-edit.ibmi-integration';
import { resetUserEditDescriptions, setUserEditDescriptions } from '../dspf-edit.utils/dspf-edit.user-edit-codes';
import { RecordPreviewPanel } from './dspf-edit.record-preview-panel';
import { getColumnRulerEnabled, setColumnRulerEnabled } from '../dspf-edit.utils/dspf-edit.column-ruler-settings';
import { NEW_WINDOW_MODE_OPTIONS, NewWindowMode, getNewWindowMode, setNewWindowMode } from '../dspf-edit.utils/dspf-edit.new-window-settings';
import { refreshColumnRuler } from '../dspf-edit.listeners/dspf-edit.column-ruler';
import { getOpenConfigurationSections, setOpenConfigurationSections } from '../dspf-edit.utils/dspf-edit.configuration-sections';
import { DEFAULT_NEW_SUBFILE_SETTINGS, getNewSubfileSettings, setNewSubfileSettings } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { NewSubfileFormValues, newSubfileFormHtml, newSubfileFormValues, readNewSubfileForm } from './dspf-edit.new-subfile-form';
import { DISPLAY_TYPE_OPTIONS, DisplayType, getDisplayType, setDisplayType } from '../dspf-edit.utils/dspf-edit.display-type-settings';

/** The messages the Configuration panel's page posts to the extension. */
type ConfigurationMessage =
    | { type: 'setColor'; key: string; value: string }
    | { type: 'resetColor'; key: string }
    | { type: 'resetAll' }
    | { type: 'setDecimalFormat'; value: DecimalFormat }
    | { type: 'resetDecimalFormat' }
    | { type: 'fetchDecimalFormatFromIBMi' }
    | { type: 'setColumnRuler'; value: boolean }
    | { type: 'setOverlayKeepOnSwitch'; value: boolean }
    | { type: 'setMoveRelativeToFixed'; value: boolean }
    | { type: 'setNewWindowMode'; value: NewWindowMode }
    | { type: 'setDisplayType'; value: DisplayType }
    | { type: 'setOverlaySubfilePair'; value: boolean }
    | { type: 'setDateSeparator'; value: DateSeparatorFormat }
    | { type: 'resetDateSeparator' }
    | { type: 'fetchDateSeparatorFromIBMi' }
    | { type: 'setOpenSections'; value: string[] }
    | { type: 'setNewSubfile'; values: NewSubfileFormValues }
    | { type: 'resetNewSubfile' };

/**
 * The extension's "⚙ Configuration" webview panel. Lets the user pick the record preview's colors
 * visually — a native OS/browser color picker per swatch (`<input type="color">`) instead of
 * typing hex codes by hand — and choose the decimal/thousands-separator convention (US/European)
 * and the date-separator convention (US '/' / European '-') used when previewing EDTCDE()-edited
 * numeric fields, either manually or fetched from the connected IBM i's QDECFMT/QDATSEP system
 * values. Reads and writes straight to the extension's own stored settings (see
 * dspf-edit.utils/dspf-edit.preview-colors.ts, dspf-edit.utils/dspf-edit.decimal-format.ts and
 * dspf-edit.utils/dspf-edit.date-format.ts), so there's no separate state of its own: closing
 * this panel loses nothing, since every change was already saved the moment it was made — and it
 * pushes each change straight to an open record preview panel, if any.
 */
export class PreviewColorsPanel {

    private static current: PreviewColorsPanel | undefined;

    private readonly panel: vscode.WebviewPanel;

    private constructor() {
        this.panel = vscode.window.createWebviewPanel(
            'dspfEditPreviewColors',
            'Configuration',
            { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
            { enableScripts: true }
        );

        this.panel.webview.html = this.getHtml();
        this.panel.webview.onDidReceiveMessage(message => this.onDidReceiveMessage(message));

        // A hidden webview is discarded, and loads the last html it was given when shown again: without
        // this, it would come back with the settings and open sections it had when that html was built.
        let wasVisible = this.panel.visible;
        this.panel.onDidChangeViewState(() => {
            if (this.panel.visible && !wasVisible) {
                this.refresh();
            };
            wasVisible = this.panel.visible;
        });

        this.panel.onDidDispose(() => {
            if (PreviewColorsPanel.current === this) {
                PreviewColorsPanel.current = undefined;
            };
        });
    }

    /**
     * Opens the panel, or reveals/refreshes it if it's already open.
     * @param sections - Ids of groups and sections to open, besides those left open
     */
    static async show(sections: string[] = []): Promise<void> {
        if (sections.length > 0) {
            await setOpenConfigurationSections([...new Set([...getOpenConfigurationSections(), ...sections])]);
        };
        if (PreviewColorsPanel.current) {
            PreviewColorsPanel.current.refresh();
            PreviewColorsPanel.current.panel.reveal(undefined, false);
            return;
        };
        PreviewColorsPanel.current = new PreviewColorsPanel();
    };

    /** Rebuilds the panel's HTML so its swatches reflect the settings' current effective values. */
    private refresh(): void {
        this.panel.webview.html = this.getHtml();
    };

    /**
     * Tells the already-open panel's own script which decimal format radio should be checked.
     * Deliberately not done via `refresh()` (reassigning `webview.html`): VS Code skips the reload
     * when the new html string is byte-identical to what's already loaded — which happens here
     * whenever the resulting format matches whatever was baked into the panel's last real reload
     * (e.g. picking a format by hand, with no intervening reload, then resetting back to the
     * default already shown at panel-open time) — leaving the manually-picked radio visibly
     * checked despite the setting having actually changed underneath it.
     */
    private updateDecimalFormatRadio(): void {
        this.panel.webview.postMessage({ type: 'updateDecimalFormat', value: getDecimalFormat() });
    };

    /**
     * Tells the open panel's own script whether the column ruler checkbox should be checked —
     * after Shift+F4 toggles it from the editor. Via postMessage for the same reason as
     * updateDecimalFormatRadio. No-op if the panel isn't open.
     */
    static updateColumnRulerIfOpen(): void {
        PreviewColorsPanel.current?.panel.webview.postMessage({ type: 'updateColumnRuler', value: getColumnRulerEnabled() });
    };

    /**
     * Tells the open panel's own script the colors every swatch should show — after a reset. Via
     * postMessage for the same reason as updateDecimalFormatRadio: resetting a color back to the
     * default the panel was opened with gives byte-identical html, so `refresh()` wouldn't reload
     * it, and the swatch kept showing the color picked before the reset.
     */
    private updateColorSwatches(): void {
        const colors = Object.fromEntries(PREVIEW_COLOR_SETTINGS.map(setting => [setting.key, readColorSetting(setting.key, setting.defaultHex)]));
        this.panel.webview.postMessage({ type: 'updateColors', colors });
    };

    /** Same as updateDecimalFormatRadio, for the date separator's radios. */
    private updateDateSeparatorRadio(): void {
        this.panel.webview.postMessage({ type: 'updateDateSeparator', value: getDateSeparatorFormat() });
    };

    /**
     * Tells the page's Subfiles form what came of it: the values as saved (an indicator typed 'n5'
     * is saved as 'N05'), or what has to be corrected before it's saved.
     * @param sent - The values the page sent, or undefined to replace whatever it shows
     * @param errors - What's wrong, by control; nothing was saved then
     */
    private updateNewSubfileForm(sent?: NewSubfileFormValues, errors?: Record<string, string>): void {
        this.panel.webview.postMessage({
            type: 'updateNewSubfile', sent, errors: errors ?? {},
            values: errors ? undefined : newSubfileFormValues(getNewSubfileSettings()),
            summary: this.newSubfileSummary()
        });
    };

    private newSubfileSummary(): string {
        const [saved, defaults] = [getNewSubfileSettings(), DEFAULT_NEW_SUBFILE_SETTINGS].map(settings => JSON.stringify(newSubfileFormValues(settings)));
        return saved === defaults ? 'Default' : 'Customized';
    };

    private async onDidReceiveMessage(message: ConfigurationMessage): Promise<void> {
        switch (message?.type) {
            case 'setColor':
                await setPreviewColor(message.key, message.value);
                RecordPreviewPanel.refreshTheme();
                break;
            case 'resetColor':
                await resetPreviewColors(message.key);
                this.updateColorSwatches();
                RecordPreviewPanel.refreshTheme();
                break;
            case 'resetAll':
                await resetPreviewColors();
                this.updateColorSwatches();
                RecordPreviewPanel.refreshTheme();
                break;
            case 'setDecimalFormat':
                await setDecimalFormat(message.value);
                RecordPreviewPanel.refreshTheme();
                break;
            case 'resetDecimalFormat': {
                const formatChanged = await resetDecimalFormat();
                // The user-defined edit codes come and go with the decimal format they're fetched with.
                const editCodesChanged = await resetUserEditDescriptions();
                const changed = formatChanged || editCodesChanged;
                this.updateDecimalFormatRadio();
                RecordPreviewPanel.refreshTheme();
                vscode.window.showInformationMessage(
                    changed
                        ? 'DSPF Edit: decimal format reset to default (US).'
                        : 'DSPF Edit: decimal format was already at its default (US).'
                );
                break;
            };
            case 'fetchDecimalFormatFromIBMi':
                try {
                    const format = await resolveDecimalFormatFromSystem();
                    await setDecimalFormat(format);
                    this.updateDecimalFormatRadio();
                    // The user-defined edit codes (5-9) are read in the same go: their editing only
                    // exists on the IBM i. Failing to read them doesn't undo the decimal format.
                    let editCodes: string;
                    try {
                        const descriptions = await resolveUserEditDescriptionsFromSystem();
                        await setUserEditDescriptions(descriptions);
                        const codes = Object.keys(descriptions);
                        editCodes = codes.length > 0
                            ? `user-defined edit codes ${codes.join(', ')} read (QEDIT5-QEDIT9)`
                            : 'no user-defined edit codes (QEDIT5-QEDIT9) could be read';
                    } catch (error) {
                        editCodes = `user-defined edit codes not read: ${error instanceof Error ? error.message : 'unknown error'}`;
                    };
                    RecordPreviewPanel.refreshTheme();
                    vscode.window.showInformationMessage(`DSPF Edit: decimal format set to '${format}' from the connected IBM i (QDECFMT); ${editCodes}.`);
                } catch (error) {
                    vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Could not read QDECFMT from the connected IBM i.');
                };
                break;
            case 'setColumnRuler':
                await setColumnRulerEnabled(!!message.value);
                refreshColumnRuler();
                break;
            case 'setOverlayKeepOnSwitch':
                await setOverlayKeepOnSwitch(!!message.value);
                break;
            case 'setMoveRelativeToFixed':
                await setMoveRelativeToFixed(!!message.value);
                break;
            case 'setNewWindowMode':
                await setNewWindowMode(message.value);
                break;
            case 'setDisplayType':
                await setDisplayType(message.value);
                RecordPreviewPanel.refreshOverlays();
                break;
            case 'setOverlaySubfilePair':
                await setOverlaySubfilePair(!!message.value);
                RecordPreviewPanel.refreshOverlays();
                break;
            case 'setNewSubfile': {
                const { settings, errors } = readNewSubfileForm(message.values);
                if (settings) {
                    await setNewSubfileSettings(settings);
                };
                this.updateNewSubfileForm(message.values, errors);
                break;
            };
            case 'resetNewSubfile':
                await setNewSubfileSettings(undefined);
                this.updateNewSubfileForm();
                break;
            case 'setOpenSections':
                await setOpenConfigurationSections(message.value);
                break;
            case 'setDateSeparator':
                await setDateSeparatorFormat(message.value);
                RecordPreviewPanel.refreshTheme();
                break;
            case 'resetDateSeparator': {
                const changed = await resetDateSeparatorFormat();
                this.updateDateSeparatorRadio();
                RecordPreviewPanel.refreshTheme();
                vscode.window.showInformationMessage(
                    changed
                        ? 'DSPF Edit: date separator reset to default (US).'
                        : 'DSPF Edit: date separator was already at its default (US).'
                );
                break;
            };
            case 'fetchDateSeparatorFromIBMi':
                try {
                    const format = await resolveDateSeparatorFormatFromSystem();
                    await setDateSeparatorFormat(format);
                    this.updateDateSeparatorRadio();
                    RecordPreviewPanel.refreshTheme();
                    vscode.window.showInformationMessage(`DSPF Edit: date separator set to '${format}' from the connected IBM i (QDATSEP).`);
                } catch (error) {
                    vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Could not read QDATSEP from the connected IBM i.');
                };
                break;
        };
    };

    private getHtml(): string {
        const openSections = new Set(getOpenConfigurationSections());

        // A block that opens and closes: a group of sections, or a section with its settings. A
        // section's summary (its current value, shown on its header) is filled in by the page's script.
        const block = (kind: 'group' | 'section', id: string, title: string, content: string) => `
<details class="${kind}" id="${id}" ${openSections.has(id) ? 'open' : ''}>
<summary><span class="title">${title}</span>${kind === 'section' ? '<span class="value"></span>' : ''}</summary>
<div class="content">${content}</div>
</details>`;

        const rows = PREVIEW_COLOR_SETTINGS.map(setting => {
            const value = readColorSetting(setting.key, setting.defaultHex);
            return `
    <div class="row">
        <span class="label">${setting.label}</span>
        <input type="color" value="${value}" data-key="${setting.key}" data-default="${setting.defaultHex}">
        <span class="hex">${value}</span>
        <button class="reset" data-key="${setting.key}" title="Reset to default">↺</button>
    </div>`;
        }).join('');

        const currentDecimalFormat = getDecimalFormat();
        const decimalFormatRows = DECIMAL_FORMAT_OPTIONS.map(opt => `
    <div class="row">
        <label class="radio-label">
            <input type="radio" name="decimalFormat" value="${opt.value}" data-summary="${opt.example}" ${opt.value === currentDecimalFormat ? 'checked' : ''}>
            ${opt.label} — <span class="hex">${opt.example}</span>
        </label>
    </div>`).join('');

        const currentNewWindowMode = getNewWindowMode();
        const newWindowModeRows = NEW_WINDOW_MODE_OPTIONS.map(opt => `
    <div class="row">
        <label class="radio-label">
            <input type="radio" name="newWindowMode" value="${opt.value}" data-summary="${opt.label}" ${opt.value === currentNewWindowMode ? 'checked' : ''}>
            ${opt.label}
        </label>
    </div>`).join('');

        const currentDisplayType = getDisplayType();
        const displayTypeRows = DISPLAY_TYPE_OPTIONS.map(opt => `
    <div class="row">
        <label class="radio-label">
            <input type="radio" name="displayType" value="${opt.value}" data-summary="${opt.label.split(' — ')[0]}" ${opt.value === currentDisplayType ? 'checked' : ''}>
            ${opt.label}
        </label>
    </div>`).join('');

        const currentDateSeparator = getDateSeparatorFormat();
        const dateSeparatorRows = DATE_SEPARATOR_OPTIONS.map(opt => `
    <div class="row">
        <label class="radio-label">
            <input type="radio" name="dateSeparator" value="${opt.value}" data-summary="${opt.example}" ${opt.value === currentDateSeparator ? 'checked' : ''}>
            ${opt.label} — <span class="hex">${opt.example}</span>
        </label>
    </div>`).join('');

        const sections = {
            colors: block('section', 'colors', 'Colors', `
<p class="hint">Changes save immediately and apply to any open preview panel.</p>
${rows}
<button id="resetAll" class="btn-secondary">Reset All to Default</button>
`),
            decimalFormatSection: block('section', 'decimalFormatSection', 'Decimal Format', `
<p class="hint">Decimal point and thousands separator used when previewing EDTCDE()-edited numeric fields. "Fetch from IBM i" also reads the user-defined edit codes (EDTCDE(5) to EDTCDE(9)), which only exist on the IBM i.</p>
${decimalFormatRows}
<div class="row" style="gap: 8px; margin-top: 8px;">
    <button id="fetchDecimalFormat" class="btn-secondary" style="margin-top: 0;">Fetch from IBM i</button>
    <button id="resetDecimalFormat" class="btn-secondary" style="margin-top: 0;">Reset to Default</button>
</div>
`),
            dateSeparatorSection: block('section', 'dateSeparatorSection', 'Date Separator', `
<p class="hint">Separator used when previewing EDTCDE(W)/EDTCDE(Y)-edited numeric fields.</p>
${dateSeparatorRows}
<div class="row" style="gap: 8px; margin-top: 8px;">
    <button id="fetchDateSeparator" class="btn-secondary" style="margin-top: 0;">Fetch from IBM i</button>
    <button id="resetDateSeparator" class="btn-secondary" style="margin-top: 0;">Reset to Default</button>
</div>
`),
            newWindows: block('section', 'newWindows', 'Windows', `
<p class="hint">How New Record creates a window, or a subfile in a window. Without asking, the window is created at its default size, to be sized and moved with the mouse in the preview, and its title is set afterwards with Change Window Title.</p>
${newWindowModeRows}
`),
            newSubfiles: block('section', 'newSubfiles', 'Subfiles', `
<p class="hint">What New Record writes on the control record of a subfile, in a window or not. Its size and page are asked for each time, starting from the ones here. Unchecking a keyword also leaves out its hidden fields. Indicators: 80 for on, N80 for off, blank for none.</p>
<div id="newSubfileForm" data-summary="${this.newSubfileSummary()}">${newSubfileFormHtml(getNewSubfileSettings())}</div>
<p class="error" id="newSubfileNotSaved" hidden>Not saved: correct the values marked above.</p>
<button id="resetNewSubfile" class="btn-secondary">Reset to Default</button>
`),
            displayTypeSection: block('section', 'displayTypeSection', 'Display Type', `
<p class="hint">The kind of display the preview draws for. Selection fields (single and multiple choice) look different on each.</p>
${displayTypeRows}
`),
            overlay: block('section', 'overlay', 'Overlay', `
<p class="hint">Records shown dimmed behind the one being previewed.</p>
<div class="row">
    <label class="radio-label">
        <input type="checkbox" id="overlaySubfilePair" ${getOverlaySubfilePair() ? 'checked' : ''}>
        Show a subfile's detail and control records together
    </label>
</div>
<div class="row">
    <label class="radio-label">
        <input type="checkbox" id="overlayKeepOnSwitch" ${getOverlayKeepOnSwitch() ? 'checked' : ''}>
        Keep checked overlays when switching to another record
    </label>
</div>
`),
            moving: block('section', 'moving', 'Moving Elements', `
<p class="hint">Dragging fields and constants in the preview. A relative position is a "+n" Position (n positions after the end of the element before it) or a blank Line (on the same row as it).</p>
<div class="row">
    <label class="radio-label">
        <input type="checkbox" id="moveRelativeToFixed" ${getMoveRelativeToFixed() ? 'checked' : ''}>
        Change relative positions to fixed ones when moving an element
    </label>
</div>
<p class="hint">When unchecked, an element with a relative position stays relative: it can only be moved along its row, after the element before it, and its "+n" is written again.</p>
`),
            sourceEditor: block('section', 'sourceEditor', 'Source Editor', `
<p class="hint">Help while editing the DDS source by hand.</p>
<div class="row">
    <label class="radio-label">
        <input type="checkbox" id="columnRuler" ${getColumnRulerEnabled() ? 'checked' : ''}>
        Show a column ruler above the line being edited (Shift+F4)
    </label>
</div>
`)
        };

        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
    body {
        font-family: var(--vscode-font-family, sans-serif);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        padding: 12px 16px;
    }
    summary {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 5px 4px;
        font-size: 13px;
        cursor: pointer;
        list-style: none;
        border-radius: 3px;
    }
    summary::-webkit-details-marker {
        display: none;
    }
    summary::before {
        content: '▸';
        flex: none;
        width: 10px;
        opacity: 0.8;
    }
    details[open] > summary::before {
        content: '▾';
    }
    summary:hover {
        background: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.15));
    }
    summary:focus-visible {
        outline: 1px solid var(--vscode-focusBorder, #007fd4);
    }
    summary .title {
        flex: none;
        font-weight: 600;
    }
    summary .value {
        flex: 1;
        min-width: 0;
        text-align: right;
        font-size: 12px;
        opacity: 0.7;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .subfile-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        padding: 6px 0;
        font-size: 12px;
    }
    .subfile-row .keyword {
        flex: 1 1 200px;
        display: flex;
        align-items: flex-start;
        gap: 6px;
    }
    .subfile-row small {
        opacity: 0.7;
    }
    .subfile-row .no-check {
        flex: none;
        width: 21px;
    }
    .subfile-row .controls {
        margin-left: auto;
        display: flex;
        flex-wrap: wrap;
        gap: 4px 12px;
    }
    .subfile-row input[type="text"], .subfile-row select {
        background: var(--vscode-input-background, #3c3c3c);
        color: var(--vscode-input-foreground, inherit);
        border: 1px solid var(--vscode-input-border, #555555);
        border-radius: 2px;
        padding: 2px 4px;
        font-family: var(--vscode-editor-font-family, monospace);
        font-size: 12px;
        text-transform: uppercase;
    }
    .subfile-row input.indicator { width: 4ch; }
    .subfile-row input.key, .subfile-row input.number { width: 5ch; }
    .subfile-row input.name { width: 11ch; }
    .subfile-row input.names { width: 24ch; }
    .subfile-row :disabled { opacity: 0.4; }
    .subfile-row input.invalid { border-color: var(--vscode-inputValidation-errorBorder, #be1100); }
    .error {
        font-size: 12px;
        color: var(--vscode-errorForeground, #f48771);
    }
    .subfile-row .error { flex-basis: 100%; }
    .group {
        border-bottom: 1px solid var(--vscode-input-border, #555555);
        padding: 4px 0;
    }
    .group > .content {
        padding-left: 14px;
    }
    .section > .content {
        padding: 4px 4px 14px 22px;
    }
    p.hint {
        font-size: 12px;
        opacity: 0.7;
        margin: 0 0 14px 0;
    }
    .row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 0;
    }
    .label {
        flex: 1;
        font-size: 13px;
    }
    input[type="color"] {
        width: 32px;
        height: 22px;
        padding: 0;
        border: 1px solid var(--vscode-input-border, #555555);
        background: none;
        cursor: pointer;
    }
    .hex {
        width: 70px;
        font-family: var(--vscode-editor-font-family, monospace);
        font-size: 12px;
        opacity: 0.8;
    }
    button.reset {
        background: none;
        border: 1px solid var(--vscode-input-border, #555555);
        color: inherit;
        cursor: pointer;
        border-radius: 3px;
        padding: 2px 6px;
        font-size: 12px;
    }
    button.reset:hover {
        background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.2));
    }
    .btn-secondary {
        margin-top: 16px;
        background: var(--vscode-button-secondaryBackground, transparent);
        color: var(--vscode-button-secondaryForeground, inherit);
        border: 1px solid var(--vscode-input-border, #555555);
        border-radius: 3px;
        padding: 4px 10px;
        cursor: pointer;
        font-size: 12px;
    }
    .btn-secondary:hover {
        background: var(--vscode-button-secondaryHoverBackground, rgba(128, 128, 128, 0.2));
    }
    .radio-label {
        flex: 1;
        font-size: 13px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 6px;
    }
</style>
</head>
<body>
${block('group', 'groupNewRecords', 'New Records', sections.newWindows + sections.newSubfiles)}
${block('group', 'groupPreview', 'Preview', sections.colors + sections.displayTypeSection + sections.overlay + sections.moving)}
${block('group', 'groupNumbersDates', 'Numbers and Dates', sections.decimalFormatSection + sections.dateSeparatorSection)}
<div class="group">${sections.sourceEditor}</div>
<script>
    const vscode = acquireVsCodeApi();

    // Each section's current value, read from its own controls, on its header.
    const checkedOption = name => document.querySelector('input[name="' + name + '"]:checked')?.dataset.summary ?? '';
    const isChecked = id => document.getElementById(id).checked;
    const summaries = {
        newWindows: () => checkedOption('newWindowMode'),
        newSubfiles: () => document.getElementById('newSubfileForm').dataset.summary,
        colors: () => {
            const changed = [...document.querySelectorAll('input[type="color"]')]
                .filter(input => input.value.toLowerCase() !== input.dataset.default.toLowerCase()).length;
            return changed === 0 ? 'Default' : changed + ' changed';
        },
        displayTypeSection: () => checkedOption('displayType'),
        overlay: () => [
            isChecked('overlaySubfilePair') ? 'Subfile pair' : '',
            isChecked('overlayKeepOnSwitch') ? 'Keep on switching' : ''
        ].filter(Boolean).join(', ') || 'Off',
        moving: () => isChecked('moveRelativeToFixed') ? 'Relative to fixed' : 'Keep relative',
        decimalFormatSection: () => checkedOption('decimalFormat'),
        dateSeparatorSection: () => checkedOption('dateSeparator'),
        sourceEditor: () => isChecked('columnRuler') ? 'Column ruler on' : 'Column ruler off'
    };
    function updateSummaries() {
        for (const [id, text] of Object.entries(summaries)) {
            const value = document.querySelector('#' + id + ' > summary .value');
            value.textContent = text();
            value.title = value.textContent;
        };
    }
    updateSummaries();
    document.addEventListener('change', updateSummaries);

    // What's open is remembered for the next time the panel opens. A <details> 'toggle' doesn't bubble.
    document.querySelectorAll('details').forEach(details => {
        details.addEventListener('toggle', () => {
            const open = [...document.querySelectorAll('details[open]')].map(element => element.id);
            vscode.postMessage({ type: 'setOpenSections', value: open });
        });
    });

    document.querySelectorAll('input[type="color"]').forEach(input => {
        // 'input' fires continuously while dragging inside the native picker — cheap enough for
        // the live hex label here, but persisting on every one of those would flood the record
        // preview panel with full-reload refreshes while the user is still choosing. 'change'
        // (fired once, when the picker closes) is when the choice actually gets saved.
        input.addEventListener('input', () => {
            input.nextElementSibling.textContent = input.value;
        });
        input.addEventListener('change', () => {
            vscode.postMessage({ type: 'setColor', key: input.dataset.key, value: input.value });
        });
    });

    document.querySelectorAll('button.reset').forEach(btn => {
        btn.addEventListener('click', () => {
            vscode.postMessage({ type: 'resetColor', key: btn.dataset.key });
        });
    });

    document.getElementById('resetAll').addEventListener('click', () => {
        vscode.postMessage({ type: 'resetAll' });
    });

    document.querySelectorAll('input[name="decimalFormat"]').forEach(input => {
        input.addEventListener('change', () => {
            vscode.postMessage({ type: 'setDecimalFormat', value: input.value });
        });
    });

    document.getElementById('fetchDecimalFormat').addEventListener('click', () => {
        vscode.postMessage({ type: 'fetchDecimalFormatFromIBMi' });
    });

    document.getElementById('resetDecimalFormat').addEventListener('click', () => {
        vscode.postMessage({ type: 'resetDecimalFormat' });
    });

    document.querySelectorAll('input[name="dateSeparator"]').forEach(input => {
        input.addEventListener('change', () => {
            vscode.postMessage({ type: 'setDateSeparator', value: input.value });
        });
    });

    document.getElementById('fetchDateSeparator').addEventListener('click', () => {
        vscode.postMessage({ type: 'fetchDateSeparatorFromIBMi' });
    });

    document.getElementById('resetDateSeparator').addEventListener('click', () => {
        vscode.postMessage({ type: 'resetDateSeparator' });
    });

    document.getElementById('columnRuler').addEventListener('change', (ev) => {
        vscode.postMessage({ type: 'setColumnRuler', value: ev.target.checked });
    });

    document.getElementById('moveRelativeToFixed').addEventListener('change', (ev) => {
        vscode.postMessage({ type: 'setMoveRelativeToFixed', value: ev.target.checked });
    });

    document.getElementById('overlayKeepOnSwitch').addEventListener('change', (ev) => {
        vscode.postMessage({ type: 'setOverlayKeepOnSwitch', value: ev.target.checked });
    });

    document.getElementById('overlaySubfilePair').addEventListener('change', (ev) => {
        vscode.postMessage({ type: 'setOverlaySubfilePair', value: ev.target.checked });
    });

    document.querySelectorAll('input[name="displayType"]').forEach(input => {
        input.addEventListener('change', () => {
            vscode.postMessage({ type: 'setDisplayType', value: input.value });
        });
    });

    document.querySelectorAll('input[name="newWindowMode"]').forEach(input => {
        input.addEventListener('change', () => {
            vscode.postMessage({ type: 'setNewWindowMode', value: input.value });
        });
    });

    const subfileControls = [...document.querySelectorAll('[data-subfile]')];
    const subfileValue = control => control.type === 'checkbox' ? control.checked : control.value;

    // The controls of an unchecked keyword are disabled: it isn't written.
    function updateSubfileRows() {
        document.querySelectorAll('.subfile-row').forEach(row => {
            const checkbox = row.querySelector('input[type="checkbox"]');
            row.querySelectorAll('.controls [data-subfile]').forEach(control => {
                control.disabled = !!checkbox && !checkbox.checked;
            });
        });
    }
    updateSubfileRows();

    subfileControls.forEach(control => {
        control.addEventListener('change', () => {
            updateSubfileRows();
            const values = Object.fromEntries(subfileControls.map(each => [each.dataset.subfile, subfileValue(each)]));
            vscode.postMessage({ type: 'setNewSubfile', values });
        });
    });

    document.getElementById('resetNewSubfile').addEventListener('click', () => {
        vscode.postMessage({ type: 'resetNewSubfile' });
    });

    function updateNewSubfile({ sent, values, errors, summary }) {
        subfileControls.forEach(control => {
            const key = control.dataset.subfile;
            // What was typed since the form was sent stays.
            if (values && (!sent || subfileValue(control) === sent[key])) {
                if (control.type === 'checkbox') {
                    control.checked = values[key];
                } else {
                    control.value = values[key];
                };
            };
            control.classList.toggle('invalid', key in errors);
        });
        document.querySelectorAll('.subfile-row').forEach(row => {
            const invalid = row.querySelector('.invalid');
            const error = row.querySelector('.error');
            error.textContent = invalid ? errors[invalid.dataset.subfile] : '';
            error.hidden = !invalid;
        });
        document.getElementById('newSubfileNotSaved').hidden = Object.keys(errors).length === 0;
        document.getElementById('newSubfileForm').dataset.summary = summary;
        updateSubfileRows();
    }

    // Reset/Fetch don't reload the panel's html (see updateDecimalFormatRadio's comment on the
    // extension side for why) — they instead send this message so the already-live radios get
    // updated directly, without depending on a reload happening at all.
    window.addEventListener('message', event => {
        if (event.data?.type === 'updateDecimalFormat') {
            document.querySelectorAll('input[name="decimalFormat"]').forEach(input => {
                input.checked = input.value === event.data.value;
            });
        };
        if (event.data?.type === 'updateColors') {
            document.querySelectorAll('input[type="color"]').forEach(input => {
                const value = event.data.colors[input.dataset.key];
                if (value) {
                    input.value = value;
                    input.nextElementSibling.textContent = value;
                };
            });
        };
        if (event.data?.type === 'updateColumnRuler') {
            document.getElementById('columnRuler').checked = event.data.value;
        };
        if (event.data?.type === 'updateDateSeparator') {
            document.querySelectorAll('input[name="dateSeparator"]').forEach(input => {
                input.checked = input.value === event.data.value;
            });
        };
        if (event.data?.type === 'updateNewSubfile') {
            updateNewSubfile(event.data);
        };
        updateSummaries();
    });
</script>
</body>
</html>`;
    };
};
