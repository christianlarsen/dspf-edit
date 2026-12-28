import * as assert from 'assert';
import * as vscode from 'vscode';
import { ExtensionState } from '../dspf-edit.states/state';
import { DEFAULT_NEW_SUBFILE_SETTINGS, subfileControlLines } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { applySubfileChanges, readSubfile } from '../dspf-edit.utils/dspf-edit.subfile-source';
import { NewSubfileFormValues } from '../dspf-edit.webview/dspf-edit.new-subfile-form';
import {
    lineEdit, pendingSettings, readSubfileChanges, showSubfileSettingsWindow, subfileSettingItems, takeChecks, withValue
} from '../dspf-edit.commands/dspf-edit.subfile-settings';

const KW = '     A'.padEnd(44, ' ');
const D = DEFAULT_NEW_SUBFILE_SETTINGS;
const head = ['     A          R SFL                       SFL', '     A          R CTL                       SFLCTL(SFL)', KW + 'SFLSIZ(0011)', KW + 'SFLPAG(0010)'];
const source = [...head, ...subfileControlLines(D)];

function read(lines: string[], typed: NewSubfileFormValues) {
    const subfile = readSubfile(lines, 'CTL', D)!;
    const pending = pendingSettings(subfile);
    return readSubfileChanges(lines, 'CTL', subfile, { ...pending, values: { ...pending.values, ...typed } });
};

/** The list, and the titles or names of what's checked in it after checking and unchecking some. */
function list(lines: string[], check: string[] = [], uncheck: string[] = []) {
    const subfile = readSubfile(lines, 'CTL', D)!;
    const pending = pendingSettings(subfile);
    const items = subfileSettingItems(subfile, pending);
    const title = (item: typeof items[number]) => item.row?.title ?? item.field?.name ?? '';
    const all = items.filter(item => item.kind === undefined);
    const checked = all.filter(item => item.field || (item.row!.include ? pending.values[item.row!.include] : title(item) !== 'SFLDSP' || subfile.hasDisplay));
    const after = takeChecks(subfile, pending, items, all.filter(item => (checked.includes(item) || check.includes(title(item))) && !uncheck.includes(title(item))));
    return { items, checked: checked.map(title), after: after.map(title), pending };
};

suite('Subfile Settings: the list', () => {
    test('every keyword and hidden field, checked if the record has it', () => {
        const { items, checked } = list(source);
        assert.deepStrictEqual(items.map(item => item.label), [
            'Keywords',
            'SFLSIZ(0011) SFLPAG(0010)', 'OVERLAY', 'RTNCSRLOC(&WSRECNAM &WSFLDNAM)', 'SFLCSRRRN(&WSFLRRN)', 'SFLDSP', 'SFLDSPCTL', 'SFLCLR',
            'SFLINZ', 'SFLDLT', 'SFLEND(*MORE)', 'SFLDROP(CF10)', 'SFLFOLD(CF10)', 'SFLRCDNBR(CURSOR) on NBR',
            'Hidden fields', 'NRR', 'NBR'
        ]);
        assert.deepStrictEqual(checked, ['SFLSIZ, SFLPAG', 'OVERLAY', 'RTNCSRLOC', 'SFLCSRRRN', 'SFLDSP', 'SFLDSPCTL', 'SFLCLR', 'SFLEND', 'NRR', 'NBR']);
        assert.match(items.find(item => item.row?.title === 'SFLEND')?.description ?? '', /^N80 /);
    });

    test('what cannot be unchecked is checked again', () => {
        const lines = [...head, '     A  01N02'.padEnd(44) + 'SFLCLR', KW + 'SFLDSP', KW + 'OVERLAY'];
        const { items, after } = list(lines, [], ['SFLSIZ, SFLPAG', 'SFLCLR', 'SFLDSP', 'OVERLAY']);
        assert.deepStrictEqual(after, ['SFLSIZ, SFLPAG', 'SFLDSP', 'SFLCLR']);
        assert.ok(items.some(item => item.label === '$(lock) SFLCLR' && item.detail && item.buttons?.length === 0));
    });

    test('SFLRCDNBR goes with its field', () => {
        const lines = source.map(line => line.includes('NBR ') ? line.padEnd(44) + 'SFLRCDNBR(CURSOR)' : line);
        assert.ok(!list(lines, [], ['NBR']).after.includes('SFLRCDNBR'));
        assert.ok(list(lines, [], ['SFLRCDNBR']).after.includes('NBR'));
    });

    test('SFLFOLD takes the key of SFLDROP', () => {
        assert.strictEqual(list([...head, KW + 'SFLDROP(CF04)'], ['SFLFOLD']).pending.values['fold.key'], 'CF04');
        assert.strictEqual(list(source, ['SFLFOLD']).pending.values['fold.key'], 'CF10');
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
        const both = [...head, KW + 'SFLDROP(CF04)', KW + 'SFLFOLD(CF04)'];
        const subfile = readSubfile(both, 'CTL', D)!;
        const pending = pendingSettings(subfile);
        const { changes } = readSubfileChanges(both, 'CTL', subfile, { ...pending, values: withValue(subfile, pending.values, 'drop.key', 'CF11') });
        assert.deepStrictEqual(applySubfileChanges(both, 'CTL', changes!, D).slice(-2), [KW + 'SFLDROP(CF11)', KW + 'SFLFOLD(CF11)']);
    });
});

suite('Subfile Settings: the window', () => {
    // The settings for new subfiles are read from the extension's storage.
    suiteSetup(async () => { await vscode.extensions.getExtension('ChristianLarsen.dspf-edit')!.activate(); });

    /** Each time the list is shown: what's checked and unchecked, and then the pencil pressed, Enter or Escape. */
    interface Step { check?: string[]; uncheck?: string[]; pencil?: string; escape?: boolean; answers?: string[]; button?: string };

    async function run(lines: string[], steps: Step[]): Promise<{ text: string[]; asked: string[]; left: number }> {
        const document = await vscode.workspace.openTextDocument({ content: lines.join('\n'), language: 'dds.dspf' });
        // As the extension's own listener does, which may not have run yet.
        ExtensionState.lastDdsEditor = await vscode.window.showTextDocument(document);
        ExtensionState.lastDdsDocument = document;
        const asked: string[] = [];
        const window = vscode.window as any;
        const originals = ['createQuickPick', 'showInputBox', 'showQuickPick', 'showWarningMessage', 'showInformationMessage', 'showErrorMessage'].map(key => [key, window[key]]);
        let step: Step | undefined;
        window.createQuickPick = () => {
            const events: Record<string, (event?: unknown) => void> = {};
            const on = (name: string) => (listener: () => void) => { events[name] = listener; };
            const quickPick: any = {
                items: [], selectedItems: [], activeItems: [],
                onDidAccept: on('accept'), onDidTriggerItemButton: on('button'), onDidHide: on('hide'), onDidChangeSelection: on('selection'),
                hide: () => events.hide(), dispose: () => { },
                show: () => {
                    step = steps.shift();
                    const named = (names: string[] = []) => quickPick.items.filter((item: any) => names.includes(item.row?.title ?? item.field?.name));
                    for (const item of named(step?.check)) {
                        quickPick.selectedItems = [...quickPick.selectedItems, item];
                        events.selection(quickPick.selectedItems);
                    };
                    for (const item of named(step?.uncheck)) {
                        quickPick.selectedItems = quickPick.selectedItems.filter((each: unknown) => each !== item);
                        events.selection(quickPick.selectedItems);
                    };
                    if (!step || step.escape) {
                        events.hide();
                    } else if (step.pencil) {
                        const [item] = named([step.pencil]);
                        events.button({ item, button: item.buttons[0] });
                    } else {
                        events.accept();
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
        return { text: document.getText().split('\n'), asked, left: steps.length };
    };
    const missing = (from: string[], other: string[]) => from.filter(line => !other.includes(line));

    test('checks, unchecks and changes values, written with Enter', async () => {
        const { text, asked } = await run(source, [
            { pencil: 'SFLSIZ, SFLPAG', answers: ['21', '20'] },
            { check: ['SFLDLT', 'SFLRCDNBR'], uncheck: ['OVERLAY', 'NRR'], pencil: 'SFLEND', answers: ['*PLUS', 'n5'] },
            { uncheck: ['SFLCSRRRN'], button: 'Delete' }
        ]);
        assert.deepStrictEqual(asked, [
            'SFLSIZ, SFLPAG — Size (1/2): 11', 'SFLSIZ, SFLPAG — Page (2/2): 10', 'SFLEND — Indicator (2/2): N80',
            'No keyword will use field WSFLRRN any more. Delete it too?'
        ]);
        assert.deepStrictEqual(missing(text, source), [
            KW + 'SFLSIZ(0021)', KW + 'SFLPAG(0020)', '     A N05'.padEnd(44) + 'SFLEND(*PLUS)', '     A  82'.padEnd(44) + 'SFLDLT',
            '     A            NBR            4S 0H'.padEnd(44) + 'SFLRCDNBR(CURSOR)'
        ]);
        assert.ok(!text.some(line => /OVERLAY|SFLCSRRRN|WSFLRRN|NRR/.test(line)));
    });

    test('Escape writes nothing, and checking again leaves it as it was', async () => {
        assert.deepStrictEqual((await run(source, [{ uncheck: ['NRR', 'OVERLAY', 'SFLEND'], escape: true }])).text, source);
        const { text, asked } = await run(source, [{ uncheck: ['NRR', 'OVERLAY', 'RTNCSRLOC'], pencil: 'NBR', answers: ['NBR'] }, { check: ['NRR', 'OVERLAY', 'RTNCSRLOC'] }]);
        assert.deepStrictEqual(text, source);
        assert.deepStrictEqual(asked, ['NBR — Name: NBR']);
    });

    test('hidden fields are renamed, also the one of SFLRCDNBR', async () => {
        const lines = source.map(line => line.includes('NBR ') ? line.padEnd(44) + 'SFLRCDNBR(CURSOR)' : line);
        const renamed = ['     A            LASTRRN        4S 0H', '     A            PAGNBR         4S 0H'];
        const steps = (): Step[] => [{ pencil: 'NRR', answers: ['lastrrn'] }, { pencil: 'NBR', answers: ['PAGNBR'] }];
        assert.deepStrictEqual(missing((await run(lines, [...steps(), {}])).text, lines), [renamed[0], renamed[1].padEnd(44) + 'SFLRCDNBR(CURSOR)']);
        // Taking SFLRCDNBR out, or adding it, keeps the field and its new name.
        assert.deepStrictEqual(missing((await run(lines, [...steps(), { uncheck: ['SFLRCDNBR'] }])).text, lines), renamed);
        const added = await run(source, [{ check: ['SFLRCDNBR'], pencil: 'NBR', answers: ['PAGNBR'] }, {}]);
        assert.deepStrictEqual(missing(added.text, source), [renamed[1].padEnd(44) + 'SFLRCDNBR(CURSOR)']);
        assert.strictEqual(added.text.length, source.length);
    });

    test('with two display sizes, the one of the preview', async () => {
        const onDS4 = (keyword: string) => '     A  *DS4'.padEnd(44) + keyword;
        const lines = [KW + 'DSPSIZ(24 80 *DS3 27 132 *DS4)', ...head, onDS4('SFLSIZ(0016)'), onDS4('SFLPAG(0015)'), KW + 'SFLDSP'];
        ExtensionState.previewDisplayFormat = '*DS4';
        try {
            const { text, asked } = await run(lines, [{ pencil: 'SFLSIZ, SFLPAG', answers: ['18', '17'] }, {}]);
            assert.deepStrictEqual(asked, ['SFLSIZ, SFLPAG — Size (1/2): 16', 'SFLSIZ, SFLPAG — Page (2/2): 15']);
            assert.deepStrictEqual(missing(text, lines), [onDS4('SFLSIZ(0018)'), onDS4('SFLPAG(0017)')]);
        } finally {
            ExtensionState.previewDisplayFormat = undefined;
        };
    });

    test('what is wrong is said, and the list comes back', async () => {
        const lines = source.map(line => line.replace('SFLSIZ(0011)', 'SFLSIZ(0010)'));
        const { text, asked, left } = await run(lines, [{ check: ['SFLDROP'] }, { pencil: 'SFLSIZ, SFLPAG', answers: ['11', '10'] }, {}]);
        assert.strictEqual(asked[0], 'SFLSIZ, SFLPAG: With SFLDROP or SFLFOLD, the page must be smaller than the size.');
        assert.deepStrictEqual(missing(text, lines), [KW + 'SFLSIZ(0011)', KW + 'SFLDROP(CF10)']);
        assert.strictEqual(left, 0);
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
