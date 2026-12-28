import * as assert from 'assert';
import * as vscode from 'vscode';
import { ExtensionState } from '../dspf-edit.states/state';
import { DEFAULT_NEW_SUBFILE_SETTINGS, subfileControlLines } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { applySubfileChanges, readSubfile } from '../dspf-edit.utils/dspf-edit.subfile-source';
import { NewSubfileFormValues, SUBFILE_ROWS, newSubfileFormValues } from '../dspf-edit.webview/dspf-edit.new-subfile-form';
import { lineEdit, readSubfileChanges, showSubfileSettingsWindow, startingValues, subfileSettingItems, withValue } from '../dspf-edit.commands/dspf-edit.subfile-settings';

const KW = '     A'.padEnd(44, ' ');
const D = DEFAULT_NEW_SUBFILE_SETTINGS;
const head = ['     A          R SFL                       SFL', '     A          R CTL                       SFLCTL(SFL)', KW + 'SFLSIZ(0011)', KW + 'SFLPAG(0010)'];
const source = [...head, ...subfileControlLines(D)];

function read(lines: string[], typed: NewSubfileFormValues) {
    const subfile = readSubfile(lines, 'CTL', D)!;
    return readSubfileChanges(lines, 'CTL', subfile, { ...newSubfileFormValues(subfile.settings), ...typed });
};

const row = (title: string) => SUBFILE_ROWS.find(each => each.title === title)!;
const labels = (lines: string[]) => subfileSettingItems(readSubfile(lines, 'CTL', D)!).map(item => item.label);

suite('Subfile Settings: the list', () => {
    test('what the record has, and what can be added', () => {
        assert.deepStrictEqual(labels(source), [
            'In the record',
            '$(check) SFLSIZ(0011) SFLPAG(0010)', '$(check) OVERLAY', '$(check) RTNCSRLOC(&WSRECNAM &WSFLDNAM)', '$(check) SFLCSRRRN(&WSFLRRN)',
            '$(check) SFLDSP', '$(check) SFLDSPCTL', '$(check) SFLCLR', '$(check) SFLEND(*MORE)',
            'Can be added',
            '$(add) SFLINZ', '$(add) SFLDLT', '$(add) SFLDROP', '$(add) SFLFOLD', '$(add) SFLRCDNBR',
            'Fields',
            '$(eye-closed) Hidden Fields...'
        ]);
        const items = subfileSettingItems(readSubfile(source, 'CTL', D)!);
        const buttons = (title: string) => items.find(item => item.row?.title === title)?.buttons?.length;
        assert.deepStrictEqual(['SFLSIZ, SFLPAG', 'SFLDSP', 'SFLEND'].map(buttons), [1, 1, 2]);
        assert.match(items.find(item => item.row?.title === 'SFLEND')?.description ?? '', /^N80 /);
    });

    test('a record with little, and a locked keyword', () => {
        const lines = [...head.slice(0, 2), KW + 'SFLPAG(10)', '     A  01N02'.padEnd(44) + 'SFLCLR'];
        assert.deepStrictEqual(labels(lines).slice(0, 5), ['In the record', '$(check) SFLPAG(0010)', '$(lock) SFLCLR', 'Can be added', '$(add) OVERLAY']);
        assert.ok(labels(lines).includes('$(add) SFLDSP'));
    });
});

suite('Subfile Settings: the values', () => {
    test('nothing typed changes nothing', () => {
        const { changes } = read(source, {});
        assert.deepStrictEqual(applySubfileChanges(source, 'CTL', changes!, D), source);
    });

    test('new values are checked', () => {
        assert.deepStrictEqual(Object.keys(read(source, { size: '' }).errors ?? {}), ['size']);
        assert.deepStrictEqual(Object.keys(read(source, { 'end.condition': '' }).errors ?? {}), ['end.condition']);
        assert.deepStrictEqual(Object.keys(read(source, { 'drop.include': true, size: '10' }).errors ?? {}), ['page']);
        assert.deepStrictEqual(Object.keys(read(source, { 'cursorRecordNumber.field': 'NRR' }).errors ?? {}), ['cursorRecordNumber.field']);
    });

    test('what the source already has wrong does not stop other changes', () => {
        const wrong = [...head.slice(0, 2), KW + 'SFLSIZ(10) SFLPAG(10)', KW + 'SFLDSP SFLCLR SFLEND(*MORE)', KW + 'SFLDROP(CF04)', KW + 'SFLFOLD(CF05)'];
        assert.ok(read(wrong, { 'overlay.include': true }).changes);
        assert.deepStrictEqual(Object.keys(read(wrong, { page: '11' }).errors ?? {}), ['page']);
    });

    test('SFLDROP and SFLFOLD keep the same key', () => {
        const withDrop = [...head, KW + 'SFLDROP(CF04)'];
        const adding = startingValues(readSubfile(withDrop, 'CTL', D)!, row('SFLFOLD'));
        assert.deepStrictEqual([adding['fold.include'], adding['fold.key']], [true, 'CF04']);
        assert.strictEqual(startingValues(readSubfile(source, 'CTL', D)!, row('SFLFOLD'))['fold.key'], 'CF10');

        const both = [...withDrop, KW + 'SFLFOLD(CF04)'];
        const subfile = readSubfile(both, 'CTL', D)!;
        const values = withValue(subfile, startingValues(subfile, row('SFLDROP')), 'drop.key', 'CF11');
        const { changes } = readSubfileChanges(both, 'CTL', subfile, values);
        assert.deepStrictEqual(applySubfileChanges(both, 'CTL', changes!, D).slice(-2), [KW + 'SFLDROP(CF11)', KW + 'SFLFOLD(CF11)']);
    });
});

suite('Subfile Settings: the window', () => {
    // The settings for new subfiles are read from the extension's storage.
    suiteSetup(async () => { await vscode.extensions.getExtension('ChristianLarsen.dspf-edit')!.activate(); });

    /** Opens the window on a source and gives it answers: a row picked or removed, then what's asked. */
    async function run(lines: string[], steps: { pick: string; remove?: boolean; answers?: string[]; button?: string }[]): Promise<{ text: string[]; asked: string[] }> {
        const document = await vscode.workspace.openTextDocument({ content: lines.join('\n'), language: 'dds.dspf' });
        // As the extension's own listener does, which may not have run yet.
        ExtensionState.lastDdsEditor = await vscode.window.showTextDocument(document);
        ExtensionState.lastDdsDocument = document;
        const asked: string[] = [];
        const window = vscode.window as any;
        const originals = ['createQuickPick', 'showInputBox', 'showQuickPick', 'showWarningMessage', 'showInformationMessage', 'showErrorMessage'].map(key => [key, window[key]]);
        let step: typeof steps[number] | undefined;
        window.createQuickPick = () => {
            let accept = () => { }, trigger = (_: unknown) => { }, hide = () => { };
            const quickPick: any = {
                items: [], selectedItems: [], activeItems: [],
                onDidAccept: (f: () => void) => { accept = f; }, onDidTriggerItemButton: (f: () => void) => { trigger = f; }, onDidHide: (f: () => void) => { hide = f; },
                hide: () => hide(), dispose: () => { },
                show: () => {
                    step = steps.shift();
                    const item = step && quickPick.items.find((each: any) => each.row?.title === step!.pick);
                    if (!item) {
                        hide();
                    } else if (step!.remove) {
                        trigger({ item, button: item.buttons[1] });
                    } else {
                        quickPick.selectedItems = [item];
                        accept();
                    };
                }
            };
            return quickPick;
        };
        window.showInputBox = async (options: vscode.InputBoxOptions) => {
            const answer = step!.answers!.shift() ?? options.value!;
            asked.push(`${options.title}: ${options.value}`);
            const error = await options.validateInput!(answer);
            assert.strictEqual(error, null);
            return answer;
        };
        window.showQuickPick = async (items: vscode.QuickPickItem[]) => items.find(item => item.label === step!.answers![0]) && { label: step!.answers!.shift()! };
        window.showWarningMessage = async (message: string) => { asked.push(message); return step?.button; };
        window.showInformationMessage = async () => undefined;
        window.showErrorMessage = async (message: string) => { asked.push(message); };
        try {
            await showSubfileSettingsWindow('CTL');
        } finally {
            originals.forEach(([key, original]) => { window[key] = original; });
        };
        return { text: document.getText().split('\n'), asked };
    };
    const missing = (from: string[], other: string[]) => from.filter(line => !other.includes(line));

    test('changes, adds and removes, one after another', async () => {
        const { text, asked } = await run(source, [
            { pick: 'SFLSIZ, SFLPAG', answers: ['21', '20'] },
            { pick: 'SFLEND', answers: ['*PLUS', 'n5'] },
            { pick: 'SFLDLT', answers: ['82'] },
            { pick: 'OVERLAY', remove: true },
            { pick: 'SFLCSRRRN', remove: true, button: 'Delete' }
        ]);
        assert.deepStrictEqual(asked, [
            'SFLSIZ, SFLPAG — Size (1/2): 11', 'SFLSIZ, SFLPAG — Page (2/2): 10', 'SFLEND — Indicator (2/2): N80', 'SFLDLT — Indicator: 82',
            'No keyword will use field WSFLRRN any more. Delete it too?'
        ]);
        assert.deepStrictEqual(missing(text, source), [
            KW + 'SFLSIZ(0021)', KW + 'SFLPAG(0020)', '     A N05'.padEnd(44) + 'SFLEND(*PLUS)', '     A  82'.padEnd(44) + 'SFLDLT'
        ]);
        assert.ok(!text.some(line => /OVERLAY|SFLCSRRRN|WSFLRRN/.test(line)));
    });

    test('SFLDROP needs a page smaller than the size, said before asking', async () => {
        const lines = source.map(line => line.replace('SFLSIZ(0011)', 'SFLSIZ(0010)'));
        const { text, asked } = await run(lines, [{ pick: 'SFLDROP', answers: ['CF04'] }]);
        assert.deepStrictEqual(text, lines);
        assert.deepStrictEqual(asked, ['SFLDROP: With SFLDROP or SFLFOLD, the page must be smaller than the size.']);
    });
});

suite('Subfile Settings: the edit', () => {
    const cases: [string, string[], string[]][] = [
        ['in the middle', ['a', 'b', 'c'], ['a', 'x', 'y', 'c']],
        ['lines removed', ['a', 'b', 'c'], ['a', 'c']],
        ['added at the end', ['a', 'b'], ['a', 'b', 'c']],
        ['removed at the end', ['a', 'b', 'c'], ['a', 'b']],
        ['changed at the end', ['a', 'b'], ['a', 'x']],
        ['repeated lines', ['a', 'a', 'b'], ['a', 'a', 'a', 'b']],
        ['the whole source', ['a', 'b'], ['x', 'y', 'z']]
    ];
    for (const eol of ['\n', '\r\n']) {
        for (const [name, lines, newLines] of cases) {
            test(`${name} (${eol === '\n' ? 'LF' : 'CRLF'})`, async () => {
                const document = await vscode.workspace.openTextDocument({ content: lines.join(eol) });
                assert.ok(await vscode.workspace.applyEdit(lineEdit(document, lines, newLines)!));
                assert.strictEqual(document.getText(), newLines.join(eol));
            });
        };
    };

    test('nothing to change', async () => {
        const document = await vscode.workspace.openTextDocument({ content: 'a\nb' });
        assert.strictEqual(lineEdit(document, ['a', 'b'], ['a', 'b']), undefined);
    });
});
