// Runs inside the test VS Code (see launch.js). For each scene of scenes.json it opens the record in
// the preview, sends it the scene's messages (as if clicked in its toolbar) and saves the page and
// every message the extension posts to it, for render.js to draw them in a browser.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const here = __dirname;
const repo = path.resolve(here, '../../..');
const sources = path.resolve(here, '../sources');
const outDir = path.resolve(here, '../.work/preview/captured');
const { RecordPreviewPanel } = require(path.join(repo, 'out/dspf-edit.webview/dspf-edit.record-preview-panel.js'));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

exports.run = async function () {
    const scenes = JSON.parse(fs.readFileSync(path.join(here, 'scenes.json'), 'utf8'));
    fs.mkdirSync(outDir, { recursive: true });
    const pkg = require(path.join(repo, 'package.json'));
    await vscode.extensions.getExtension(pkg.publisher + '.' + pkg.name).activate();

    for (const scene of scenes) {
        let doc = await vscode.workspace.openTextDocument(path.join(sources, scene.file));
        if (doc.languageId !== 'dds.dspf') {
            doc = await vscode.languages.setTextDocumentLanguage(doc, 'dds.dspf');
        }
        await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
        await wait(1500);
        await vscode.commands.executeCommand('dspf-edit.preview-record-main-by-name', scene.record);
        await wait(1500);
        const preview = RecordPreviewPanel['main'];
        if (!preview) {
            throw new Error('No preview for ' + scene.name);
        }
        // Every scene starts with indicators off, whatever is remembered for the record
        preview.activeIndicators = new Set();
        preview.indicatorsEnabled = false;

        const messages = [];
        const webview = preview.panel.webview;
        const postMessage = webview.postMessage.bind(webview);
        webview.postMessage = message => {
            messages.push(JSON.parse(JSON.stringify(message)));
            return postMessage(message);
        };
        for (const message of scene.toExtension || []) {
            await preview.onDidReceiveMessage(message);
            await wait(500);
        }
        preview.render();
        await wait(500);
        webview.postMessage = postMessage;

        fs.writeFileSync(path.join(outDir, scene.name + '.json'), JSON.stringify({ scene, html: preview.getHtml(), messages }));
        console.log('captured', scene.name);

        // The next scene starts clean
        preview.panel.dispose();
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await wait(500);
    }
};
