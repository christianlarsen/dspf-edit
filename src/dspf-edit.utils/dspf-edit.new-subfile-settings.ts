/*
    Christian Larsen, 2026
    "Display file DDS edit"
    utils/dspf-edit.new-subfile-settings.ts
*/

import { ExtensionState } from '../dspf-edit.states/state';
import { DDS_COL, KEYWORD_LINE_PREFIX, padToKeywordArea, replaceAt } from './dspf-edit.dds-line';

const NEW_SUBFILE_STORAGE_KEY = 'dspf-edit.newSubfileSettings';

/** A keyword that can be left out, and the indicator it's conditioned on ('80', 'N80', or '' for none). */
export interface SubfileKeywordSetting {
    include: boolean;
    condition: string;
};

/**
 * What New Record writes on a subfile control record. Its name, SFLSIZ and SFLPAG are asked for each
 * time; for those two, these are the values proposed.
 */
export interface NewSubfileSettings {
    /** The SFLSIZ and SFLPAG proposed, '1' to '9999', or '' to propose none. */
    size: string;
    page: string;
    overlay: SubfileKeywordSetting;
    /** RTNCSRLOC(&recordField &nameField), with its two hidden fields. */
    cursorLocation: { include: boolean; recordField: string; nameField: string };
    /** SFLCSRRRN(&field), with its hidden field. */
    cursorRecordNumber: { include: boolean; field: string };
    /** SFLDSP can't be left out: a subfile control record needs it. */
    display: { condition: string };
    displayControl: SubfileKeywordSetting;
    /** SFLCLR. It always needs an indicator: without one it would clear the subfile on every output. */
    clear: SubfileKeywordSetting;
    /** SFLINZ, or SFLINZ and SFLRNA (which has no indicator, and needs SFLINZ). */
    initialize: SubfileKeywordSetting & { type: string };
    /** SFLDLT. It always needs an indicator. */
    delete: SubfileKeywordSetting;
    /** SFLEND(type). It always needs an indicator. */
    end: SubfileKeywordSetting & { type: string };
    /** SFLDROP(key) and SFLFOLD(key), the key written as 'CF10'. With both, they must use the same one. */
    drop: SubfileKeywordSetting & { key: string };
    fold: SubfileKeywordSetting & { key: string };
    /** SFLRCDNBR(options), a keyword of a field: one of the program's, or one of its own. */
    recordNumber: { include: boolean; field: string; options: string };
    /** Hidden 4S 0 fields for the program's own use; no keyword uses them. */
    programFields: string[];
};

export const DEFAULT_NEW_SUBFILE_SETTINGS: NewSubfileSettings = {
    size: '',
    page: '',
    overlay: { include: true, condition: '' },
    cursorLocation: { include: true, recordField: 'WSRECNAM', nameField: 'WSFLDNAM' },
    cursorRecordNumber: { include: true, field: 'WSFLRRN' },
    display: { condition: 'N80' },
    displayControl: { include: true, condition: 'N80' },
    clear: { include: true, condition: '80' },
    initialize: { include: false, condition: '81', type: 'SFLINZ' },
    delete: { include: false, condition: '82' },
    end: { include: true, condition: 'N80', type: '*MORE' },
    drop: { include: false, condition: '', key: 'CF10' },
    fold: { include: false, condition: '', key: 'CF10' },
    recordNumber: { include: false, field: 'NBR', options: 'CURSOR' },
    programFields: ['NRR', 'NBR']
};

/** What SFLEND can show; after *SCRBAR, what displays without graphics show instead of the scroll bar. */
export const SUBFILE_END_TYPES = ['*MORE', '*PLUS', '*SCRBAR', '*SCRBAR *PLUS', '*SCRBAR *MORE'];

/** SFLINZ on its own, or with SFLRNA: the records it initializes aren't active then. */
export const SUBFILE_INITIALIZE_TYPES = ['SFLINZ', 'SFLINZ SFLRNA'];

/** SFLRCDNBR's options: the cursor on that record, and that record first on the page. */
export const SUBFILE_RECORD_NUMBER_OPTIONS = ['', 'CURSOR', '*TOP', 'CURSOR *TOP'];

/** SFLRCDNBR with its options. */
export function recordNumberKeyword(options: string): string {
    return options ? `SFLRCDNBR(${options})` : 'SFLRCDNBR';
};

/**
 * What New Record writes on a subfile control record, as set in the Configuration panel. Stored in
 * the extension's own global storage, like the panel's other settings.
 */
export function getNewSubfileSettings(): NewSubfileSettings {
    return { ...DEFAULT_NEW_SUBFILE_SETTINGS, ...ExtensionState.context.globalState.get<Partial<NewSubfileSettings>>(NEW_SUBFILE_STORAGE_KEY) };
};

/**
 * Saves what New Record writes on a subfile control record.
 * @param settings - The new settings, or undefined to go back to the default ones
 */
export async function setNewSubfileSettings(settings: NewSubfileSettings | undefined): Promise<void> {
    await ExtensionState.context.globalState.update(NEW_SUBFILE_STORAGE_KEY, settings);
};

/**
 * Whether a new subfile's SFLPAG must be less than its SFLSIZ: with SFLDROP or SFLFOLD, the file
 * doesn't compile when they're equal (see validation/dspf-edit.subfile-keywords.ts).
 */
export function newSubfileNeedsPaging(settings: NewSubfileSettings): boolean {
    return settings.drop.include || settings.fold.include;
};

/** How a hidden field of the control record is defined. */
export interface HiddenFieldFormat {
    length: number;
    dataType: string;
    decimals?: number;
};

/** The fields of RTNCSRLOC, the one of SFLCSRRRN, and the ones for the program's own use. */
export const CURSOR_NAME_FIELD: HiddenFieldFormat = { length: 10, dataType: 'A' };
export const CURSOR_RECORD_NUMBER_FIELD: HiddenFieldFormat = { length: 5, dataType: 'S', decimals: 0 };
export const PROGRAM_FIELD: HiddenFieldFormat = { length: 4, dataType: 'S', decimals: 0 };

/** The hidden fields a new subfile control record gets, in the order they're written. */
function subfileControlFields(settings: NewSubfileSettings): { name: string; format: HiddenFieldFormat; keyword?: string }[] {
    const { cursorLocation, cursorRecordNumber, recordNumber } = settings;
    const programFields = [...settings.programFields];
    if (recordNumber.include && !programFields.includes(recordNumber.field)) {
        programFields.push(recordNumber.field);
    };
    return [
        ...programFields.map(name => ({
            name, format: PROGRAM_FIELD,
            keyword: recordNumber.include && name === recordNumber.field ? recordNumberKeyword(recordNumber.options) : undefined
        })),
        ...(cursorLocation.include ? [cursorLocation.recordField, cursorLocation.nameField].map(name => ({ name, format: CURSOR_NAME_FIELD })) : []),
        ...(cursorRecordNumber.include ? [{ name: cursorRecordNumber.field, format: CURSOR_RECORD_NUMBER_FIELD }] : [])
    ];
};

/** The names of the hidden fields a new subfile control record gets. */
export function subfileControlFieldNames(settings: NewSubfileSettings): string[] {
    return subfileControlFields(settings).map(field => field.name);
};

/** A keyword line, conditioned on one indicator ('80', 'N80') or on none (''). */
export function keywordLine(keyword: string, condition: string = ''): string {
    // The first indicator takes positions 8-10, its N (or a blank) in position 8.
    return replaceAt(KEYWORD_LINE_PREFIX, DDS_COL.CONDITION_START + 1, condition.padStart(3, ' ')) + keyword;
};

/** The source line of a hidden field. */
export function hiddenFieldSourceLine(name: string, format: HiddenFieldFormat): string {
    let line = replaceAt('     A', DDS_COL.NAME_START, name);
    line = replaceAt(line, DDS_COL.LENGTH_START, String(format.length).padStart(DDS_COL.LENGTH_END - DDS_COL.LENGTH_START, ' '));
    line = replaceAt(line, DDS_COL.DATA_TYPE, format.dataType);
    line = replaceAt(line, DDS_COL.DECIMALS_START, (format.decimals === undefined ? '' : String(format.decimals)).padStart(2, ' '));
    return replaceAt(line, DDS_COL.USAGE, 'H');
};

/**
 * The lines of a new subfile control record that follow SFLSIZ and SFLPAG: its other keywords, then
 * the hidden fields those keywords and the program use.
 */
export function subfileControlLines(settings: NewSubfileSettings): string[] {
    const lines: string[] = [];
    const add = (keyword: string, setting: SubfileKeywordSetting) => {
        if (setting.include) {
            lines.push(keywordLine(keyword, setting.condition));
        };
    };

    add('OVERLAY', settings.overlay);
    if (settings.cursorLocation.include) {
        lines.push(keywordLine(`RTNCSRLOC(&${settings.cursorLocation.recordField} &${settings.cursorLocation.nameField})`));
    };
    if (settings.cursorRecordNumber.include) {
        lines.push(keywordLine(`SFLCSRRRN(&${settings.cursorRecordNumber.field})`));
    };
    lines.push(keywordLine('SFLDSP', settings.display.condition));
    add('SFLDSPCTL', settings.displayControl);
    add('SFLCLR', settings.clear);
    add('SFLINZ', settings.initialize);
    if (settings.initialize.include && settings.initialize.type.includes('SFLRNA')) {
        lines.push(keywordLine('SFLRNA'));
    };
    add('SFLDLT', settings.delete);
    add(`SFLEND(${settings.end.type})`, settings.end);
    add(`SFLDROP(${settings.drop.key})`, settings.drop);
    add(`SFLFOLD(${settings.fold.key})`, settings.fold);

    lines.push(...subfileControlFields(settings).map(({ name, format, keyword }) => {
        const line = hiddenFieldSourceLine(name, format);
        return keyword ? padToKeywordArea(line) + keyword : line;
    }));
    return lines;
};

/** A subfile control record's first line. */
export function subfileControlRecordLine(subfileName: string, controlName: string): string {
    return `${' '.repeat(5)}A${' '.repeat(10)}R ${controlName.padEnd(10)}${' '.repeat(16)}SFLCTL(${subfileName.trim()})`;
};

/** SFLSIZ and SFLPAG, written with four digits. */
export function subfileSizeLines(size: string, page: string): string[] {
    return [keywordLine(`SFLSIZ(${size.padStart(4, '0')})`), keywordLine(`SFLPAG(${page.padStart(4, '0')})`)];
};

/**
 * The control record New Record would write with these settings, for the Configuration panel. The
 * record names are examples, and a size or page without a proposed value shows as '....', since
 * New Record asks for them.
 */
export function newSubfilePreviewLines(settings: NewSubfileSettings): string[] {
    return [
        subfileControlRecordLine('SFL', 'SFLCTL'),
        ...subfileSizeLines(settings.size || '....', settings.page || '....'),
        ...subfileControlLines(settings)
    ];
};
