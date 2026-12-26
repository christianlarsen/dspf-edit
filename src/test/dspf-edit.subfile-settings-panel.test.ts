import * as assert from 'assert';
import * as vscode from 'vscode';
import { DEFAULT_NEW_SUBFILE_SETTINGS, subfileControlLines } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { applySubfileChanges, readSubfile } from '../dspf-edit.utils/dspf-edit.subfile-source';
import { NewSubfileFormValues, newSubfileFormValues } from '../dspf-edit.webview/dspf-edit.new-subfile-form';
import { lineEdit, readSubfileChanges } from '../dspf-edit.webview/dspf-edit.subfile-settings-panel';

const KW = '     A'.padEnd(44, ' ');
const D = DEFAULT_NEW_SUBFILE_SETTINGS;
const head = ['     A          R SFL                       SFL', '     A          R CTL                       SFLCTL(SFL)', KW + 'SFLSIZ(0011)', KW + 'SFLPAG(0010)'];
const source = [...head, ...subfileControlLines(D)];

function read(lines: string[], typed: NewSubfileFormValues) {
    const subfile = readSubfile(lines, 'CTL', D)!;
    return readSubfileChanges(lines, 'CTL', subfile, { ...newSubfileFormValues(subfile.settings), ...typed });
};

suite('Subfile Settings: the form', () => {
    test('nothing typed changes nothing', () => {
        const { changes } = read(source, {});
        assert.deepStrictEqual(applySubfileChanges(source, 'CTL', changes!, D), source);
    });

    test('hidden fields are renamed or removed', () => {
        const { changes } = read(source, { 'field.NRR.name': 'lastrrn', 'field.NBR.keep': false, 'field.NBR.name': '9bad' });
        assert.deepStrictEqual([changes?.renamedFields, changes?.removedFields], [{ NRR: 'LASTRRN' }, ['NBR']]);
        assert.deepStrictEqual(Object.keys(read(source, { 'field.NRR.name': '9bad' }).errors ?? {}), ['field.NRR.name']);
        assert.deepStrictEqual(Object.keys(read(source, { 'field.NRR.name': 'WSFLRRN' }).errors ?? {}), ['field.NRR.name']);
    });

    test('new values are checked', () => {
        assert.deepStrictEqual(Object.keys(read(source, { size: '' }).errors ?? {}), ['size']);
        assert.deepStrictEqual(Object.keys(read(source, { 'end.condition': '' }).errors ?? {}), ['end.condition']);
        assert.deepStrictEqual(Object.keys(read(source, { 'drop.include': true, size: '10' }).errors ?? {}), ['page']);
    });

    test('what the source already has wrong does not stop other changes', () => {
        const wrong = [...head.slice(0, 2), KW + 'SFLSIZ(10) SFLPAG(10)', KW + 'SFLDSP SFLCLR SFLEND(*MORE)', KW + 'SFLDROP(CF04)', KW + 'SFLFOLD(CF05)'];
        assert.ok(read(wrong, { 'overlay.include': true }).changes);
        assert.deepStrictEqual(Object.keys(read(wrong, { page: '11' }).errors ?? {}), ['page']);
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
