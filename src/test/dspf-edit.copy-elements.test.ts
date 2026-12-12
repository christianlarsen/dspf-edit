import * as assert from 'assert';
import { CopiedElement, placeElements, spansOverlap, pastedFieldName, pastedLines } from '../dspf-edit.commands/dspf-edit.copy-elements';

const field = (name: string, row: number, col: number, width: number, lines: string[], elementLine = 0): CopiedElement =>
    ({ kind: 'field', name, lines, elementLine, row, col, spans: [{ row, col, width }] });

suite('Copy/Paste elements: placing the group', () => {
    test('the group keeps its layout, its top-left corner where the click was', () => {
        const a = field('A', 5, 20, 10, []);
        const b = field('B', 7, 10, 5, []);
        const placed = placeElements([a, b], 10, 2);
        // Top-left corner of the group: row 5, column 10
        assert.deepStrictEqual(placed.map(p => [p.row, p.col]), [[10, 12], [12, 2]]);
        assert.deepStrictEqual(placed[0].spans, [{ row: 10, col: 12, width: 10 }]);
    });

    test('a field drawn on several lines moves all of them', () => {
        const wrapped: CopiedElement = { ...field('W', 3, 40, 41, []), spans: [{ row: 3, col: 40, width: 41 }, { row: 4, col: 1, width: 20 }] };
        const placed = placeElements([wrapped], 6, 1);
        assert.deepStrictEqual(placed[0].spans, [{ row: 6, col: 40, width: 41 }, { row: 7, col: 1, width: 20 }]);
        assert.deepStrictEqual([placed[0].row, placed[0].col], [6, 40]);
    });

    test('spans overlap only when they share a cell on the same row', () => {
        assert.strictEqual(spansOverlap({ row: 1, col: 1, width: 5 }, { row: 1, col: 5, width: 2 }), true);
        assert.strictEqual(spansOverlap({ row: 1, col: 1, width: 5 }, { row: 1, col: 6, width: 2 }), false);
        assert.strictEqual(spansOverlap({ row: 1, col: 1, width: 5 }, { row: 2, col: 1, width: 5 }), false);
    });
});

suite('Copy/Paste elements: field names', () => {
    test('keeps its name when the record does not have it', () => {
        assert.strictEqual(pastedFieldName('CUSNAM', () => false), 'CUSNAM');
    });

    test('FIELD, FIELD2, FIELD3... when it has', () => {
        const taken = new Set(['CUSNAM']);
        assert.strictEqual(pastedFieldName('CUSNAM', n => taken.has(n)), 'FIELD');
        taken.add('FIELD');
        taken.add('FIELD2');
        assert.strictEqual(pastedFieldName('CUSNAM', n => taken.has(n)), 'FIELD3');
    });
});

suite('Copy/Paste elements: source lines', () => {
    const KW = '     A'.padEnd(44, ' ');
    /** A field line: conditions, name, 30A output, row and column (blank row and "+n" for relative). */
    const fieldLine = (conditions: string, name: string, row: string, col: string) =>
        ('     A' + conditions).padEnd(18, ' ') + name.padEnd(10, ' ') + ' ' + '   30A  O' + row.padStart(3, ' ') + col.padStart(3, ' ');
    const constantLine = (row: string, col: string, text: string) =>
        '     A'.padEnd(38, ' ') + row.padStart(3, ' ') + col.padStart(3, ' ') + text;

    test('a field gets its new name and position; its keywords and indicators stay', () => {
        const element = field('CUSNAM', 5, 10, 30, [
            '     A  30',
            fieldLine(' 31 32', 'CUSNAM', '5', '10'),
            KW + 'COLOR(RED)'
        ], 1);
        assert.deepStrictEqual(pastedLines(element, 12, 3, 'FIELD'), [
            '     A  30',
            fieldLine(' 31 32', 'FIELD', '12', '3'),
            KW + 'COLOR(RED)'
        ]);
    });

    test('a constant keeps its text, also when continued on more lines; a relative position becomes fixed', () => {
        const element: CopiedElement = {
            kind: 'constant', name: "'Long text'", elementLine: 0, row: 2, col: 5, spans: [{ row: 2, col: 5, width: 9 }],
            lines: [
                constantLine('', '+2', "'Long -"),
                KW + "text'",
                KW + 'DSPATR(HI)'
            ]
        };
        assert.deepStrictEqual(pastedLines(element, 20, 70), [
            constantLine('20', '70', "'Long -"),
            KW + "text'",
            KW + 'DSPATR(HI)'
        ]);
    });
});
