import * as assert from 'assert';
import { planDisplaySizeChange } from '../dspf-edit.utils/dspf-edit.display-size-change';

const KW = '     A' + ' '.repeat(38);
const DS3 = '     A  *DS3' + ' '.repeat(32);
const DS4 = '     A  *DS4' + ' '.repeat(32);
const BOTH = ['*DS3', '*DS4'];

const dspsiz = (text: string) => KW + `DSPSIZ(${text})`;

// samples/ds4test.dspf as the extension leaves it: DS3 primary, the windows moved for *DS4
const extensionStyle = [
    dspsiz('24 80 *DS3 27 132 *DS4'),
    '     A          R SFL01                     SFL',
    '     A            OPC            1A  B  4  2',
    '     A          R CTL01                     SFLCTL(SFL01)',
    KW + 'SFLSIZ(0011) SFLPAG(0010)',
    DS4 + 'SFLPAG(0013)',
    KW + 'WINDOW(4 10 15 40)',
    DS4 + 'WINDOW(10 87 15 40)',
    KW + "WDWTITLE((*TEXT 'Clientes'))",
    '     A                                  1  2\'5=Ver\'',
    '     A          R WIN01                     WINDOW(8 20 6 36)',
    DS4 + 'WINDOW(19 92 6 36)',
    '     A                                  2  2\'Borrar el cliente?\''
];

suite('Display sizes: changing them in the source', () => {
    test('a new primary: each size keeps its own line, conditioned as STRSDA writes it', () => {
        const plan = planDisplaySizeChange(extensionStyle, BOTH, ['*DS4', '*DS3']);
        assert.strictEqual(plan.refusal, undefined);
        assert.deepStrictEqual(plan.lines, [
            dspsiz('27 132 *DS4 24 80 *DS3'),
            '     A          R SFL01                     SFL',
            '     A            OPC            1A  B  4  2',
            '     A          R CTL01                     SFLCTL(SFL01)',
            KW + 'SFLSIZ(0011)',
            DS3 + 'SFLPAG(0010)',
            DS4 + 'SFLPAG(0013)',
            DS3 + 'WINDOW(4 10 15 40)',
            DS4 + 'WINDOW(10 87 15 40)',
            KW + "WDWTITLE((*TEXT 'Clientes'))",
            '     A                                  1  2\'5=Ver\'',
            '     A          R WIN01',
            DS3 + 'WINDOW(8 20 6 36)',
            DS4 + 'WINDOW(19 92 6 36)',
            '     A                                  2  2\'Borrar el cliente?\''
        ]);
        assert.deepStrictEqual(plan.removed, []);
    });

    test('removing the primary: the other size\'s lines take the place of the unconditioned ones', () => {
        const plan = planDisplaySizeChange(extensionStyle, BOTH, ['*DS4']);
        assert.strictEqual(plan.refusal, undefined);
        assert.deepStrictEqual(plan.lines, [
            dspsiz('27 132 *DS4'),
            '     A          R SFL01                     SFL',
            '     A            OPC            1A  B  4  2',
            '     A          R CTL01                     SFLCTL(SFL01)',
            KW + 'SFLSIZ(0011)',
            KW + 'SFLPAG(0013)',
            KW + 'WINDOW(10 87 15 40)',
            KW + "WDWTITLE((*TEXT 'Clientes'))",
            '     A                                  1  2\'5=Ver\'',
            '     A          R WIN01',
            KW + 'WINDOW(19 92 6 36)',
            '     A                                  2  2\'Borrar el cliente?\''
        ]);
        assert.deepStrictEqual(plan.removed, ['CTL01: SFLPAG(0010)', 'CTL01: WINDOW(4 10 15 40)', 'WIN01: WINDOW(8 20 6 36)']);
    });

    test('removing the secondary: its lines go, the rest stays', () => {
        const plan = planDisplaySizeChange(extensionStyle, BOTH, ['*DS3']);
        assert.deepStrictEqual(plan.lines, [
            dspsiz('24 80 *DS3'),
            ...extensionStyle.slice(1).filter(line => !line.startsWith(DS4))
        ]);
        assert.deepStrictEqual(plan.removed, ['CTL01: *DS4 SFLPAG(0013)', 'CTL01: *DS4 WINDOW(10 87 15 40)', 'WIN01: *DS4 WINDOW(19 92 6 36)']);
    });

    test('a file written by STRSDA, with a line for each size: removing one unconditions the other', () => {
        const sda = [
            dspsiz('27 132 *DS4 24 80 *DS3'),
            '     A          R WIN01',
            DS4 + 'WINDOW(19 92 6 36)',
            DS3 + 'WINDOW(8 20 6 36)',
            KW + "WDWTITLE((*TEXT 'Confirmar'))"
        ];
        assert.deepStrictEqual(planDisplaySizeChange(sda, ['*DS4', '*DS3'], ['*DS4']).lines, [
            dspsiz('27 132 *DS4'),
            '     A          R WIN01',
            KW + 'WINDOW(19 92 6 36)',
            KW + "WDWTITLE((*TEXT 'Confirmar'))"
        ]);
        // Changing the order changes only DSPSIZ: each line already names its size
        assert.deepStrictEqual(planDisplaySizeChange(sda, ['*DS4', '*DS3'], BOTH).lines, [dspsiz('24 80 *DS3 27 132 *DS4'), ...sda.slice(1)]);
    });

    test('adding a size, as primary or not, changes only DSPSIZ', () => {
        const single = [dspsiz('24 80 *DS3'), '     A          R WIN01                     WINDOW(8 20 6 36)'];
        assert.deepStrictEqual(planDisplaySizeChange(single, ['*DS3'], ['*DS4', '*DS3']).lines, [dspsiz('27 132 *DS4 24 80 *DS3'), single[1]]);
        assert.deepStrictEqual(planDisplaySizeChange(single, ['*DS3'], BOTH).lines, [dspsiz('24 80 *DS3 27 132 *DS4'), single[1]]);
        // No DSPSIZ yet (24x80 by default): it goes before the first record
        assert.deepStrictEqual(planDisplaySizeChange(single.slice(1), ['*DS3'], BOTH).lines, [dspsiz('24 80 *DS3 27 132 *DS4'), single[1]]);
    });

    test('a constant shown only on the size removed goes with its keywords; N*DS4 means only on *DS3', () => {
        const source = [
            dspsiz('24 80 *DS3 27 132 *DS4'),
            '     A          R REC1',
            '     A  *DS4                            1100\'Solo en ancho\'',
            KW + 'COLOR(BLU)',
            '     A N*DS4                            1 70\'Solo en estrecho\'',
            '     A            FLD           10A  B  5  2'
        ];
        const plan = planDisplaySizeChange(source, BOTH, ['*DS3']);
        assert.deepStrictEqual(plan.lines, [
            dspsiz('24 80 *DS3'),
            '     A          R REC1',
            '     A                                  1 70\'Solo en estrecho\'',
            '     A            FLD           10A  B  5  2'
        ]);
        assert.deepStrictEqual(plan.removed, ["REC1: *DS4 1100'Solo en ancho'"]);
    });

    test('refused: a field with its own position for the other size, or a size the file doesn\'t declare', () => {
        const location = [dspsiz('24 80 *DS3 27 132 *DS4'), '     A          R REC1', '     A            FLD           10A  B  5  2', '     A  *DS4' + ' '.repeat(26) + ' 26  2'];
        assert.match(planDisplaySizeChange(location, BOTH, ['*DS3']).refusal ?? '', /own position/);
        assert.match(planDisplaySizeChange(location, BOTH, ['*DS4', '*DS3']).refusal ?? '', /own position/);

        const unknown = [dspsiz('24 80 *DS3 27 132 *DS4'), '     A          R REC1', '     A  *BIG                                WINDOW(1 1 5 5)'];
        assert.match(planDisplaySizeChange(unknown, BOTH, ['*DS3']).refusal ?? '', /Line 3: \*BIG/);
    });
});
