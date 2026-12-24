import * as assert from 'assert';
import { parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { DdsElement, DdsField, fieldsPerRecords } from '../dspf-edit.model/dspf-edit.model';
import { escapeDdsQuotes, unescapeDdsQuotes } from '../dspf-edit.utils/dspf-edit.dds-line';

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

function findField(elements: DdsElement[], name: string): DdsField | undefined {
    for (const element of elements) {
        if (element.kind === 'field' && element.name === name) {
            return element;
        };
        const inChildren = element.children ? findField(element.children, name) : undefined;
        if (inChildren) {
            return inChildren;
        };
    };
    return undefined;
}

// Issue #150: French text such as "Avenant d'annulation" is coded 'Avenant d''annulation'
suite('Parser: a quote inside a constant', () => {
    test('a quote coded twice is one quote on screen, and back', () => {
        assert.strictEqual(unescapeDdsQuotes("Avenant d''annulation"), "Avenant d'annulation");
        assert.strictEqual(escapeDdsQuotes("Avenant d'annulation"), "Avenant d''annulation");
        assert.strictEqual(unescapeDdsQuotes(escapeDdsQuotes("l'été, c'est ''")), "l'été, c'est ''");
    });

    const src = [
        srcLine({ 17: 'R', 19: 'FMT01' }),
        srcLine({ 39: '  5', 42: '  2', 45: "'Avenant d''annulation'" }),
        srcLine({ 19: 'AFTER', 33: '10A  O', 42: ' +1' })
    ].join('\n');

    test('keeps the coded text, and counts the width as shown', () => {
        parseDocument(src);
        const constant = fieldsPerRecords.find(record => record.record === 'FMT01')?.constants[0];
        assert.strictEqual(constant?.name, "Avenant d''annulation");
        assert.strictEqual(constant?.length, "Avenant d'annulation".length);
    });

    test('"+n" after it counts the quote once', () => {
        // 'Avenant d'annulation' takes columns 2-21; +1 leaves column 22 blank
        assert.strictEqual(findField(parseDocument(src), 'AFTER')?.column, 23);
    });
});
