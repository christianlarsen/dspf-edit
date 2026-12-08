import * as assert from 'assert';
import {
    DDS_COL, KEYWORD_LINE_PREFIX, POSITION_LINE_PREFIX, KEYWORD_AREA_WIDTH,
    getNameArea, getRowArea, getColArea, getKeywordArea, getSpecArea,
    replaceAt, padToKeywordArea, formatRowField, formatPositionNumber, setPosition, positionLine
} from '../dspf-edit.utils/dspf-edit.dds-line';

// Each expected value below is written with the literal columns, as the code had them before the
// helpers existed, so a helper that drifts from them shows up here.

const FIELD = '     A  30        CUSNAM        30A  B  5 12DSPATR(HI)';
const CONSTANT = "     A                                 10  2'Customer:'";
const ZERO_ROW = "     A                                021  2'Selection'";

suite('DDS line layout', () => {
    test('column offsets match the DDS reference positions', () => {
        assert.strictEqual(DDS_COL.FORM_TYPE, 6 - 1);
        assert.strictEqual(DDS_COL.NAME_START, 19 - 1);
        assert.strictEqual(DDS_COL.NAME_END, 28);
        assert.strictEqual(DDS_COL.ROW_START, 39 - 1);
        assert.strictEqual(DDS_COL.COL_START, 42 - 1);
        assert.strictEqual(DDS_COL.KEYWORD_START, 45 - 1);
        assert.strictEqual(DDS_COL.KEYWORD_END, 80);
        assert.strictEqual(KEYWORD_AREA_WIDTH, 36);
    });

    test('line prefixes', () => {
        assert.strictEqual(KEYWORD_LINE_PREFIX, '     A'.padEnd(44, ' '));
        assert.strictEqual(KEYWORD_LINE_PREFIX, '     A' + ' '.repeat(38));
        assert.strictEqual(POSITION_LINE_PREFIX, '     A' + ' '.repeat(32));
    });

    test('reading the areas of a line', () => {
        assert.strictEqual(getNameArea(FIELD), FIELD.substring(18, 28).trim());
        assert.strictEqual(getNameArea(FIELD), 'CUSNAM');
        assert.strictEqual(getRowArea(FIELD), FIELD.substring(38, 41));
        assert.strictEqual(getColArea(FIELD), FIELD.substring(41, 44));
        assert.strictEqual(getRowArea(FIELD).trim() + '/' + getColArea(FIELD).trim(), '5/12');
        assert.strictEqual(getKeywordArea(FIELD), 'DSPATR(HI)');
        assert.strictEqual(getSpecArea(FIELD), FIELD.substring(0, 44));
        assert.strictEqual(getNameArea(CONSTANT), '');
    });

    test('the keyword area stops at column 80', () => {
        const long = KEYWORD_LINE_PREFIX + 'X'.repeat(36) + '00010';
        assert.strictEqual(getKeywordArea(long), 'X'.repeat(36));
        assert.strictEqual(getKeywordArea(long), long.substring(44, 80));
    });

    test('replaceAt keeps the rest of the line', () => {
        const line = ' '.repeat(80);
        const old = (str: string, index: number, replacement: string) =>
            str.substring(0, index) + replacement + str.substring(index + replacement.length);
        assert.strictEqual(replaceAt(line, 18, 'CUSNAM    '), old(line, 18, 'CUSNAM    '));
        assert.strictEqual(replaceAt(line, 18, 'CUSNAM    ').length, 80);
    });

    test('replaceAt pads a short line so the text lands in its column', () => {
        assert.strictEqual(replaceAt('     A', 18, 'NAME'), '     A' + ' '.repeat(12) + 'NAME');
    });

    test('padToKeywordArea', () => {
        assert.strictEqual(padToKeywordArea('     A'), KEYWORD_LINE_PREFIX);
        assert.strictEqual(padToKeywordArea(FIELD), FIELD);
    });

    test('row and column numbers', () => {
        assert.strictEqual(formatPositionNumber(5), '  5');
        assert.strictEqual(formatPositionNumber(132), '132');
        assert.strictEqual(formatRowField(7, '  5'), '  7');
        assert.strictEqual(formatRowField(7, '021'), '007');
    });

    test('setPosition matches the old prefix + row + col + suffix rewrite', () => {
        const old = (line: string, row: number, col: number) =>
            line.substring(0, 38) + formatRowField(row, line.substring(38, 41)) + String(col).padStart(3, ' ') + line.substring(44);
        for (const line of [FIELD, CONSTANT, ZERO_ROW]) {
            assert.strictEqual(setPosition(line, 20, 3), old(line, 20, 3));
            assert.strictEqual(setPosition(line, 1, 70), old(line, 1, 70));
        };
        assert.strictEqual(setPosition(ZERO_ROW, 20, 3), "     A                                020  3'Selection'");
    });

    test('positionLine matches the old constant line start', () => {
        const old = (row: number, col: number) =>
            `     A` + ' '.repeat(32) + String(row).padStart(3, ' ') + String(col).padStart(3, ' ');
        assert.strictEqual(positionLine(10, 2), old(10, 2));
        assert.strictEqual(positionLine(24, 132), old(24, 132));
        assert.strictEqual(positionLine(10, 2) + "'Customer:'", CONSTANT);
    });
});
