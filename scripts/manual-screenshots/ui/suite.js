// Runs inside the test VS Code (see launch.js). For each scene of scenes.json it opens the source,
// selects a node in the tree, runs a command (leaving its picker or panel open) and photographs the
// test VS Code's window with macOS's screencapture. crop.py then keeps the part the manual needs.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const here = __dirname;
const repo = path.resolve(here, '../../..');
const sources = path.resolve(here, '../sources');
const work = path.resolve(here, '../.work');
const outDir = path.join(work, 'ui', 'png');
const { ExtensionState } = require(path.join(repo, 'out/dspf-edit.states/state.js'));
const { setOpenConfigurationSections } = require(path.join(repo, 'out/dspf-edit.utils/dspf-edit.configuration-sections.js'));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The test VS Code's window: the one whose process runs from .vscode-test (see winlist.swift). */
function testWindowId() {
    const lines = execFileSync(path.join(work, 'winlist'), { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    for (const line of lines) {
        const [id, pid] = line.split(' ');
        const command = execFileSync('ps', ['-o', 'command=', '-p', pid], { encoding: 'utf8' });
        if (command.includes('.vscode-test')) {
            return id;
        }
    }
    throw new Error('Test VS Code window not found:\n' + lines.join('\n'));
}

async function shot(name) {
    // No notifications over the picture
    await vscode.commands.executeCommand('notifications.clearAll');
    await wait(400);
    execFileSync('screencapture', ['-x', '-o', '-l' + testWindowId(), path.join(outDir, name + '.png')]);
    console.log('shot', name);
}

async function findNode(match, node) {
    for (const child of await ExtensionState.treeProvider.getChildren(node)) {
        if (match(child.ddsElement)) {
            return child;
        }
        const found = await findNode(match, child);
        if (found) {
            return found;
        }
    }
    return undefined;
}

const nameOf = element => (element.name || '').replace(/^'/, '').trim();

/** Reveals and selects the scene's node in the tree (a record, a field/constant of it, the file or
 * the Records group) and returns it, to be passed to the scene's command. */
async function selectNode(select) {
    const tree = ExtensionState.treeProvider;
    const view = tree.getTreeView();
    await tree.collapseToRecords();
    if (select.file || select.records) {
        const node = await findNode(e => select.file ? e.kind === 'file' : e.kind === 'group' && e.attribute === '');
        await view.reveal(node, { select: true, focus: true, expand: !!select.records });
        return node;
    }
    const record = await findNode(e => e.kind === 'record' && e.name === select.record);
    await view.reveal(record, { select: true, focus: true, expand: true });
    if (!select.element) {
        return record;
    }
    // The record's groups (attributes, fields and constants) open too
    for (const child of await tree.getChildren(record)) {
        if (child.collapsibleState !== vscode.TreeItemCollapsibleState.None) {
            await view.reveal(child, { select: false, focus: false, expand: true }).then(undefined, () => { });
        }
    }
    const node = await findNode(e => (e.kind === 'field' || e.kind === 'constant') && nameOf(e).startsWith(select.element), record);
    await view.reveal(node, { select: true, focus: true, expand: false });
    return node;
}

exports.run = async function () {
    fs.mkdirSync(outDir, { recursive: true });
    const pkg = require(path.join(repo, 'package.json'));
    await vscode.extensions.getExtension(pkg.publisher + '.' + pkg.name).activate();

    // A test VS Code starts with the default theme, whatever the settings say: switching it applies it
    const workbench = vscode.workspace.getConfiguration('workbench');
    const theme = workbench.get('colorTheme');
    await workbench.update('colorTheme', theme === 'Default Dark+' ? 'Default Light+' : 'Default Dark+', vscode.ConfigurationTarget.Global);
    await wait(800);
    await workbench.update('colorTheme', theme, vscode.ConfigurationTarget.Global);
    await wait(1500);
    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar').then(undefined, () => { });
    await vscode.commands.executeCommand('workbench.action.closePanel').then(undefined, () => { });

    // SCENES=ui-tree,ui-edit-field takes only those
    const only = process.env.SCENES ? process.env.SCENES.split(',') : null;
    const scenes = JSON.parse(fs.readFileSync(path.join(here, 'scenes.json'), 'utf8'))
        .filter(scene => !only || only.includes(scene.name));

    for (const scene of scenes) {
        try {
            await vscode.commands.executeCommand('workbench.action.closeAllEditors');
            await vscode.commands.executeCommand('workbench.action.evenEditorWidths').then(undefined, () => { });
            let doc = await vscode.workspace.openTextDocument(path.join(sources, scene.file || 'testing05.dspf'));
            if (doc.languageId !== 'dds.dspf') {
                doc = await vscode.languages.setTextDocumentLanguage(doc, 'dds.dspf');
            }
            const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
            await wait(1200);
            await vscode.commands.executeCommand('dspf-edit.schema-view.focus');
            await wait(500);

            let node;
            if (scene.select) {
                node = await selectNode(scene.select);
                await wait(500);
            }
            if (scene.preview) {
                await vscode.commands.executeCommand('dspf-edit.preview-record-main-by-name', scene.preview);
                await wait(2000);
                // Narrower source editor, so the whole preview fits
                if (scene.narrowSource) {
                    await vscode.commands.executeCommand('workbench.action.focusFirstEditorGroup');
                    for (let i = 0; i < scene.narrowSource; i++) {
                        await vscode.commands.executeCommand('workbench.action.decreaseViewWidth');
                    }
                }
                if (scene.select) {
                    await selectNode(scene.select);
                }
                await wait(800);
            }
            if (scene.cursorLine) {
                const position = new vscode.Position(scene.cursorLine - 1, 0);
                editor.selection = new vscode.Selection(position, position);
                await wait(300);
            }
            if (scene.openSections) {
                await setOpenConfigurationSections(scene.openSections);
            }
            if (scene.command) {
                // A picker stays open until it's answered: not awaited, unless the command returns at once
                const run = vscode.commands.executeCommand('dspf-edit.' + scene.command, scene.argument || node);
                if (scene.await) {
                    await run;
                } else {
                    run.then(undefined, error => console.log('command failed', scene.name, error.message));
                }
                await wait(1800);
            }
            await shot(scene.name);
            await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
            await wait(300);
            if (scene.after) {
                await vscode.commands.executeCommand('dspf-edit.' + scene.after);
            }
        } catch (error) {
            console.log('scene failed', scene.name, error && error.message);
        }
    }
};
