import * as assert from 'assert';
import { placementRefusal, PlacementLimits } from '../dspf-edit.webview/dspf-edit.preview-placement';

// CTL01 of samples/ds4test.dspf: a window at line 4 (canvas rows = window line + 4), 15 lines,
// its subfile on window lines 4-13
const windowed: PlacementLimits = { lastElementRow: 4 + 14, subfileRows: { first: 4 + 4, last: 4 + 13 }, rowOffset: 4 };
const header = [4 + 1, 4 + 3];

suite('Preview: where a record\'s elements can go', () => {
    test('not on the window\'s message line; with *NOMSGLIN, yes', () => {
        assert.match(placementRefusal({ ...windowed, subfileRows: null }, [4 + 15], []) ?? '', /Line 15 is the window's message line/);
        assert.strictEqual(placementRefusal({ ...windowed, subfileRows: null }, [4 + 14], []), undefined);
        assert.strictEqual(placementRefusal({ ...windowed, lastElementRow: null, subfileRows: null }, [4 + 15], []), undefined);
    });

    test('a control record: not on its subfile\'s lines', () => {
        assert.match(placementRefusal(windowed, [4 + 6], header) ?? '', /The subfile takes lines 4-13/);
    });

    test('a control record: on the same side of the subfile as the rest', () => {
        assert.match(placementRefusal(windowed, [4 + 14], header) ?? '', /already has fields or constants above the subfile/);
        assert.strictEqual(placementRefusal(windowed, [4 + 2], header), undefined);
        // Nothing else yet: either side, but not both at once
        assert.strictEqual(placementRefusal(windowed, [4 + 14], []), undefined);
        assert.match(placementRefusal(windowed, [4 + 1, 4 + 14], []) ?? '', /must all be above its subfile or all below it/);
    });

    test('already on both sides: moving them to one side is allowed', () => {
        assert.strictEqual(placementRefusal(windowed, [4 + 2], [4 + 1, 4 + 14]), undefined);
    });
});
