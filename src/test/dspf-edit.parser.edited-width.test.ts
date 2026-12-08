import * as assert from 'assert';
import { parseDocument, setFieldWidthResolver } from '../dspf-edit.parser/dspf-edit.parser';
import { DdsElement, DdsField } from '../dspf-edit.model/dspf-edit.model';
import { displayedFieldWidth } from '../dspf-edit.webview/dspf-edit.preview-field-display';
import { ExtensionState } from '../dspf-edit.states/state';
import { isDefinedInSource } from '../dspf-edit.utils/dspf-edit.referenced-definition';

/** An 80-column DDS source line from 1-based source positions, as the DDS reference numbers them. */
function srcLine(parts: Record<number, string>): string {
    const chars = new Array(80).fill(' ');
    chars[5] = 'A';
    for (const [position, text] of Object.entries(parts)) {
        for (let i = 0; i < text.length; i++) {
            chars[Number(position) - 1 + i] = text[i];
        };
    };
    return chars.join('').trimEnd();
}

function columns(elements: DdsElement[], names: string[]): (number | undefined)[] {
    const fields: DdsField[] = [];
    const collect = (list: DdsElement[]) => list.forEach(element => {
        if (element.kind === 'field') {
            fields.push(element);
        };
        if (element.children) {
            collect(element.children);
        };
    });
    collect(elements);
    return names.map(name => fields.find(field => field.name === name)?.column);
}

/** A 1Y 0B field with EDTCDE(M) on the line below, "+n" after the one before (issue #120). */
const editedField = (name: string, plus: number) => [
    srcLine({ 19: name, 34: '1Y 0B', 42: `+${plus}`, 45: 'CHANGE(70)' }),
    srcLine({ 45: 'EDTCDE(M)' })
];

suite('Parser: "+n" after an edited field', () => {
    let savedContext: typeof ExtensionState.context;
    suiteSetup(() => {
        savedContext = ExtensionState.context;
        // The edit masks read the decimal format setting
        ExtensionState.context ??= { globalState: { get: () => undefined, update: async () => undefined } } as any;
    });
    suiteTeardown(() => {
        ExtensionState.context = savedContext;
        setFieldWidthResolver(undefined);
    });

    // Issue #120's subfile control header: each "9-" takes 2 positions, its length is 1
    const src = [
        srcLine({ 17: 'R', 19: 'S01CTL' }),
        srcLine({ 39: '  6', 42: '  2', 45: "'S'" }),
        ...editedField('FIRMAHS', 1),
        ...editedField('NDLHS', 3),
        ...editedField('INVNRHS', 3),
        ...editedField('INVDTHS', 9),
        ...editedField('STATUSHS', 6),
        ...editedField('KDNRHS', 5),
        ...editedField('NAMEHS', 5),
        ...editedField('NETTOHS', 5),
        srcLine({ 19: 'AFTER', 34: '5S 2O', 42: '+1' })
    ].join('\n');
    const names = ['FIRMAHS', 'NDLHS', 'INVNRHS', 'INVDTHS', 'STATUSHS', 'KDNRHS', 'NAMEHS', 'NETTOHS'];

    test('counts the edited width, with EDTCDE on the line below', () => {
        setFieldWidthResolver(displayedFieldWidth);
        // As the 5250 screen in the issue shows them
        assert.deepStrictEqual(columns(parseDocument(src), names), [4, 9, 14, 25, 33, 40, 47, 54]);
    });

    test('an output field without editing counts its length', () => {
        setFieldWidthResolver(displayedFieldWidth);
        const plain = [
            srcLine({ 17: 'R', 19: 'REC' }),
            srcLine({ 19: 'A1', 34: '5S 2O', 39: '  1', 42: '  2' }),
            srcLine({ 19: 'A2', 33: '10A O', 42: ' +1' }),
            srcLine({ 19: 'A3', 33: '10A O', 42: ' +1' })
        ].join('\n');
        assert.deepStrictEqual(columns(parseDocument(plain), ['A1', 'A2', 'A3']), [2, 8, 19]);
    });

    test('other edit codes and EDTWRD', () => {
        setFieldWidthResolver(displayedFieldWidth);
        const edited = [
            srcLine({ 17: 'R', 19: 'REC' }),
            // 7,2 with EDTCDE(J): "99.999,99-" (10)
            srcLine({ 19: 'J1', 34: '7Y 2O', 39: '  1', 42: '  2', 45: 'EDTCDE(J)' }),
            srcLine({ 19: 'A1', 33: ' 1A O', 42: ' +1' }),
            // 6,0 with EDTCDE(Y): "99/99/99" (8)
            srcLine({ 19: 'Y1', 34: '6Y 0O', 42: ' +1', 45: 'EDTCDE(Y)' }),
            srcLine({ 19: 'A2', 33: ' 1A O', 42: ' +1' }),
            // EDTWRD: as wide as its edit word
            srcLine({ 19: 'W1', 34: '5Y 0O', 42: ' +1', 45: "EDTWRD('  ,   ')" }),
            srcLine({ 19: 'A3', 33: ' 1A O', 42: ' +1' }),
            // Z adds nothing
            srcLine({ 19: 'Z1', 34: '5Y 0O', 42: ' +1', 45: 'EDTCDE(Z)' }),
            srcLine({ 19: 'A4', 33: ' 1A O', 42: ' +1' })
        ].join('\n');
        assert.deepStrictEqual(columns(parseDocument(edited), ['A1', 'Y1', 'A2', 'W1', 'A3', 'Z1', 'A4']), [13, 15, 24, 26, 33, 35, 41]);
    });

    test('a keyword line below a hidden field or a constant isn\'t taken for the field before', () => {
        setFieldWidthResolver(displayedFieldWidth);
        const hidden = [
            srcLine({ 17: 'R', 19: 'REC' }),
            srcLine({ 19: 'F1', 34: '1Y 0O', 39: '  1', 42: '  2' }),
            srcLine({ 19: 'H1', 34: '5Y 0H' }),
            srcLine({ 45: 'EDTCDE(J)' }),
            srcLine({ 19: 'F2', 33: ' 1A O', 42: ' +1' })
        ].join('\n');
        assert.deepStrictEqual(columns(parseDocument(hidden), ['F1', 'F2']), [2, 4]);
    });

    test('a referenced field not resolved yet counts the length coded in the source (issue #119)', () => {
        setFieldWidthResolver(displayedFieldWidth);
        const referenced = [
            srcLine({ 45: 'REF(AFFKDA)' }),
            srcLine({ 17: 'R', 19: 'REC' }),
            // A length of its own replaces the referenced one: "9Y 0" with EDTCDE(J) is "9.999.999-" ... (12)
            srcLine({ 19: 'INVNR', 29: 'R', 30: '    9', 35: 'Y', 36: ' 0', 38: 'O', 39: '  1', 42: '  2', 45: 'REFFLD(INVNR)' }),
            srcLine({ 45: 'EDTCDE(J)' }),
            srcLine({ 19: 'NEXT1', 33: ' 1A O', 42: ' +1' }),
            // A change (+2) isn't a length: unknown until resolved, a 1-character marker
            srcLine({ 19: 'FIRMA', 29: 'R', 30: '   +2', 38: 'O', 42: ' +1', 45: 'REFFLD(FIRMA)' }),
            srcLine({ 19: 'NEXT2', 33: ' 1A O', 42: ' +1' })
        ].join('\n');
        assert.deepStrictEqual(columns(parseDocument(referenced), ['NEXT1', 'FIRMA', 'NEXT2']), [15, 17, 19]);
    });

    test('a referenced field with its length, type and decimals in the source is defined there', () => {
        assert.strictEqual(isDefinedInSource({ length: 9, type: 'Y', decimals: 0 }), true);
        assert.strictEqual(isDefinedInSource({ length: 3, type: 'A' }), true);
        // Without decimals a numeric one takes the database field's
        assert.strictEqual(isDefinedInSource({ length: 9, type: 'Y' }), false);
        // Without a type, it isn't known whether it's numeric
        assert.strictEqual(isDefinedInSource({ length: 9, decimals: 0 }), false);
        // A change isn't a length
        assert.strictEqual(isDefinedInSource({ lengthDelta: 2, type: 'A' }), false);
        assert.strictEqual(isDefinedInSource(undefined), false);
    });

    test('without a resolver, the length is counted as before', () => {
        setFieldWidthResolver(undefined);
        assert.deepStrictEqual(columns(parseDocument(src), names).slice(0, 3), [4, 8, 12]);
    });
});
