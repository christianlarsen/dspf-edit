import * as assert from 'assert';
import {
    DEFAULT_NEW_SUBFILE_SETTINGS, NewSubfileSettings, subfileControlFieldNames, subfileControlLines
} from '../dspf-edit.utils/dspf-edit.new-subfile-settings';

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
