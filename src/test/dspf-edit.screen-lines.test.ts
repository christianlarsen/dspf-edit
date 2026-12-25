import * as assert from 'assert';
import { findScreenLineProblems, CPD_START_LINE_TOO_LARGE, CPD_CONTROL_OVERLAPS_SUBFILE } from '../dspf-edit.validation/dspf-edit.screen-lines';

const KW = '     A' + ' '.repeat(38);
const DS4 = '     A  *DS4' + ' '.repeat(32);

/** A constant at a line and position. */
const constant = (row: number, col: number, text: string) =>
    '     A' + ' '.repeat(32) + String(row).padStart(3) + String(col).padStart(3) + `'${text}'`;

// samples/ds4test.dspf, as compiled with CRTDSPF (V7R5): a subfile in a window of 15 lines
const subfileInWindow = (windowKeyword: string, keysRow: number | undefined, withHeader = true) => [
    KW + 'DSPSIZ(24 80 *DS3)',
    '     A          R SFL01                     SFL',
    '     A            OPC            1A  B  4  2',
    '     A            NOMBRE        30A  O  4  5',
    '     A          R CTL01                     SFLCTL(SFL01)',
    KW + 'SFLSIZ(0011)',
    KW + 'SFLPAG(0010)',
    KW + windowKeyword,
    '     A  33                                  SFLEND(*MORE)',
    ...(withHeader ? [constant(1, 2, '5=Ver'), constant(3, 2, 'Op')] : []),
    ...(keysRow ? [constant(keysRow, 2, 'F3=Salir  F12=Cancelar')] : [])
];

const codes = (lines: string[]) => findScreenLineProblems(lines).map(p => `${p.code} line ${p.lineIndex + 1}`);

suite('Source checks: lines of a window and of a subfile', () => {
    test('CPD7830: on the window\'s message line, or below the window', () => {
        const onMessageLine = subfileInWindow('WINDOW(4 10 15 40)', 15, false);
        assert.deepStrictEqual(codes(onMessageLine), [`${CPD_START_LINE_TOO_LARGE} line 10`]);
        assert.match(findScreenLineProblems(onMessageLine)[0].message, /message line/);

        const below = subfileInWindow('WINDOW(4 10 15 40 *NOMSGLIN)', 16, false);
        assert.deepStrictEqual(codes(below), [`${CPD_START_LINE_TOO_LARGE} line 10`]);
        assert.match(findScreenLineProblems(below)[0].message, /below the window/);
    });

    test('*NOMSGLIN frees the last line; the line above it is always free', () => {
        assert.deepStrictEqual(codes(subfileInWindow('WINDOW(4 10 15 40 *NOMSGLIN)', 15, false)), []);
        assert.deepStrictEqual(codes(subfileInWindow('WINDOW(4 10 15 40)', 14, false)), []);
    });

    test('CPD7812: control record fields above and below the subfile, also with free lines between', () => {
        assert.deepStrictEqual(codes(subfileInWindow('WINDOW(4 10 15 40 *NOMSGLIN)', 15)), [`${CPD_CONTROL_OVERLAPS_SUBFILE} line 5`]);
        // On a full display too
        assert.deepStrictEqual(codes(subfileInWindow('OVERLAY', 23)), [`${CPD_CONTROL_OVERLAPS_SUBFILE} line 5`]);
        // All above, or all below, compiles
        assert.deepStrictEqual(codes(subfileInWindow('OVERLAY', undefined)), []);
        assert.deepStrictEqual(codes(subfileInWindow('OVERLAY', 23, false)), []);
    });

    test('each display size with its own window and positions', () => {
        const source = [
            KW + 'DSPSIZ(24 80 *DS3 27 132 *DS4)',
            '     A          R WIN01                     WINDOW(8 20 6 36)',
            DS4 + 'WINDOW(19 92 8 36)',
            constant(6, 2, 'Solo cabe en DS4'),
            constant(4, 2, 'S/N')
        ];
        // Line 6 is the message line of the 6-line *DS3 window; on *DS4 the window has 8 lines
        const problems = findScreenLineProblems(source);
        assert.deepStrictEqual(problems.map(p => `${p.code} line ${p.lineIndex + 1}`), [`${CPD_START_LINE_TOO_LARGE} line 4`]);
        assert.match(problems[0].message, /on \*DS3/);
    });

    test('a position for the other size, on its own line below the constant', () => {
        const source = [
            KW + 'DSPSIZ(24 80 *DS3 27 132 *DS4)',
            '     A          R WIN01                     WINDOW(8 20 6 36)',
            DS4 + 'WINDOW(19 92 6 36)',
            constant(4, 2, 'S/N'),
            '     A  *DS4' + ' '.repeat(26) + '  6  2'
        ];
        const problems = findScreenLineProblems(source);
        assert.deepStrictEqual(problems.map(p => `${p.code} line ${p.lineIndex + 1}`), [`${CPD_START_LINE_TOO_LARGE} line 5`]);
        assert.match(problems[0].message, /on \*DS4/);
    });

    test('a window named from another record is checked with that record\'s size', () => {
        const source = [
            KW + 'DSPSIZ(24 80 *DS3)',
            '     A          R WIN01                     WINDOW(8 20 6 36)',
            constant(2, 2, 'Uno'),
            '     A          R WIN02                     WINDOW(WIN01)',
            KW + 'OVERLAY',
            constant(6, 2, 'Dos')
        ];
        assert.deepStrictEqual(codes(source), [`${CPD_START_LINE_TOO_LARGE} line 6`]);
    });
});
