import * as assert from 'assert';
import * as vscode from 'vscode';
import { findRecord } from '../dspf-edit.model/dspf-edit.model';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { findKeywordsUsingField, keywordUsesField, renameFieldInKeyword, renameFieldInKeywords } from '../dspf-edit.utils/dspf-edit.field-references';

const KW = '     A'.padEnd(44, ' ');

const source = [
    '     A          R SFL                       SFL',
    '     A            WSFLRRN        5S 0H',
    '     A          R CTL                       SFLCTL(SFL)',
    KW + 'SFLSIZ(0011) SFLPAG(0010)',
    KW + 'RTNCSRLOC(&WSREC &WSFLD)',
    '     A  50                                  SFLCSRRRN(&WSFLRRN)',
    '     A            WSREC         10A  H',
    '     A            WSFLD         10A  H',
    '     A            WSFLRRN        5S 0H',
    '     A            OPTION         1A  B  5  2ERRMSGID(USR0001 MYMSGF &WSREC)',
    '     A                                  6  2\'&WSREC\''
];

async function renamed(lines: string[], record: string, oldName: string, newName: string) {
    const document = await vscode.workspace.openTextDocument({ content: lines.join('\n') });
    const editor = await vscode.window.showTextDocument(document);
    const keywords = await renameFieldInKeywords(editor, record, oldName, newName);
    const result = document.getText().split('\n').map(line => line.trimEnd());
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    return { keywords, result };
};

suite('Keywords that use a field', () => {
    test('renames parameters, not texts nor longer names', () => {
        assert.strictEqual(renameFieldInKeyword('RTNCSRLOC(&A &AB)', 'A', 'NEW'), 'RTNCSRLOC(&NEW &AB)');
        assert.strictEqual(renameFieldInKeyword("ERRMSG('Q&A, it''s &A' &A)", 'A', 'B'), "ERRMSG('Q&A, it''s &A' &B)");
        assert.strictEqual(renameFieldInKeyword('CSRLOC(LIN POS)', 'LIN', 'ROW'), 'CSRLOC(ROW POS)');
        assert.strictEqual(renameFieldInKeyword('SFLCSRRRN(&$RRN#)', '$RRN#', 'A$$B'), 'SFLCSRRRN(&A$$B)');
        assert.strictEqual(keywordUsesField('SFLCTL(SFL)', 'SFL'), false);
        assert.strictEqual(keywordUsesField('window(&lin &pos 10 40)', 'LIN'), true);
    });

    test('a renamed field changes in the keywords of its record, and nowhere else', async () => {
        const { keywords, result } = await renamed(source, 'CTL', 'WSREC', 'CSRREC');
        assert.deepStrictEqual(keywords, ['RTNCSRLOC', 'ERRMSGID']);
        const expected = [...source];
        expected[4] = KW + 'RTNCSRLOC(&CSRREC &WSFLD)';
        expected[9] = expected[9].replace('&WSREC', '&CSRREC');
        assert.deepStrictEqual(result, expected);

        const other = await renamed(source, 'SFL', 'WSFLRRN', 'RRN');
        assert.deepStrictEqual(other, { keywords: [], result: source });
    });

    test('the keyword keeps its indicator, and takes another line when it no longer fits', async () => {
        assert.strictEqual((await renamed(source, 'CTL', 'WSFLRRN', 'RRN')).result[5], '     A  50                                  SFLCSRRRN(&RRN)');

        const long = [
            '     A          R WIN',
            KW + 'WINDOW(&L &POSITION01 10 40 *NOMSGL-',
            KW + 'IN)',
            '     A            L              3S 0P',
            '     A            POSITION01     3S 0P'
        ];
        const { result } = await renamed(long, 'WIN', 'L', 'LINENUMBER');
        assert.ok(result.every(line => line.length <= 80));
        parseDocument(result.join('\n'));
        assert.strictEqual(findRecord('WIN')?.attributes?.[0].value, 'WINDOW(&LINENUMBER &POSITION01 10 40 *NOMSGLIN)');
        assert.strictEqual(result.length, long.length);
    });

    test('elements being removed too do not count', () => {
        parseDocument(source.join('\n'));
        const record = findRecord('CTL')!;
        assert.deepStrictEqual(findKeywordsUsingField(record, 'WSREC').map(k => k.lineIndex), [4, 9]);
        assert.deepStrictEqual(findKeywordsUsingField(record, 'WSREC', new Set([9])).map(k => k.lineIndex), [4]);
    });
});
