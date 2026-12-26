/*
    Christian Larsen, 2026
    "Display file DDS edit"
    webview/dspf-edit.subfile-settings-panel.ts
*/

import * as vscode from 'vscode';
import { validateFieldNameFormat } from '../dspf-edit.commands/dspf-edit.edit-field';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { ExtensionState } from '../dspf-edit.states/state';
import { getNewSubfileSettings } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { SubfileChanges, SubfileInSource, applySubfileChanges, fieldsLeftUnused, findSubfileNameProblems, readSubfile } from '../dspf-edit.utils/dspf-edit.subfile-source';
import { applyWorkspaceEdit } from '../dspf-edit.utils/dspf-edit.workspace-edit';
import { NewSubfileFormValues, SUBFILE_FORM_SCRIPT, SUBFILE_FORM_STYLES, newSubfileFormHtml, newSubfileFormValues, readNewSubfileForm } from './dspf-edit.new-subfile-form';

/** The messages the page posts to the extension. */
type SubfileSettingsMessage =
    | { type: 'apply'; values: NewSubfileFormValues }
    | { type: 'discard' };

/** What the page's form asks for, or what's wrong with it, by control. */
export function readSubfileChanges(
    lines: string[],
    recordName: string,
    subfile: SubfileInSource,
    values: NewSubfileFormValues
): { changes: SubfileChanges; errors?: undefined } | { changes?: undefined; errors: Record<string, string> } {
    const form = readNewSubfileForm(values, newSubfileFormValues(subfile.settings));
    const errors: Record<string, string> = { ...form.errors };

    const renamedFields: Record<string, string> = {};
    const removedFields: string[] = [];
    for (const { name } of subfile.programFields) {
        const newName = String(values[`field.${name}.name`] ?? name).trim().toUpperCase();
        if (values[`field.${name}.keep`] === false) {
            removedFields.push(name);
        } else if (newName !== name) {
            const problem = validateFieldNameFormat(newName);
            if (problem) {
                errors[`field.${name}.name`] = problem;
            };
            renamedFields[name] = newName;
        };
    };
    if (!form.settings || Object.keys(errors).length > 0) {
        return { errors };
    };

    const changes: SubfileChanges = { settings: form.settings, renamedFields, removedFields };
    for (const [control, problem] of Object.entries(findSubfileNameProblems(lines, recordName, changes))) {
        errors[control.startsWith('field.') ? `${control}.name` : control] = problem;
    };
    return Object.keys(errors).length > 0 ? { errors } : { changes };
};

/**
 * "Subfile Settings": what a subfile control record of the source has, in the same form as the
 * Configuration panel's New Records > Subfiles, plus the hidden fields that aren't its keywords'.
 * Nothing is written until Apply, which makes all the changes in one edit. There is one panel,
 * retargeted to whichever subfile it's opened for.
 */
export class SubfileSettingsPanel {

    private static current: SubfileSettingsPanel | undefined;

    private readonly panel: vscode.WebviewPanel;
    private readonly disposables: vscode.Disposable[] = [];
    /** The subfile as the page shows it, to know when the source no longer has the same. */
    private shown: SubfileInSource | undefined;
    private changeTimeout: NodeJS.Timeout | undefined;
    private pageNumber = 0;

    private constructor(private uri: vscode.Uri, private recordName: string) {
        this.panel = vscode.window.createWebviewPanel(
            'dspfEditSubfileSettings',
            'Subfile Settings',
            { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
            { enableScripts: true, retainContextWhenHidden: true }
        );
        this.disposables.push(
            this.panel.webview.onDidReceiveMessage(message => this.onDidReceiveMessage(message)),
            vscode.workspace.onDidChangeTextDocument(event => {
                if (event.document.uri.toString() === this.uri.toString()) {
                    clearTimeout(this.changeTimeout);
                    this.changeTimeout = setTimeout(() => this.onSourceChanged(event.document), 400);
                };
            })
        );
        this.panel.onDidDispose(() => {
            clearTimeout(this.changeTimeout);
            this.disposables.forEach(disposable => disposable.dispose());
            if (SubfileSettingsPanel.current === this) {
                SubfileSettingsPanel.current = undefined;
            };
        });
    };

    /**
     * Opens the panel for a subfile control record.
     * @param document - The source it's in
     * @param recordName - The control record
     */
    static show(document: vscode.TextDocument, recordName: string): void {
        const panel = SubfileSettingsPanel.current ?? new SubfileSettingsPanel(document.uri, recordName);
        const isOpen = SubfileSettingsPanel.current !== undefined;
        SubfileSettingsPanel.current = panel;
        panel.uri = document.uri;
        panel.recordName = recordName;
        panel.panel.title = `Subfile Settings: ${recordName}`;
        panel.showPage(document);
        if (isOpen) {
            panel.panel.reveal(undefined, false);
        };
    };

    private read(document: vscode.TextDocument): SubfileInSource | undefined {
        return withSharedModel(() => readSubfile(linesOf(document), this.recordName, getNewSubfileSettings()));
    };

    /** Shows the subfile as it is in the source, or closes the panel if it's no longer there. */
    private showPage(document: vscode.TextDocument, note: string = ''): void {
        this.shown = this.read(document);
        if (!this.shown) {
            this.panel.dispose();
            return;
        };
        this.panel.webview.html = this.getHtml(this.shown, note);
    };

    private onSourceChanged(document: vscode.TextDocument): void {
        if (JSON.stringify(this.read(document)) !== JSON.stringify(this.shown)) {
            this.showPage(document, 'The source has changed: these are its values now.');
        };
    };

    private async onDidReceiveMessage(message: SubfileSettingsMessage): Promise<void> {
        const document = await vscode.workspace.openTextDocument(this.uri);
        if (message?.type === 'discard') {
            this.showPage(document);
        } else if (message?.type === 'apply') {
            try {
                await this.apply(document, message.values);
            } catch (error) {
                console.error('Error applying the subfile settings:', error);
                vscode.window.showErrorMessage('An error occurred while applying the subfile settings. The source was not changed.');
            };
        };
    };

    private async apply(document: vscode.TextDocument, values: NewSubfileFormValues): Promise<void> {
        const subfile = this.read(document);
        if (!subfile || JSON.stringify(subfile) !== JSON.stringify(this.shown)) {
            this.showPage(document, 'The source has changed: these are its values now. Nothing was applied.');
            return;
        };

        const lines = linesOf(document);
        const { changes, errors } = withSharedModel(() => readSubfileChanges(lines, this.recordName, subfile, values));
        this.panel.webview.postMessage({ type: 'errors', errors: errors ?? {} });
        if (!changes) {
            return;
        };

        const unused = withSharedModel(() => fieldsLeftUnused(lines, this.recordName, changes.settings))
            .filter(name => !changes.settings.programFields.includes(name));
        if (unused.length > 0) {
            const one = unused.length === 1;
            const answer = await vscode.window.showWarningMessage(
                `No keyword will use ${one ? 'field' : 'fields'} ${unused.join(', ')} any more. Delete ${one ? 'it' : 'them'} too?`,
                { modal: true, detail: 'Your program may still use ' + (one ? 'it.' : 'them.') },
                'Delete', 'Keep'
            );
            if (!answer) {
                return;
            };
            if (answer === 'Delete') {
                changes.removedFields.push(...unused);
            };
        };
        if (linesOf(document).join('\n') !== lines.join('\n')) {
            this.showPage(document, 'The source has changed: these are its values now. Nothing was applied.');
            return;
        };

        const newLines = withSharedModel(() => applySubfileChanges(lines, this.recordName, changes, getNewSubfileSettings()));
        const edit = lineEdit(document, lines, newLines);
        if (!edit) {
            this.showPage(document, 'There was nothing to change.');
            return;
        };
        if (await applyWorkspaceEdit(edit, 'apply the subfile settings')) {
            this.showPage(document, 'Applied to the source.');
        };
    };

    private getHtml(subfile: SubfileInSource, note: string): string {
        const fieldRows = subfile.programFields.map(({ name, definition }) => `
<div class="subfile-row">
    <label class="keyword"><input type="checkbox" data-subfile="field.${name}.keep" checked><span><span class="hex">${name}</span><br><small>Hidden field, ${definition}. Uncheck to remove it</small></span></label>
    <div class="controls"><label>Name <input type="text" class="name" data-subfile="field.${name}.name" value="${name}" spellcheck="false" maxlength="10"></label></div>
    <div class="error" hidden></div>
</div>`).join('');

        // The number makes each page different: the same html again wouldn't be loaded, and would
        // leave on screen what was typed.
        return `<!DOCTYPE html>
<html lang="en">
<!-- ${++this.pageNumber} -->
<head>
<meta charset="UTF-8">
<style>
    body {
        font-family: var(--vscode-font-family, sans-serif);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        padding: 12px 16px;
    }
    h2 {
        font-size: 13px;
        font-weight: 600;
        margin: 0 0 4px 0;
    }
    p.hint {
        font-size: 12px;
        opacity: 0.7;
        margin: 0 0 14px 0;
    }
    .hex {
        font-family: var(--vscode-editor-font-family, monospace);
        font-size: 12px;
    }
    .bar {
        position: sticky;
        bottom: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 0;
        margin-top: 8px;
        border-top: 1px solid var(--vscode-input-border, #555555);
        background: var(--vscode-editor-background);
        font-size: 12px;
    }
    button {
        background: var(--vscode-button-background, #0e639c);
        color: var(--vscode-button-foreground, #ffffff);
        border: 1px solid transparent;
        border-radius: 3px;
        padding: 4px 12px;
        cursor: pointer;
        font-size: 12px;
    }
    button.secondary {
        background: var(--vscode-button-secondaryBackground, transparent);
        color: var(--vscode-button-secondaryForeground, inherit);
        border-color: var(--vscode-input-border, #555555);
    }
    button:disabled {
        opacity: 0.4;
        cursor: default;
    }
${SUBFILE_FORM_STYLES}
</style>
</head>
<body>
<h2>Subfile control record ${this.recordName}</h2>
<p class="hint">Uncheck a keyword to take it out, or check one to add it. Indicators: 80 for on, N80 for off, blank for none. A new name for a field also changes in the keywords that use it. Nothing is written until you press Apply.</p>
${newSubfileFormHtml(subfile.settings, { locked: subfile.locked, beforeProgramFields: fieldRows })}
<div class="bar">
    <button id="apply" disabled>Apply</button>
    <button id="discard" class="secondary" disabled>Discard Changes</button>
    <span id="note">${note}</span>
</div>
<script>
    const vscode = acquireVsCodeApi();

${SUBFILE_FORM_SCRIPT}

    const note = document.getElementById('note');
    const valuesShown = JSON.stringify(subfileFormValues());

    function updateButtons() {
        const unchanged = JSON.stringify(subfileFormValues()) === valuesShown;
        document.getElementById('apply').disabled = unchanged;
        document.getElementById('discard').disabled = unchanged;
    }
    // 'input' comes with every key typed, 'change' with check boxes and lists too.
    ['input', 'change'].forEach(type => document.addEventListener(type, () => {
        updateSubfileRows();
        updateButtons();
    }));

    document.getElementById('apply').addEventListener('click', () => {
        note.textContent = '';
        vscode.postMessage({ type: 'apply', values: subfileFormValues() });
    });
    document.getElementById('discard').addEventListener('click', () => {
        vscode.postMessage({ type: 'discard' });
    });

    window.addEventListener('message', event => {
        if (event.data?.type === 'errors') {
            showSubfileErrors(event.data.errors);
            note.textContent = Object.keys(event.data.errors).length > 0 ? 'Nothing was applied: correct the values marked above.' : '';
        };
    });
</script>
</body>
</html>`;
    };
};

function linesOf(document: vscode.TextDocument): string[] {
    return document.getText().split(/\r?\n/);
};

/**
 * Runs work that parses sources other than the one the tree and the preview show (a half-edited one,
 * or another document), and brings the shared model back to that one after it.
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
