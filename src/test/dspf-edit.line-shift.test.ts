import * as assert from 'assert';
import { changesLines, shiftLine } from '../dspf-edit.utils/dspf-edit.line-shift';

const change = (startLine: number, startChar: number, endLine: number, endChar: number, text: string) =>
    ({ range: { start: { line: startLine, character: startChar }, end: { line: endLine, character: endChar } }, text });

suite('Preview: selection after the source lines move', () => {
    test('a change within a line moves nothing', () => {
        const edit = [change(5, 38, 5, 44, ' 10 20')];
        assert.strictEqual(changesLines(edit), false);
        assert.deepStrictEqual([4, 5, 6].map(l => shiftLine(l, edit)), [4, 5, 6]);
    });

    test('lines inserted at the beginning of a line push it down', () => {
        const edit = [change(5, 0, 5, 0, 'one\ntwo\n')];
        assert.strictEqual(changesLines(edit), true);
        assert.deepStrictEqual([4, 5, 6].map(l => shiftLine(l, edit)), [4, 7, 8]);
    });

    test('a line inserted at the end of a line leaves it in place', () => {
        const edit = [change(5, 80, 5, 80, '\none')];
        assert.deepStrictEqual([5, 6].map(l => shiftLine(l, edit)), [5, 7]);
    });

    test('a removed line is gone, whichever way it is removed', () => {
        assert.deepStrictEqual([4, 5, 6].map(l => shiftLine(l, [change(5, 0, 6, 0, '')])), [4, undefined, 5]);
        assert.deepStrictEqual([4, 5, 6].map(l => shiftLine(l, [change(4, 80, 5, 80, '')])), [4, undefined, 5]);
    });

    test('a line joined to the one above is gone', () => {
        assert.deepStrictEqual([4, 5, 6].map(l => shiftLine(l, [change(4, 80, 5, 0, '')])), [4, undefined, 5]);
    });

    test('a single line rewritten as several stays at the first', () => {
        assert.deepStrictEqual([5, 6].map(l => shiftLine(l, [change(5, 0, 5, 80, 'one\ntwo')])), [5, 7]);
    });

    test('several lines rewritten together are gone', () => {
        assert.deepStrictEqual([4, 5, 6, 7].map(l => shiftLine(l, [change(5, 0, 6, 80, 'one\ntwo')])), [4, undefined, undefined, 7]);
    });

    test('several changes of one edit, in any order', () => {
        const changes = [change(2, 0, 2, 0, 'new\n'), change(5, 0, 6, 0, '')];
        for (const edit of [changes, [...changes].reverse()]) {
            assert.deepStrictEqual([1, 2, 5, 6].map(l => shiftLine(l, edit)), [1, 3, undefined, 6]);
        };
    });
});
