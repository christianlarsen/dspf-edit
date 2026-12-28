import * as assert from 'assert';
import { DEFAULT_NEW_SUBFILE_SETTINGS, NewSubfileSettings, subfileControlLines } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';
import { SubfileChanges, applySubfileChanges, fieldsLeftUnused, findSubfileNameProblems, readSubfile } from '../dspf-edit.utils/dspf-edit.subfile-source';

const KW = '     A'.padEnd(44, ' ');
const D = DEFAULT_NEW_SUBFILE_SETTINGS;
const conditioned = (indicator: string, keyword: string) => `     A ${indicator.padStart(3)}`.padEnd(44) + keyword;

const before = ['     A          R SFL                       SFL', '     A            FLD1          10A  O  5  2', '     A          R CTL                       SFLCTL(SFL)'];
const after = ['     A                                  1  2\'Title\'', '     A          R KEYS', '     A                                 23  2\'F3=Exit\''];
/** The source New Record writes. */
const source = [...before, KW + 'SFLSIZ(0011)', KW + 'SFLPAG(0010)', ...subfileControlLines(D), ...after];

/** Applies changes to a source's settings as read from it. */
function apply(lines: string[], change: (settings: NewSubfileSettings) => void, more: Partial<SubfileChanges> = {}): string[] {
    const settings = structuredClone(readSubfile(lines, 'CTL', D)!.settings);
    change(settings);
    return applySubfileChanges(lines, 'CTL', { settings, renamedFields: {}, removedFields: [], ...more }, D);
};

/** The lines of one source that aren't in the other. */
const difference = (from: string[], other: string[]) => from.filter(line => !other.includes(line));

suite('Subfile Settings: reading', () => {
    test('a subfile as New Record writes it', () => {
        const subfile = readSubfile(source, 'CTL', D)!;
        assert.deepStrictEqual(subfile.settings, { ...D, size: '11', page: '10', programFields: [] });
        assert.deepStrictEqual(subfile.locked, {});
        assert.strictEqual(subfile.hasDisplay, true);
        assert.strictEqual(readSubfile(source, 'SFL', D), undefined);
        assert.strictEqual(readSubfile(source, 'NONE', D), undefined);
    });

    test('keywords sharing lines, and SFLEND without parameters', () => {
        const { settings } = readSubfile([...before, KW + 'SFLSIZ(17) SFLPAG(17)', conditioned('01', 'SFLDSP SFLDSPCTL'), conditioned('N01', 'SFLCLR SFLEND')], 'CTL', D)!;
        assert.deepStrictEqual([settings.size, settings.page], ['17', '17']);
        assert.deepStrictEqual([settings.display.condition, settings.displayControl.condition], ['01', '01']);
        assert.deepStrictEqual(settings.end, { include: true, condition: 'N01', type: '*PLUS' });
        assert.strictEqual(settings.overlay.include, false);
    });

    test('what one value and one indicator cannot hold is locked', () => {
        const { locked } = readSubfile([
            ...before,
            KW + 'SFLSIZ(&SIZ)', KW + 'SFLPAG(10)', KW + 'SFLPAG(12)', '     A  *DS4'.padEnd(44) + 'SFLCLR',
            '     A  01N02'.padEnd(44) + 'SFLDSP', conditioned('01', 'SFLEND(*MORE)'), conditioned('02', 'SFLEND(*PLUS)')
        ], 'CTL', D)!;
        assert.deepStrictEqual(Object.keys(locked).sort(), ['clear', 'display', 'end', 'page', 'size']);
    });
});

suite('Subfile Settings: applying', () => {
    test('nothing changed, nothing touched', () => {
        assert.deepStrictEqual(apply(source, () => undefined), source);
    });

    test('values, types and indicators change in place', () => {
        const result = apply(source, s => {
            s.size = '21';
            s.end.condition = '91';
            s.end.type = '*PLUS';
            s.overlay.condition = '50';
            s.clear.condition = 'N90';
        });
        assert.strictEqual(result.length, source.length);
        assert.deepStrictEqual(difference(result, source), [KW + 'SFLSIZ(0021)', conditioned('50', 'OVERLAY'), conditioned('N90', 'SFLCLR'), conditioned('91', 'SFLEND(*PLUS)')]);
        assert.deepStrictEqual(readSubfile(result, 'CTL', D)!.settings.clear, { include: true, condition: 'N90' });
        assert.strictEqual(apply(source, s => { s.display.condition = ''; })[8], KW + 'SFLDSP');
    });

    test('keywords are added after the others, and removed with their line', () => {
        const added = apply(source, s => { s.drop = { include: true, condition: '', key: 'CF04' }; });
        assert.strictEqual(added.indexOf(KW + 'SFLDROP(CF04)'), source.indexOf(conditioned('N80', 'SFLEND(*MORE)')) + 1);
        assert.deepStrictEqual(apply(added, s => { s.drop.include = false; }), source);
    });

    test('a keyword sharing its line leaves it when only its indicator changes', () => {
        const shared = [...before, KW + 'SFLSIZ(17) SFLPAG(17)', conditioned('01', 'SFLDSPCTL SFLDSP'), ...after];
        assert.deepStrictEqual(apply(shared, s => { s.display.condition = '02'; }),
            [...before, KW + 'SFLSIZ(17) SFLPAG(17)', conditioned('01', 'SFLDSPCTL'), conditioned('02', 'SFLDSP'), ...after]);
        assert.strictEqual(apply(shared, s => { s.size = '18'; })[3], KW + 'SFLSIZ(0018) SFLPAG(17)');
        assert.strictEqual(apply(shared, s => { s.displayControl.include = false; })[4], conditioned('01', 'SFLDSP'));
    });

    test('a keyword on the record line, or continued on the next one', () => {
        const onRecord = [...before.slice(0, 2), '     A          R CTL                       SFLCTL(SFL) OVERLAY SFLSIZ(11)', KW + 'SFLPAG(10)', KW + 'SFLDSP', ...after];
        const result = apply(onRecord, s => { s.overlay.condition = '50'; s.size = '12'; });
        assert.deepStrictEqual(result.slice(2, 6), ['     A          R CTL                       SFLCTL(SFL) SFLSIZ(0012)', conditioned('50', 'OVERLAY'), KW + 'SFLPAG(10)', KW + 'SFLDSP']);

        const continued = [...before, KW + 'SFLSIZ(11) SFLPAG(10) SFLDSP SFLDS-', KW + 'PCTL OVERLAY', ...after];
        const { settings } = readSubfile(apply(continued, s => { s.overlay.include = false; s.displayControl.condition = '40'; }), 'CTL', D)!;
        assert.deepStrictEqual([settings.size, settings.page, settings.overlay.include, settings.display.condition, settings.displayControl], ['11', '10', false, '', { include: true, condition: '40' }]);
    });

    test('renaming, adding and removing fields', () => {
        const result = apply(source, s => {
            s.cursorRecordNumber.field = 'RRN';
            s.recordNumber = { include: true, field: 'TOTAL', options: '' };
        }, { removedFields: ['NBR'] });
        assert.deepStrictEqual(difference(result, source), [
            KW + 'SFLCSRRRN(&RRN)',
            '     A            RRN            5S 0H',
            '     A            TOTAL          4S 0H'.padEnd(44) + 'SFLRCDNBR'
        ]);
        assert.deepStrictEqual(difference(source, result).map(line => line.substring(18, 28).trim()).sort(), ['', 'NBR', 'WSFLRRN']);
        assert.deepStrictEqual(result.slice(-3), after);
    });

    test('taking a keyword out, with the fields only it used', () => {
        const settings = structuredClone(readSubfile(source, 'CTL', D)!.settings);
        settings.cursorLocation.include = false;
        assert.deepStrictEqual(fieldsLeftUnused(source, 'CTL', settings), ['WSRECNAM', 'WSFLDNAM']);
        const shared = [...source];
        shared.splice(source.length - 3, 0, KW + 'ERRMSGID(USR0001 MYMSGF &WSRECNAM)');
        assert.deepStrictEqual(fieldsLeftUnused(shared, 'CTL', settings), ['WSFLDNAM']);

        const result = applySubfileChanges(source, 'CTL', { settings, renamedFields: {}, removedFields: ['WSRECNAM', 'WSFLDNAM'] }, D);
        assert.deepStrictEqual(difference(result, source), []);
        assert.strictEqual(result.length, source.length - 3);

        // And back: the keyword and its fields are written again.
        const back = readSubfile(apply(result, s => { s.cursorLocation.include = true; }), 'CTL', D)!;
        assert.strictEqual(back.settings.cursorLocation.include, true);
    });

    test('SFLDSP is only added when asked for', () => {
        const without = [...before, KW + 'SFLSIZ(11)', KW + 'SFLPAG(10)', ...after];
        assert.strictEqual(readSubfile(without, 'CTL', D)!.hasDisplay, false);
        assert.deepStrictEqual(difference(apply(without, s => { s.overlay.include = true; }), without), [KW + 'OVERLAY']);
        assert.deepStrictEqual(difference(apply(without, () => undefined, { addDisplay: true }), without), [conditioned('N80', 'SFLDSP')]);
    });

    test('locked keywords stay as they are, comments before the next record too', () => {
        const lines = [...before, KW + 'SFLSIZ(&SIZ) SFLPAG(10)', '     A  01N02'.padEnd(44) + 'SFLDSP', '     A            NRR            4S 0H', '     A* Function keys', ...after.slice(1)];
        const result = apply(lines, s => { s.page = '9'; }, { removedFields: ['NRR'] });
        assert.deepStrictEqual(result, [...before, KW + 'SFLSIZ(&SIZ) SFLPAG(0009)', lines[4], lines[6], ...after.slice(1)]);
    });
});

suite('Subfile Settings: SFLINZ, SFLDLT and SFLRCDNBR', () => {
    const NBR = '     A            NBR            4S 0H';

    test('SFLINZ with or without SFLRNA, and SFLDLT', () => {
        const both = apply(source, s => {
            s.initialize = { include: true, condition: '81', type: 'SFLINZ SFLRNA' };
            s.delete = { include: true, condition: '82' };
        });
        assert.deepStrictEqual(difference(both, source), [conditioned('81', 'SFLINZ'), conditioned('82', 'SFLDLT'), KW + 'SFLRNA']);
        const { settings } = readSubfile(both, 'CTL', D)!;
        assert.deepStrictEqual([settings.initialize, settings.delete], [{ include: true, condition: '81', type: 'SFLINZ SFLRNA' }, { include: true, condition: '82' }]);
        assert.deepStrictEqual(difference(both, apply(both, s => { s.initialize.type = 'SFLINZ'; })), [KW + 'SFLRNA']);
        assert.deepStrictEqual(difference(both, apply(both, s => { s.initialize.include = false; })), [conditioned('81', 'SFLINZ'), KW + 'SFLRNA']);
        assert.deepStrictEqual(apply(both, () => undefined), both);
    });

    test('SFLRCDNBR goes on a field already there, or on a new one', () => {
        const added = apply(source, s => { s.recordNumber = { include: true, field: 'NBR', options: 'CURSOR' }; });
        assert.deepStrictEqual(added, source.map(line => line === NBR ? NBR.padEnd(44) + 'SFLRCDNBR(CURSOR)' : line));
        const subfile = readSubfile(added, 'CTL', D)!;
        assert.deepStrictEqual(subfile.settings.recordNumber, { include: true, field: 'NBR', options: 'CURSOR' });

        const created = apply(source, s => { s.recordNumber = { include: true, field: 'RCDNBR', options: '' }; });
        assert.deepStrictEqual(difference(created, source), ['     A            RCDNBR         4S 0H'.padEnd(44) + 'SFLRCDNBR']);

        const withKeyword = source.flatMap(line => line === NBR ? [NBR.padEnd(44) + "TEXT('Number')"] : [line]);
        assert.deepStrictEqual(difference(apply(withKeyword, s => { s.recordNumber = { include: true, field: 'NBR', options: '*TOP' }; }), withKeyword), [KW + 'SFLRCDNBR(*TOP)']);
    });

    test('SFLRCDNBR changes its options and field, and is taken out', () => {
        const added = source.map(line => line === NBR ? NBR.padEnd(44) + 'SFLRCDNBR(CURSOR)' : line);
        assert.deepStrictEqual(difference(apply(added, s => { s.recordNumber = { include: true, field: 'RCD', options: 'CURSOR *TOP' }; }), added),
            ['     A            RCD            4S 0H'.padEnd(44) + 'SFLRCDNBR(CURSOR *TOP)']);
        const without = structuredClone(readSubfile(added, 'CTL', D)!.settings);
        without.recordNumber.include = false;
        assert.deepStrictEqual(fieldsLeftUnused(added, 'CTL', without), ['NBR']);
        assert.deepStrictEqual(apply(added, s => { s.recordNumber.include = false; }), source);
    });

    test('a field that does not fit SFLRCDNBR', () => {
        const problems = (field: string) => {
            const settings = structuredClone(readSubfile(source, 'CTL', D)!.settings);
            settings.recordNumber = { include: true, field, options: '' };
            return Object.keys(findSubfileNameProblems(source, 'CTL', settings));
        };
        assert.deepStrictEqual(problems('NBR'), []);
        assert.deepStrictEqual(problems('WSRECNAM'), ['recordNumber.field']);
        assert.deepStrictEqual(problems('NEW'), []);
    });
});

suite('Subfile Settings: two display sizes', () => {
    const DSPSIZ = KW + 'DSPSIZ(24 80 *DS3 27 132 *DS4)';
    const onDS4 = (keyword: string) => '     A  *DS4'.padEnd(44) + keyword;
    const change = (lines: string[], format: string, size: string, page: string) => {
        const settings = structuredClone(readSubfile(lines, 'CTL', D, format)!.settings);
        Object.assign(settings, { size, page });
        return applySubfileChanges(lines, 'CTL', { settings, renamedFields: {}, removedFields: [] }, D, format);
    };
    const sizes = (lines: string[], format?: string) => {
        const { settings, locked } = readSubfile(lines, 'CTL', D, format)!;
        assert.deepStrictEqual(locked, {});
        return [settings.size, settings.page];
    };

    test('a line for each size: only the one asked for changes', () => {
        const lines = [DSPSIZ, ...before, KW + 'SFLSIZ(0010)', onDS4('SFLSIZ(0015)'), KW + 'SFLPAG(0009)', onDS4('SFLPAG(0014)'), KW + 'SFLDSP', ...after];
        assert.deepStrictEqual([sizes(lines, '*DS3'), sizes(lines, '*DS4'), sizes(lines)], [['10', '9'], ['15', '14'], ['10', '9']]);
        assert.deepStrictEqual(difference(change(lines, '*DS4', '20', '19'), lines), [onDS4('SFLSIZ(0020)'), onDS4('SFLPAG(0019)')]);
        assert.deepStrictEqual(difference(change(lines, '*DS3', '8', '9'), lines), [KW + 'SFLSIZ(0008)']);
        assert.deepStrictEqual(change(lines, '*DS4', '15', '14'), lines);
    });

    test('a line for both sizes gets split, and the other size keeps its value', () => {
        const lines = [DSPSIZ, ...before, KW + 'SFLSIZ(0010) SFLPAG(0009)', KW + 'SFLDSP', ...after];
        const wide = change(lines, '*DS4', '15', '14');
        assert.deepStrictEqual(wide.slice(4, 8), [KW + 'SFLSIZ(0010) SFLPAG(0009)', onDS4('SFLPAG(0014)'), onDS4('SFLSIZ(0015)'), KW + 'SFLDSP']);
        assert.deepStrictEqual([sizes(wide, '*DS3'), sizes(wide, '*DS4')], [['10', '9'], ['15', '14']]);
        const normal = change(lines, '*DS3', '12', '9');
        assert.deepStrictEqual(normal.slice(4, 7), [KW + 'SFLSIZ(0012) SFLPAG(0009)', onDS4('SFLSIZ(0010)'), KW + 'SFLDSP']);
    });

    test('with one size there is nothing to split', () => {
        assert.strictEqual(change([KW + 'DSPSIZ(24 80 *DS3)', ...source], '*DS3', '12', '10').length, source.length + 1);
    });
});

suite('Subfile Settings: names', () => {
    const problems = (change: (settings: NewSubfileSettings) => void, lines = source) => {
        const settings = structuredClone(readSubfile(lines, 'CTL', D)!.settings);
        change(settings);
        return Object.keys(findSubfileNameProblems(lines, 'CTL', settings));
    };

    test('a name another field has, or used twice', () => {
        assert.deepStrictEqual(problems(() => undefined), []);
        assert.deepStrictEqual(problems(s => { s.cursorRecordNumber.field = 'NRR'; }), ['cursorRecordNumber.field']);
        assert.deepStrictEqual(problems(s => { s.cursorLocation.recordField = 'NEW'; s.cursorLocation.nameField = 'NEW'; }), ['cursorLocation.nameField']);
    });

    test('a keyword being added can use a field already there, if it fits', () => {
        const without = source.filter(line => !line.includes('SFLCSRRRN'));
        const add = (field: string) => (s: NewSubfileSettings) => { s.cursorRecordNumber = { include: true, field }; };
        assert.deepStrictEqual(problems(add('WSFLRRN'), without), []);
        assert.deepStrictEqual(problems(add('NRR'), without), ['cursorRecordNumber.field']);
        assert.strictEqual(apply(without, add('WSFLRRN')).length, source.length);
    });
});
