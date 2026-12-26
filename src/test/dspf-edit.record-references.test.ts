import * as assert from 'assert';
import * as vscode from 'vscode';
import { renameRecordInKeyword, renameRecordInKeywords } from '../dspf-edit.utils/dspf-edit.record-references';

const KW = '     A'.padEnd(44, ' ');

suite('Keywords that name a record', () => {
    test('renames the record, and not what only looks like it', () => {
        const rename = (keyword: string) => renameRecordInKeyword(keyword, 'REC', 'NEW');
        assert.strictEqual(rename('SFLCTL(REC)'), 'SFLCTL(NEW)');
        assert.strictEqual(rename('WINDOW( rec )'), 'WINDOW( NEW )');
        assert.strictEqual(rename('ERASE(REC1 REC OTHER)'), 'ERASE(REC1 NEW OTHER)');
        assert.strictEqual(rename("MNUBARCHC(1 REC 'REC')"), "MNUBARCHC(1 NEW 'REC')");
        assert.strictEqual(rename('REFFLD(REC/FIELD *SRC)'), 'REFFLD(NEW/FIELD *SRC)');
        for (const same of ['SFLCTL(REC1)', 'WINDOW(REC1)', 'HLPRCD(REC HELPFILE)', 'REFFLD(REC/FIELD LIB/FILE)', 'REFFLD(REC *SRC)', "WDWTITLE((*TEXT 'REC'))", 'RTNCSRLOC(&REC &FLD)']) {
            assert.strictEqual(rename(same), same);
        };
    });

    test('changes every record of the file that names it', async () => {
        const lines = [
            KW + 'HLPRCD(WIN)',
            '     A          R WIN                       WINDOW(2 2 10 40)',
            '     A          R SFL                       SFL',
            '     A            FLD1          10A  O  5  2',
            '     A          R CTL                       SFLCTL(SFL)',
            KW + 'OVERLAY WINDOW(WIN)',
            '     A          R KEYS                      WINDOW(WIN)'
        ];
        const document = await vscode.workspace.openTextDocument({ content: lines.join('\n') });
        const editor = await vscode.window.showTextDocument(document);
        assert.deepStrictEqual(await renameRecordInKeywords(editor, 'WIN', 'WINDOW01'), ['HLPRCD', 'WINDOW']);
        assert.deepStrictEqual(await renameRecordInKeywords(editor, 'SFL', 'DETAIL'), ['SFLCTL']);
        const expected = lines.map(line => line.replace('(WIN)', '(WINDOW01)').replace('(SFL)', '(DETAIL)'));
        assert.deepStrictEqual(document.getText().split('\n'), expected);
        await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    });
});
