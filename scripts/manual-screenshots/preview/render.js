// Draws each scene captured by suite.js in headless Chrome, with the extension's own media/preview.js
// and preview.css, then does in the page what the scene says (clicks, drags, toolbar buttons) and
// takes the screenshot, at twice the size (as on a retina display).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const here = __dirname;
const work = path.resolve(here, '../.work/preview');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const scenes = JSON.parse(fs.readFileSync(path.join(here, 'scenes.json'), 'utf8'));
const pagesDir = path.join(work, 'pages');
const shotsDir = path.join(work, 'png');
fs.mkdirSync(pagesDir, { recursive: true });
fs.mkdirSync(shotsDir, { recursive: true });

// What VS Code gives every webview (macOS fonts), and the API the page expects
const vscodeDefaults = `<style>
  :root { --vscode-font-family: -apple-system, BlinkMacSystemFont, sans-serif; --vscode-editor-font-family: Menlo, Monaco, 'Courier New', monospace; }
  html { font-family: var(--vscode-font-family); font-size: 13px; }
</style>
<script>window.acquireVsCodeApi = () => ({ postMessage() {}, getState() {}, setState() {} });</script>`;

// Runs in the page, after the render message: the scene's actions, on the canvas like a mouse would.
// canvas, CHAR_W and CHAR_H are preview.js's own.
function pageActions(actions, items) {
    return `<script>
    setTimeout(() => {
        const actions = ${JSON.stringify(actions)};
        const items = ${JSON.stringify(items)};
        const find = name => items.find(i => i.name === name)
            || items.find(i => (i.text || '').trim().startsWith(name) || (i.name || '').replace(/^'/, '').trim().startsWith(name));
        // Middle of a screen cell, in page coordinates
        const at = (row, col) => {
            const r = canvas.getBoundingClientRect();
            return { clientX: r.left + (col - 0.5) * CHAR_W, clientY: r.top + (row - 0.5) * CHAR_H };
        };
        const middleCol = it => it.col + (it.colOffset || 0) + Math.floor(((it.length || 1) - 1) / 2);
        const fire = (target, type, pos, extra) =>
            target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, ...pos, ...extra }));
        // Mouse down at one point and moves to another, without letting go: the gesture is still going on
        const press = (from, to) => {
            fire(canvas, 'mousedown', from);
            for (let s = 1; s <= 5; s++) {
                fire(window, 'mousemove', { buttons: 1,
                    clientX: from.clientX + (to.clientX - from.clientX) * s / 5,
                    clientY: from.clientY + (to.clientY - from.clientY) * s / 5 });
            }
        };
        for (const a of actions) {
            if (a.button) {
                document.getElementById(a.button).click();
            }
            if (a.click) {
                const it = find(a.click);
                const pos = at(it.row + (it.rowOffset || 0), middleCol(it));
                fire(canvas, 'mousedown', pos, { metaKey: !!a.additive });
                fire(window, 'mouseup', pos, { metaKey: !!a.additive });
            }
            if (a.drag) {
                const it = find(a.drag);
                const row = it.row + (it.rowOffset || 0);
                press(at(row, middleCol(it)), at(row + a.by[0], middleCol(it) + a.by[1]));
            }
            if (a.marquee) {
                const [r1, c1, r2, c2] = a.marquee;
                press(at(r1, c1), at(r2, c2));
            }
        }
    }, 300);
</script>`;
}

for (const scene of scenes) {
    const captured = JSON.parse(fs.readFileSync(path.join(work, 'captured', scene.name + '.json'), 'utf8'));
    const render = captured.messages.filter(m => m.type === 'render').at(-1);
    const html = captured.html
        .replace(/https:\/\/file%2B\.vscode-resource\.vscode-cdn\.net/g, 'file://')
        .replace('</head>', vscodeDefaults + '</head>')
        .replace('</body>', `<script>window.postMessage(${JSON.stringify(render)}, '*');</script>`
            + pageActions(scene.inPage || [], render.items) + '</body>');
    const page = path.join(pagesDir, scene.name + '.html');
    fs.writeFileSync(page, html);

    const [width, height] = scene.windowSize || [1200, 800];
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
        `--window-size=${width},${height}`, '--virtual-time-budget=2000', '--allow-file-access-from-files',
        `--screenshot=${path.join(shotsDir, scene.name + '.png')}`, 'file://' + page], { stdio: 'ignore' });
    console.log('drawn', scene.name);
}
