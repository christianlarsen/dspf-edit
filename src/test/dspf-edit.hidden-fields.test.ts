import * as assert from 'assert';
import * as vscode from 'vscode';
import { hiddenFieldLine, insertHiddenField, insertHiddenFieldLines } from '../dspf-edit.commands/dspf-edit.hidden-fields';

const KW = '     A'.padEnd(44, ' ');

/** Runs an edit on a source in an editor and returns the lines it leaves. */
async function edited(source: string[], edit: (editor: vscode.TextEditor) => Promise<unknown>): Promise<string[]> {
    const document = await vscode.workspace.openTextDocument({ content: source.join('\n') });
    const editor = await vscode.window.showTextDocument(document);
    await edit(editor);
    const lines = document.getText().split('\n').map(l => l.trimEnd());
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    return lines;
};

const alpha = (name: string) => hiddenFieldLine(name, { type: 'A', length: 10 });
const numeric = (name: string) => hiddenFieldLine(name, { type: 'S', length: 8, decimals: 0 });

suite('Hidden fields: added after the ones at the top of the record', () => {
    // A subfile control record with keywords (a comment, continuation lines, indicators) and
    // hidden fields, then its subfile record, with no keywords.
    const ctlKeywords = [
        '     A          R SFLWCAB01                 SFLCTL(SFLWDET01)',
        '     A*%%TS  SD  20260911  202751  LARSEN      REL-V7R5M0  5770-WDS',
        KW + 'CF01(01 \'Inicio Datos\')',
        KW + 'CA20(20 \'Desc.ampliada filtros sele-',
        KW + 'ccion\')',
        KW + 'RTNCSRLOC(&WSNOMREG &WSNOMCAM)',
        KW + 'OVERLAY',
        '     A N80                                  SFLDSP',
        '     A  31                                  SFLMSG(\'No hay nombre de archivo LO-',
        KW + 'G\' 31)',
        KW + 'WINDOW(MANDATOS01)'
    ];
    const ctlFields = [alpha('WSNOMREG'), alpha('WSNOMCAM'), '     A            OPCION         1A  B  5  2'];
    const sflRecord = [
        '     A          R SFLWDET01                 SFL',
        '     A*%%TS  SD  20260618  163224  CLV         REL-V7R5M0  5770-WDS'
    ];
    const sflFields = ['     A            WSDATO        10A  O  5  2'];
    const source = [...ctlKeywords, ...ctlFields, ...sflRecord, ...sflFields];

    test('after the last hidden field, not sorted', async () => {
        const lines = await edited(source, editor => insertHiddenField(editor, 'SFLWCAB01', alpha('WSAAA')));
        assert.deepStrictEqual(lines.slice(0, ctlKeywords.length + 4), [...ctlKeywords, alpha('WSNOMREG'), alpha('WSNOMCAM'), alpha('WSAAA'), ctlFields[2]]);
    });

    test('right under the record name and its comment when the record has no keywords nor hidden fields', async () => {
        const lines = await edited(source, editor => insertHiddenField(editor, 'SFLWDET01', numeric('WSFECHA8')));
        assert.deepStrictEqual(lines.slice(-4), [...sflRecord, numeric('WSFECHA8'), ...sflFields]);
    });

    test('right after the record keywords when it has no hidden fields', async () => {
        const lines = await edited(['     A          R REC1', KW + 'OVERLAY', '     A            NAME          10A  B  5  2'], editor => insertHiddenField(editor, 'REC1', alpha('NEW')));
        assert.deepStrictEqual(lines, ['     A          R REC1', KW + 'OVERLAY', alpha('NEW'), '     A            NAME          10A  B  5  2']);
    });

    test('after a hidden field\'s keyword lines, several in the order given', async () => {
        const withKeyword = ['     A          R REC1', alpha('BBB'), KW + 'SFLRCDNBR(CURSOR)', '     A            NAME          10A  B  5  2'];
        const lines = await edited(withKeyword, editor => insertHiddenFieldLines(editor, 'REC1', [alpha('ZZZ'), alpha('AAA')]));
        assert.deepStrictEqual(lines, ['     A          R REC1', alpha('BBB'), KW + 'SFLRCDNBR(CURSOR)', alpha('ZZZ'), alpha('AAA'), '     A            NAME          10A  B  5  2']);
    });

    test('a record at the end of the source with nothing in it yet', async () => {
        const lines = await edited(['     A          R REC1', KW + 'OVERLAY'], editor => insertHiddenField(editor, 'REC1', alpha('NEW')));
        assert.deepStrictEqual(lines, ['     A          R REC1', KW + 'OVERLAY', alpha('NEW')]);
    });
});
