import * as assert from 'assert';
import { PositionedElement, planMoves } from '../dspf-edit.utils/dspf-edit.relative-move';

// Issue #121: 'S' at 6,2, then three 2-wide fields at +1, +3, +3 (columns 4, 9, 14)
const header: PositionedElement[] = [
    { lineIndex: 1, name: 'S', row: 6, col: 2 },
    { lineIndex: 2, name: 'F1', row: 6, col: 4, relative: { colRelative: true, rowFromPrevious: true, base: 3, previousLine: 1 } },
    { lineIndex: 3, name: 'F2', row: 6, col: 9, relative: { colRelative: true, rowFromPrevious: true, base: 6, previousLine: 2 } },
    { lineIndex: 4, name: 'F3', row: 6, col: 14, relative: { colRelative: true, rowFromPrevious: true, base: 11, previousLine: 3 } },
    { lineIndex: 5, name: 'FIXED', row: 6, col: 40 }
];

suite('Preview: moving relative (+n) positions', () => {
    test('with the setting on (default), a moved element gets a fixed position', () => {
        const plan = planMoves(header, [{ lineIndex: 3, row: 6, col: 12 }], false);
        assert.deepStrictEqual(plan, { edits: [{ lineIndex: 3, row: 6, col: 12 }], followers: ['F3'] });
    });

    test('along its row, it gets a new +n, and the ones after it move along', () => {
        const plan = planMoves(header, [{ lineIndex: 3, row: 6, col: 12 }], true);
        assert.deepStrictEqual(plan, { edits: [{ lineIndex: 3, col: { plus: 6 } }], followers: ['F3'] });
    });

    test('the last one of the chain moves alone', () => {
        const plan = planMoves(header, [{ lineIndex: 4, row: 6, col: 20 }], true);
        assert.deepStrictEqual(plan, { edits: [{ lineIndex: 4, col: { plus: 9 } }], followers: [] });
    });

    test('to another row, nothing is moved', () => {
        assert.deepStrictEqual(planMoves(header, [{ lineIndex: 3, row: 7, col: 9 }], true), { refused: ['F2'], reason: 'row' });
    });

    test('onto the element before it, or more than 99 after it, nothing is moved', () => {
        // F1 ends at 6: +0 at column 6
        assert.deepStrictEqual(planMoves(header, [{ lineIndex: 3, row: 6, col: 6 }], true), { refused: ['F2'], reason: 'col' });
        assert.deepStrictEqual(planMoves(header, [{ lineIndex: 3, row: 6, col: 106 }], true), { refused: ['F2'], reason: 'col' });
    });

    test('several at once: counted from where the element before ends up', () => {
        // F1 and F2 moved 2 to the right together: F2 keeps its +3, F3 follows
        const plan = planMoves(header, [{ lineIndex: 2, row: 6, col: 6 }, { lineIndex: 3, row: 6, col: 11 }], true);
        assert.deepStrictEqual(plan, { edits: [{ lineIndex: 2, col: { plus: 3 } }, { lineIndex: 3, col: { plus: 3 } }], followers: ['F3'] });
    });

    test('several at once: one that can\'t stay relative stops them all', () => {
        const plan = planMoves(header, [{ lineIndex: 2, row: 7, col: 4 }, { lineIndex: 3, row: 7, col: 9 }, { lineIndex: 5, row: 7, col: 40 }], true);
        // F2 would follow F1 to row 7, but F1's row comes from 'S', which stays on row 6
        assert.deepStrictEqual(plan, { refused: ['F1'], reason: 'row' });
    });

    test('a fixed element moved to another row takes the blank-row ones after it', () => {
        const plan = planMoves(header, [{ lineIndex: 1, row: 8, col: 2 }], true);
        assert.deepStrictEqual(plan, { edits: [{ lineIndex: 1, row: 8, col: 2 }], followers: ['F1', 'F2', 'F3'] });
    });

    test('a fixed column with a blank row keeps its row blank', () => {
        const elements: PositionedElement[] = [
            { lineIndex: 1, name: 'A', row: 3, col: 2 },
            { lineIndex: 2, name: 'B', row: 3, col: 20, relative: { colRelative: false, rowFromPrevious: true, base: 7, previousLine: 1 } }
        ];
        assert.deepStrictEqual(planMoves(elements, [{ lineIndex: 2, row: 3, col: 25 }], true), { edits: [{ lineIndex: 2, col: 25 }], followers: [] });
        assert.deepStrictEqual(planMoves(elements, [{ lineIndex: 2, row: 4, col: 25 }], true), { refused: ['B'], reason: 'row' });
    });
});
