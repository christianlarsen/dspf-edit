// Starts a test VS Code with the extension (from out/) and runs one of the capture suites in it:
//   node launch.js preview   - the preview scenes: saves what each preview draws (see preview/suite.js)
//   node launch.js ui        - the VS Code scenes: photographs the window (see ui/suite.js)
// Everything it needs (profile, extensions, captures) goes in .work/, which isn't committed.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const here = __dirname;
const repo = path.resolve(here, '../..');
const work = path.join(here, '.work');
const { runTests, downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath } =
    require(path.join(repo, 'node_modules/@vscode/test-electron'));

const mode = process.argv[2];
if (mode !== 'preview' && mode !== 'ui') {
    console.error('Usage: node launch.js preview|ui');
    process.exit(1);
}

// The colors of the DDS source come from this extension, as in a usual setup
const GRAMMAR_EXTENSION = 'barrettotte.ibmi-languages';

async function main() {
    const cachePath = path.join(repo, '.vscode-test');
    const vscodeExecutable = await downloadAndUnzipVSCode({ cachePath });
    const extensionsDir = path.join(work, 'extensions');
    const userDataDir = path.join(work, 'user-data');

    // Always the same settings (theme, no minimap, no tips...)
    fs.mkdirSync(path.join(userDataDir, 'User'), { recursive: true });
    fs.copyFileSync(path.join(here, 'settings.json'), path.join(userDataDir, 'User', 'settings.json'));

    // Installed once with the test VS Code's own CLI: a copied folder would be removed at startup
    const installed = fs.existsSync(extensionsDir) && fs.readdirSync(extensionsDir).some(name => name.startsWith(GRAMMAR_EXTENSION));
    if (mode === 'ui' && !installed) {
        const [cli, ...args] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutable);
        spawnSync(cli, [...args, '--extensions-dir', extensionsDir, '--install-extension', GRAMMAR_EXTENSION], { stdio: 'inherit' });
    }

    await runTests({
        vscodeExecutablePath: vscodeExecutable,
        extensionDevelopmentPath: repo,
        extensionTestsPath: path.join(here, mode, 'suite.js'),
        launchArgs: [path.join(here, 'sources'), '--extensions-dir', extensionsDir, '--user-data-dir', userDataDir]
    });
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
