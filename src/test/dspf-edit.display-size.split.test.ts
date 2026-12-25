import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseDocument, rewriteWindowDefinition } from '../dspf-edit.parser/dspf-edit.parser';
import { findRecord } from '../dspf-edit.model/dspf-edit.model';
import { applyDisplayFormatSplitEdit } from '../dspf-edit.utils/dspf-edit.display-size';

const KW = '     A' + ' '.repeat(38);
const DS4 = '     A  *DS4' + ' '.repeat(32);
const FORMATS = ['*DS3', '*DS4'];

/**
 * Edits one keyword of a record while previewing `activeFormat`, the way the preview does, and
 * returns the source afterwards.
 */
async function splitEdit(source: string[], recordName: string, keyword: string, activeFormat: string,
    generateLine: (lineText: string) => string): Promise<string[]> {
    parseDocument(source.join('\n'));
    const candidates = findRecord(recordName)?.attributes?.filter(a => a.value.toUpperCase().startsWith(keyword + '(')) ?? [];
    assert.ok(candidates.length > 0, `${recordName} has ${keyword}`);

    const document = await vscode.workspace.openTextDocument({ content: source.join('\n') });
    await vscode.window.showTextDocument(document);
    const workspaceEdit = new vscode.WorkspaceEdit();
    applyDisplayFormatSplitEdit(workspaceEdit, document, candidates, activeFormat, FORMATS, generateLine);
    assert.ok(await vscode.workspace.applyEdit(workspaceEdit));
    const lines = document.getText().split('\n').map(l => l.trimEnd());
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    return lines;
}

const moveWindow = (row: number, col: number) => (lineText: string) => rewriteWindowDefinition(lineText, { start: { row, col } });

suite('Display sizes: a keyword changed for one size only', () => {
    const header = ['     A                                      DSPSIZ(24 80 *DS3 27 132 *DS4)'];

    test('WINDOW on the record line: the *DS4 line has only the keyword, not the record again', async () => {
        const source = [
            ...header,
            '     A          R WIN01                     WINDOW(8 20 6 36)',
            KW + "WDWTITLE((*TEXT 'Confirmar'))",
            '     A                                  2  2\'Borrar el cliente?\''
        ];
        assert.deepStrictEqual(await splitEdit(source, 'WIN01', 'WINDOW', '*DS4', moveWindow(19, 91)), [
            ...header,
            '     A          R WIN01                     WINDOW(8 20 6 36)',
            DS4 + 'WINDOW(19 91 6 36)',
            KW + "WDWTITLE((*TEXT 'Confirmar'))",
            '     A                                  2  2\'Borrar el cliente?\''
        ]);
    });

    test('changed while previewing the primary size: the record line gets the new value, *DS4 keeps the old one', async () => {
        const source = [...header, '     A          R WIN01                     WINDOW(8 20 6 36)'];
        assert.deepStrictEqual(await splitEdit(source, 'WIN01', 'WINDOW', '*DS3', moveWindow(3, 5)), [
            ...header,
            '     A          R WIN01                     WINDOW(3 5 6 36)',
            DS4 + 'WINDOW(8 20 6 36)'
        ]);
    });

    test('WINDOW on its own line, as before', async () => {
        const source = [...header, '     A          R WIN02', KW + 'WINDOW(4 10 15 40)', KW + 'OVERLAY'];
        assert.deepStrictEqual(await splitEdit(source, 'WIN02', 'WINDOW', '*DS4', moveWindow(10, 87)), [
            ...header,
            '     A          R WIN02',
            KW + 'WINDOW(4 10 15 40)',
            DS4 + 'WINDOW(10 87 15 40)',
            KW + 'OVERLAY'
        ]);
    });

    test('another keyword on the same line is not copied to the *DS4 line', async () => {
        const source = [
            ...header,
            '     A          R SFL01                     SFL',
            '     A            OPC            1A  B  4  2',
            '     A          R CTL01                     SFLCTL(SFL01)',
            KW + 'SFLSIZ(0011) SFLPAG(0010)'
        ];
        const lines = await splitEdit(source, 'CTL01', 'SFLPAG', '*DS4', line => line.replace(/SFLPAG\(\s*\d+\s*\)/i, 'SFLPAG(0013)'));
        assert.deepStrictEqual(lines.slice(-2), [KW + 'SFLSIZ(0011) SFLPAG(0010)', DS4 + 'SFLPAG(0013)']);
    });
});
