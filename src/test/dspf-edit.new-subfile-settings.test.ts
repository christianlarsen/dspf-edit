import * as assert from 'assert';
import {
    DEFAULT_NEW_SUBFILE_SETTINGS, NewSubfileSettings, newSubfileNeedsPaging, newSubfilePreviewLines, subfileControlFieldNames, subfileControlLines
} from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { newSubfileFormValues, readNewSubfileForm } from '../dspf-edit.webview/dspf-edit.new-subfile-form';

const withSettings = (changes: Partial<NewSubfileSettings>): NewSubfileSettings => ({ ...DEFAULT_NEW_SUBFILE_SETTINGS, ...changes });

suite('New subfile settings', () => {
    test('the default settings write the standard control record', () => {
        assert.deepStrictEqual(subfileControlLines(DEFAULT_NEW_SUBFILE_SETTINGS), [
            '     A                                      OVERLAY',
            '     A                                      RTNCSRLOC(&WSRECNAM &WSFLDNAM)',
            '     A                                      SFLCSRRRN(&WSFLRRN)',
            '     A N80                                  SFLDSP',
            '     A N80                                  SFLDSPCTL',
            '     A  80                                  SFLCLR',
            '     A N80                                  SFLEND(*MORE)',
            '     A            NRR            4S 0H',
            '     A            NBR            4S 0H',
            '     A            WSRECNAM      10A  H',
            '     A            WSFLDNAM      10A  H',
            '     A            WSFLRRN        5S 0H'
        ]);
    });

    test('the preview is the whole control record', () => {
        const start = (settings: NewSubfileSettings) => newSubfilePreviewLines(settings).slice(0, 3);
        assert.deepStrictEqual(start(DEFAULT_NEW_SUBFILE_SETTINGS), [
            '     A          R SFLCTL                    SFLCTL(SFL)',
            '     A                                      SFLSIZ(....)',
            '     A                                      SFLPAG(....)'
        ]);
        const sized = withSettings({ size: '15', page: '14' });
        assert.deepStrictEqual(start(sized).slice(1), [
            '     A                                      SFLSIZ(0015)',
            '     A                                      SFLPAG(0014)'
        ]);
        assert.deepStrictEqual(newSubfilePreviewLines(sized).slice(3), subfileControlLines(sized));
    });

    test('leaving out a keyword leaves out its hidden fields', () => {
        const settings = withSettings({
            cursorLocation: { ...DEFAULT_NEW_SUBFILE_SETTINGS.cursorLocation, include: false },
            programFields: []
        });
        assert.deepStrictEqual(subfileControlFieldNames(settings), ['WSFLRRN']);
        assert.ok(!subfileControlLines(settings).some(line => /RTNCSRLOC|WSRECNAM|WSFLDNAM/.test(line)));
    });

    test('a renamed field changes in the keyword and in its definition', () => {
        const lines = subfileControlLines(withSettings({ cursorRecordNumber: { include: true, field: 'CURSORRRN1' } }));
        assert.ok(lines.includes(' '.repeat(5) + 'A' + ' '.repeat(38) + 'SFLCSRRRN(&CURSORRRN1)'));
        assert.ok(lines.includes(' '.repeat(5) + 'A' + ' '.repeat(12) + 'CURSORRRN1' + ' '.repeat(5) + '5S 0H'));
    });

    test('each keyword has its own indicator', () => {
        const lines = subfileControlLines(withSettings({
            display: { condition: '' },
            end: { include: true, condition: '91', type: '*PLUS' }
        }));
        assert.ok(lines.includes(' '.repeat(5) + 'A' + ' '.repeat(38) + 'SFLDSP'));
        assert.ok(lines.includes('     A  91'.padEnd(44, ' ') + 'SFLEND(*PLUS)'));
    });
});

suite('New subfile settings: the Configuration form', () => {
    const read = (changes: Record<string, string | boolean>) =>
        readNewSubfileForm({ ...newSubfileFormValues(DEFAULT_NEW_SUBFILE_SETTINGS), ...changes });

    test('settings survive the form unchanged', () => {
        assert.deepStrictEqual(read({}).settings, DEFAULT_NEW_SUBFILE_SETTINGS);
    });

    test('indicators and names are tidied up', () => {
        const { settings } = read({ 'end.condition': 'n5', 'overlay.condition': ' 7 ', 'cursorRecordNumber.field': 'rrn', programFields: 'a b,, c' });
        assert.strictEqual(settings?.end.condition, 'N05');
        assert.strictEqual(settings?.overlay.condition, '07');
        assert.strictEqual(settings?.cursorRecordNumber.field, 'RRN');
        assert.deepStrictEqual(settings?.programFields, ['A', 'B', 'C']);
        assert.deepStrictEqual(read({ programFields: '' }).settings?.programFields, []);
    });

    test('SFLCLR and SFLEND need an indicator, SFLDSP does not', () => {
        assert.deepStrictEqual(Object.keys(read({ 'clear.condition': '', 'end.condition': '', 'display.condition': '' }).errors ?? {}), ['clear.condition', 'end.condition']);
    });

    test('wrong indicators and names, and a field defined twice', () => {
        for (const wrong of ['00', 'X80', 'N']) {
            assert.deepStrictEqual(Object.keys(read({ 'display.condition': wrong }).errors ?? {}), ['display.condition']);
        };
        assert.deepStrictEqual(Object.keys(read({ 'cursorLocation.recordField': '1ABC' }).errors ?? {}), ['cursorLocation.recordField']);
        assert.deepStrictEqual(Object.keys(read({ programFields: 'NRR, wsflrrn' }).errors ?? {}), ['programFields']);
    });

    test('SFLDROP and SFLFOLD: their key, the same for both, and their lines', () => {
        const both = { 'drop.include': true, 'fold.include': true, 'fold.condition': '41' };
        const { settings } = read({ ...both, 'drop.key': 'cf4', 'fold.key': 'CF04' });
        const lines = subfileControlLines(settings!);
        assert.ok(lines.includes(' '.repeat(5) + 'A' + ' '.repeat(38) + 'SFLDROP(CF04)'));
        assert.ok(lines.includes('     A  41'.padEnd(44, ' ') + 'SFLFOLD(CF04)'));
        assert.strictEqual(newSubfileNeedsPaging(settings!), true);
        assert.strictEqual(newSubfileNeedsPaging(DEFAULT_NEW_SUBFILE_SETTINGS), false);

        assert.deepStrictEqual(Object.keys(read({ ...both, 'fold.key': 'CF05' }).errors ?? {}), ['fold.key']);
        assert.ok(read({ 'drop.include': true, 'fold.key': 'CF05' }).settings);
        for (const wrong of ['', 'F10', 'CF00', 'CF25', 'CB01']) {
            assert.deepStrictEqual(Object.keys(read({ 'drop.include': true, 'drop.key': wrong }).errors ?? {}), ['drop.key']);
        };
    });

    test('SFLINZ, SFLDLT and SFLRCDNBR', () => {
        const all = { 'initialize.include': true, 'initialize.type': 'SFLINZ SFLRNA', 'delete.include': true, 'recordNumber.include': true };
        const lines = subfileControlLines(read(all).settings!);
        const start = lines.indexOf('     A  81'.padEnd(44) + 'SFLINZ');
        assert.deepStrictEqual(lines.slice(start + 1, start + 3), [' '.repeat(5) + 'A' + ' '.repeat(38) + 'SFLRNA', '     A  82'.padEnd(44) + 'SFLDLT']);
        // On the program's NBR field, which isn't written twice.
        assert.deepStrictEqual(lines.filter(line => line.includes('NBR ')), ['     A            NBR            4S 0H'.padEnd(44) + 'SFLRCDNBR(CURSOR)']);

        const own = read({ ...all, 'recordNumber.field': 'RCD', 'recordNumber.options': 'NONE' }).settings!;
        assert.ok(subfileControlLines(own).includes('     A            RCD            4S 0H'.padEnd(44) + 'SFLRCDNBR'));
        assert.deepStrictEqual(Object.keys(read({ 'delete.include': true, 'delete.condition': '' }).errors ?? {}), ['delete.condition']);
        assert.ok(read({ 'initialize.include': true, 'initialize.condition': '' }).settings);
        assert.deepStrictEqual(Object.keys(read({ 'recordNumber.include': true, 'recordNumber.field': 'WSFLRRN' }).errors ?? {}), ['recordNumber.field']);
    });

    test('proposed SFLSIZ and SFLPAG', () => {
        const { settings } = read({ size: '0011', page: ' 10 ' });
        assert.deepStrictEqual([settings?.size, settings?.page], ['11', '10']);
        for (const wrong of ['0', '10000', '-1', '1.5', 'x']) {
            assert.deepStrictEqual(Object.keys(read({ size: wrong }).errors ?? {}), ['size']);
        };
        assert.ok(read({ size: '10', page: '10' }).settings);
        assert.deepStrictEqual(Object.keys(read({ size: '10', page: '10', 'drop.include': true }).errors ?? {}), ['page']);
        assert.ok(read({ page: '10', 'drop.include': true }).settings);
    });

    test('an unchecked keyword is not checked: a wrong value goes back to its default', () => {
        const { settings } = read({ 'clear.include': false, 'clear.condition': '', 'cursorRecordNumber.include': false, programFields: 'WSFLRRN' });
        assert.deepStrictEqual(settings?.clear, { include: false, condition: '80' });
        assert.deepStrictEqual(subfileControlFieldNames(settings!), ['WSFLRRN', 'WSRECNAM', 'WSFLDNAM']);
    });
});
