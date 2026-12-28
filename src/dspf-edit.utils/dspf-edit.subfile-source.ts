/*
    Christian Larsen, 2026
    "Display file DDS edit"
    utils/dspf-edit.subfile-source.ts
*/

import { AttributeWithIndicators, FieldInfo, FieldsPerRecord, findRecord, getAvailableDisplayFormats } from '../dspf-edit.model/dspf-edit.model';
import { getContinuationChar, joinContinuedKeywordParts, parseDocument } from '../dspf-edit.parser/dspf-edit.parser';
import { DDS_COL, KEYWORD_LINE_PREFIX, getKeywordArea, getSpecArea, padToKeywordArea, replaceAt } from './dspf-edit.dds-line';
import { writeDisplayFormatCondition } from './dspf-edit.display-size';
import { findKeywordsUsingField, renameFieldInKeyword } from './dspf-edit.field-references';
import {
    CURSOR_NAME_FIELD, CURSOR_RECORD_NUMBER_FIELD, HiddenFieldFormat, NewSubfileSettings, PROGRAM_FIELD,
    hiddenFieldSourceLine, keywordLine, recordNumberKeyword
} from './dspf-edit.new-subfile-settings';
import { findElementEnd, paginateKeywordText } from './dspf-edit.source-lines';

/**
 * Reads the settings of a subfile control record from its source, and writes changes to them back.
 * Works on the source's lines, so that the Subfile Settings window writes a change, which can
 * touch several lines, as a single edit.
 */

// INTERFACES AND TYPES

/** The keywords of the settings: the names of their entries in NewSubfileSettings. */
type RecordKeywordId =
    'size' | 'page' | 'overlay' | 'cursorLocation' | 'cursorRecordNumber' | 'display' | 'displayControl' | 'clear' | 'initialize' | 'delete' | 'end' | 'drop' | 'fold';
/** SFLRCDNBR is a keyword of a field; the others are the record's. */
export type SubfileKeywordId = RecordKeywordId | 'recordNumber';

export interface SubfileInSource {
    /** Its settings. What it doesn't have takes the given defaults, not included. programFields is empty. */
    settings: NewSubfileSettings;
    /** The keywords that can't be changed here, with the reason. */
    locked: Partial<Record<SubfileKeywordId, string>>;
    /** Whether it has SFLDSP, which has no 'include' in the settings. */
    hasDisplay: boolean;
    /** Its hidden fields that aren't a parameter of any keyword, such as NRR and NBR. */
    programFields: FieldInfo[];
};

export interface SubfileChanges {
    /** The settings wanted. Its programFields don't count. */
    settings: NewSubfileSettings;
    /** New names of the program's fields, by their current name. */
    renamedFields: Record<string, string>;
    /** Hidden fields to delete. */
    removedFields: string[];
    /** Whether to add SFLDSP if the record doesn't have it. */
    addDisplay?: boolean;
};

// KEYWORDS

const KEYWORDS: Record<RecordKeywordId, { pattern: RegExp; text: (settings: NewSubfileSettings) => string }> = {
    size: { pattern: /^SFLSIZ\(/i, text: s => `SFLSIZ(${s.size.padStart(4, '0')})` },
    page: { pattern: /^SFLPAG\(/i, text: s => `SFLPAG(${s.page.padStart(4, '0')})` },
    overlay: { pattern: /^OVERLAY$/i, text: () => 'OVERLAY' },
    // RTNCSRLOC(*WINDOW ...) and (*MOUSE ...) return the row and column: another keyword, left alone.
    cursorLocation: { pattern: /^RTNCSRLOC\(\s*(?!\*WINDOW|\*MOUSE)/i, text: s => `RTNCSRLOC(&${s.cursorLocation.recordField} &${s.cursorLocation.nameField})` },
    cursorRecordNumber: { pattern: /^SFLCSRRRN\(/i, text: s => `SFLCSRRRN(&${s.cursorRecordNumber.field})` },
    display: { pattern: /^SFLDSP$/i, text: () => 'SFLDSP' },
    displayControl: { pattern: /^SFLDSPCTL$/i, text: () => 'SFLDSPCTL' },
    clear: { pattern: /^SFLCLR$/i, text: () => 'SFLCLR' },
    initialize: { pattern: /^SFLINZ$/i, text: () => 'SFLINZ' },
    delete: { pattern: /^SFLDLT$/i, text: () => 'SFLDLT' },
    end: { pattern: /^SFLEND(\(|$)/i, text: s => `SFLEND(${s.end.type})` },
    drop: { pattern: /^SFLDROP\(/i, text: s => `SFLDROP(${s.drop.key})` },
    fold: { pattern: /^SFLFOLD\(/i, text: s => `SFLFOLD(${s.fold.key})` }
};

const KEYWORD_IDS = Object.keys(KEYWORDS) as RecordKeywordId[];
const NOT_ACTIVE = /^SFLRNA$/i;

function keywordsOf(record: FieldsPerRecord, id: RecordKeywordId): AttributeWithIndicators[] {
    return keywordsLike(record, KEYWORDS[id].pattern);
};

function keywordsLike(record: FieldsPerRecord, pattern: RegExp): AttributeWithIndicators[] {
    return (record.attributes ?? [])
        .filter(attribute => pattern.test(attribute.value.trim()))
        .map(attribute => ({ ...attribute, lastLineIndex: attribute.lastLineIndex ?? attribute.lineIndex }));
};

/**
 * The keyword's lines in effect for a display size. SFLSIZ and SFLPAG can have one for each: the one
 * conditioned on it, or else the one without a condition.
 */
function keywordsInEffect(record: FieldsPerRecord, id: RecordKeywordId, displayFormat: string | undefined): AttributeWithIndicators[] {
    const found = keywordsOf(record, id);
    if (id !== 'size' && id !== 'page') {
        return found;
    };
    const own = found.filter(keyword => keyword.displayFormat && keyword.displayFormat === displayFormat);
    const shared = found.filter(keyword => !keyword.displayFormat);
    return own.length > 0 ? own : shared.length > 0 ? shared : found;
};

/** The record's fields that have SFLRCDNBR, with the keyword. */
function recordNumberFields(record: FieldsPerRecord): { field: FieldInfo; keyword: AttributeWithIndicators }[] {
    return record.fields.flatMap(field => field.attributes
        .filter(attribute => /^SFLRCDNBR(\(|$)/i.test(attribute.value.trim()))
        .map(keyword => ({ field, keyword })));
};

/** The fields a keyword has as parameters: ['RCD', 'FLD'] for "RTNCSRLOC(&RCD &FLD)". */
function parameterFields(keyword: string): string[] {
    return [...keyword.toUpperCase().matchAll(/&([A-Z0-9@#$_]+)/g)].map(match => match[1]);
};

/** A keyword as the settings write it, without its indicator: "SFLEND(*MORE)". */
export function subfileKeywordText(settings: NewSubfileSettings, id: SubfileKeywordId): string {
    return id === 'recordNumber' ? `${recordNumberKeyword(settings.recordNumber.options)} on ${settings.recordNumber.field}`
        : id === 'initialize' ? settings.initialize.type
        : KEYWORDS[id].text(settings);
};

/** Whether the settings have the keyword. SFLSIZ, SFLPAG and SFLDSP are always wanted. */
function isIncluded(settings: NewSubfileSettings, id: RecordKeywordId): boolean {
    return id === 'size' ? settings.size !== ''
        : id === 'page' ? settings.page !== ''
        : id === 'display' ? true
        : settings[id].include;
};

/** The keyword's indicator, or undefined for one the settings have no indicator for. */
function conditionOf(settings: NewSubfileSettings, id: RecordKeywordId): string | undefined {
    return id === 'size' || id === 'page' || id === 'cursorLocation' || id === 'cursorRecordNumber' ? undefined : settings[id].condition;
};

// READING

function parseRecord(lines: string[], recordName: string): FieldsPerRecord | undefined {
    parseDocument(lines.join('\n'));
    return findRecord(recordName);
};

/** Why a keyword can't be changed with the settings' single value and indicator, if it can't. */
function lockReason(id: SubfileKeywordId, found: AttributeWithIndicators[]): string | undefined {
    if (id !== 'size' && id !== 'page' && found.some(keyword => keyword.displayFormat)) {
        return 'It depends on the display size: change it in the source.';
    };
    if (found.length > 1) {
        return 'It is written more than once: change it in the source.';
    };
    if ((found[0]?.indicators?.length ?? 0) > 1) {
        return 'It has several indicators: change it in the source.';
    };
    if (found.length > 0 && (id === 'size' || id === 'page') && !/\(\s*\d+\s*\)$/.test(found[0].value)) {
        return 'The program sets it in a field: change it in the source.';
    };
    if (found.length > 0 && id === 'cursorLocation' && parameterFields(found[0].value).length < 2) {
        return 'It is not complete: change it in the source.';
    };
    return undefined;
};

function conditionText(keyword: AttributeWithIndicators): string {
    return (keyword.indicators ?? []).map(({ active, number }) => `${active ? '' : 'N'}${String(number).padStart(2, '0')}`).join(' ');
};

/**
 * Reads a subfile control record's settings.
 * @param defaults - What to propose for the keywords it doesn't have
 * @param displayFormat - The display size ('*DS4') to read SFLSIZ and SFLPAG for; the file's primary one if not given
 * @returns The settings, or undefined if there's no such record or it isn't a subfile control record
 */
export function readSubfile(lines: string[], recordName: string, defaults: NewSubfileSettings, displayFormat?: string): SubfileInSource | undefined {
    const record = parseRecord(lines, recordName);
    if (!record || !record.attributes?.some(attribute => /^SFLCTL\(/i.test(attribute.value.trim()))) {
        return undefined;
    };

    const settings: NewSubfileSettings = structuredClone(defaults);
    settings.size = settings.page = '';
    settings.programFields = [];
    const locked: SubfileInSource['locked'] = {};

    for (const id of KEYWORD_IDS) {
        const found = keywordsInEffect(record, id, displayFormat ?? getAvailableDisplayFormats()[0]?.name);
        const reason = lockReason(id, found);
        if (reason) {
            locked[id] = reason;
        };
        const keyword = found[0];
        const parameters = (keyword?.value.match(/\(\s*(.*?)\s*\)$/)?.[1] ?? '').toUpperCase().replace(/\s+/g, ' ');
        if (id === 'size' || id === 'page') {
            settings[id] = found.map(each => each.value.match(/\(\s*(.*?)\s*\)$/)?.[1] ?? '').map(value => /^\d+$/.test(value) ? String(Number(value)) : value).join(', ');
            continue;
        };
        if (id !== 'display') {
            settings[id].include = !!keyword;
        };
        if (!keyword) {
            continue;
        };
        if (id === 'cursorLocation') {
            [settings.cursorLocation.recordField = '', settings.cursorLocation.nameField = ''] = parameterFields(keyword.value);
        } else if (id === 'cursorRecordNumber') {
            settings.cursorRecordNumber.field = parameterFields(keyword.value)[0] ?? '';
        } else {
            settings[id].condition = conditionText(keyword);
        };
        if (id === 'end') {
            // *PLUS is what SFLEND shows without parameters, and *SCRBAR's own default is *SCRBAR.
            settings.end.type = (parameters || '*PLUS').replace('*SCRBAR *SCRBAR', '*SCRBAR');
        } else if (id === 'drop' || id === 'fold') {
            settings[id].key = parameters;
        };
    };

    settings.initialize.type = keywordsLike(record, NOT_ACTIVE).length > 0 ? 'SFLINZ SFLRNA'
        : settings.initialize.include ? 'SFLINZ' : settings.initialize.type;

    const recordNumbers = recordNumberFields(record);
    settings.recordNumber.include = recordNumbers.length > 0;
    if (recordNumbers.length > 0) {
        const [{ field, keyword }] = recordNumbers;
        const reason = lockReason('recordNumber', recordNumbers.map(each => each.keyword));
        if (reason) {
            locked.recordNumber = reason;
        };
        const options = keyword.value.toUpperCase();
        settings.recordNumber.field = field.name.toUpperCase();
        settings.recordNumber.options = ['CURSOR', '*TOP'].filter(option => options.includes(option)).join(' ');
    };

    const programFields = record.fields
        .filter(field => (field.usage ?? '').toUpperCase() === 'H' && findKeywordsUsingField(record, field.name).length === 0);
    return { settings, locked, hasDisplay: keywordsOf(record, 'display').length > 0, programFields };
};

/** The fields the settings' keywords need, with how they have to be defined. */
function keywordFields(settings: NewSubfileSettings): { id: SubfileKeywordId; control: string; name: string; format: HiddenFieldFormat }[] {
    return [
        ...(settings.cursorLocation.include ? [
            { id: 'cursorLocation' as const, control: 'cursorLocation.recordField', name: settings.cursorLocation.recordField, format: CURSOR_NAME_FIELD },
            { id: 'cursorLocation' as const, control: 'cursorLocation.nameField', name: settings.cursorLocation.nameField, format: CURSOR_NAME_FIELD }
        ] : []),
        ...(settings.cursorRecordNumber.include ? [
            { id: 'cursorRecordNumber' as const, control: 'cursorRecordNumber.field', name: settings.cursorRecordNumber.field, format: CURSOR_RECORD_NUMBER_FIELD }
        ] : []),
        ...(settings.recordNumber.include ? [
            { id: 'recordNumber' as const, control: 'recordNumber.field', name: settings.recordNumber.field, format: PROGRAM_FIELD }
        ] : [])
    ];
};

function fitsFormat(field: FieldInfo, format: HiddenFieldFormat): boolean {
    return !field.referenced
        && (field.usage ?? '').toUpperCase() === 'H'
        && (field.type || 'A').toUpperCase() === format.dataType
        && field.length === format.length
        && (format.dataType === 'A' || (field.decimals ?? 0) === format.decimals);
};

/** Whether an existing field can have SFLRCDNBR: S, up to 4 digits, no decimals, and O, B or H. */
function fitsRecordNumber(field: FieldInfo): boolean {
    return !field.referenced
        && (field.type ?? '').toUpperCase() === 'S'
        && field.length <= PROGRAM_FIELD.length
        && (field.decimals ?? 0) === 0
        && ['O', 'B', 'H'].includes((field.usage || 'O').toUpperCase())
        && !field.attributes.some(attribute => /^SFLROLVAL$/i.test(attribute.value.trim()));
};

/**
 * What's wrong with the names wanted, given the fields the record has: a new name some other field
 * already has. A keyword being added can use a field that is already there, if it's defined as it
 * needs. By the control they were typed in; a program's field's is `field.NAME`.
 */
export function findSubfileNameProblems(lines: string[], recordName: string, settings: NewSubfileSettings, renamedFields: Record<string, string> = {}): Record<string, string> {
    const problems: Record<string, string> = {};
    const before = readSubfile(lines, recordName, settings);
    const record = findRecord(recordName);
    if (!before || !record) {
        return problems;
    };
    const existing = (name: string) => record.fields.find(field => field.name.toUpperCase() === name);
    const taken = (name: string) => `${name} is already a field of ${recordName}.`;
    const wanted = new Set<string>();
    const add = (control: string, name: string, problem: string | undefined) => {
        // SFLRCDNBR can be added to a field that is being renamed.
        const isShared = control.startsWith('field.') && settings.recordNumber.include && name === settings.recordNumber.field && !before.settings.recordNumber.include;
        const repeated = wanted.has(name) && !isShared ? `${name} is used more than once here.` : undefined;
        wanted.add(name);
        if (problem ?? repeated) {
            problems[control] ??= (problem ?? repeated)!;
        };
    };

    const currentNames = Object.fromEntries(keywordFields(before.settings).map(({ control, name }) => [control, name]));
    for (const { id, control, name, format } of keywordFields(settings)) {
        const field = existing(name);
        if (currentNames[control] === name || !field) {
            add(control, name, undefined);
        } else if (currentNames[control] !== undefined) {
            add(control, name, taken(name));
        } else {
            add(control, name, (id === 'recordNumber' ? fitsRecordNumber(field) : fitsFormat(field, format)) ? undefined
                : `${name} is already a field of ${recordName}, but not defined as this keyword needs.`);
        };
    };
    for (const [oldName, name] of Object.entries(renamedFields)) {
        add(`field.${oldName}`, name, existing(name) ? taken(name) : undefined);
    };
    return problems;
};

/** The fields that only the keywords being taken out use. */
export function fieldsLeftUnused(lines: string[], recordName: string, settings: NewSubfileSettings): string[] {
    const record = parseRecord(lines, recordName);
    if (!record) {
        return [];
    };
    const removed = KEYWORD_IDS.filter(id => !isIncluded(settings, id)).flatMap(id => keywordsOf(record, id)).map(keyword => keyword.value);
    const names = new Set(removed.flatMap(parameterFields));
    if (!settings.recordNumber.include) {
        recordNumberFields(record).forEach(({ field }) => names.add(field.name.toUpperCase()));
    };
    return [...names].filter(name =>
        record.fields.some(field => field.name.toUpperCase() === name && (field.usage ?? '').toUpperCase() === 'H')
        && findKeywordsUsingField(record, name).every(keyword => removed.includes(keyword.value)));
};

// WRITING

const isComment = (line: string) => line.charAt(6) === '*';

/** One record's source being edited. Each edit parses it again, as it can move the lines below it. */
class SubfileEditor {

    constructor(readonly lines: string[], private readonly recordName: string) { };

    record(): FieldsPerRecord {
        const record = parseRecord(this.lines, this.recordName);
        if (!record) {
            throw new Error(`Record ${this.recordName} not found.`);
        };
        return record;
    };

    /** The lines of the keyword area a keyword is in: its own and those it's continued with. */
    private area(keyword: AttributeWithIndicators): { start: number; end: number; text: string } {
        const continues = (index: number) => !isComment(this.lines[index]) && !!getContinuationChar(getKeywordArea(this.lines[index]));
        let start = keyword.lineIndex;
        while (start > 0 && continues(start - 1)) {
            start--;
        };
        let end = start;
        while (end < this.lines.length - 1 && (end < keyword.lastLineIndex || continues(end))) {
            end++;
        };
        return { start, end, text: joinContinuedKeywordParts(this.lines.slice(start, end + 1).map(getKeywordArea)) };
    };

    /** Where the keyword is in its area's text, not taking SFLDSP for the start of SFLDSPCTL nor looking inside quotes. */
    private indexIn(text: string, keyword: string): number {
        if (keyword.includes("'")) {
            return text.indexOf(keyword);
        };
        const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = new RegExp(`'(?:[^']|'')*'|(?<![A-Z0-9@#$_*])${escaped}(?![A-Z0-9@#$_(])`, 'gi');
        return [...text.matchAll(pattern)].find(match => !match[0].startsWith("'"))?.index ?? -1;
    };

    /**
     * Puts another text in a keyword's place, or takes it out when it's empty, with the line it was
     * alone on. Keywords beside it stay.
     * @returns The line below the ones the area takes now
     */
    setText(keyword: AttributeWithIndicators, newText: string): number {
        const { start, end, text } = this.area(keyword);
        const index = this.indexIn(text, keyword.value);
        if (index < 0) {
            throw new Error(`${keyword.value} not found on its line.`);
        };
        const before = text.substring(0, index);
        const after = text.substring(index + keyword.value.length);
        const result = (newText ? before + newText + after : `${before.trimEnd()} ${after.trimStart()}`.trim()).trimEnd();

        const spec = getSpecArea(this.lines[start]);
        const definesElement = spec.substring(DDS_COL.NAME_TYPE).trim() !== '';
        const newLines = result
            ? paginateKeywordText(result).map((part, i) => ((i === 0 ? padToKeywordArea(spec) : KEYWORD_LINE_PREFIX) + part).trimEnd())
            : definesElement ? [spec.trimEnd()] : [];
        this.lines.splice(start, end - start + 1, ...newLines);
        return start + newLines.length;
    };

    /** Changes a keyword's indicator. One that shares its line gets a line of its own below it. */
    setCondition(keyword: AttributeWithIndicators, condition: string): void {
        const { start, text } = this.area(keyword);
        const definesElement = getSpecArea(this.lines[start]).substring(DDS_COL.NAME_TYPE).trim() !== '';
        if (!definesElement && text.trim() === keyword.value) {
            const width = DDS_COL.CONDITION_END - DDS_COL.CONDITION_START;
            this.lines[start] = replaceAt(this.lines[start], DDS_COL.CONDITION_START, ` ${condition.padStart(3, ' ')}`.padEnd(width, ' '));
            return;
        };
        const below = this.setText(keyword, '');
        this.lines.splice(below, 0, keywordLine(keyword.value, condition));
    };

    /** The line below an element's own lines, not counting comments after them. */
    private endOf(lineIndex: number): number {
        let end = findElementEnd(this.lines.length, index => this.lines[index], lineIndex);
        while (end - 1 > lineIndex && isComment(this.lines[end - 1])) {
            end--;
        };
        return end;
    };

    /** Adds a keyword to a field: on its own line if there's room, or below it. */
    addFieldKeyword(name: string, text: string): void {
        const field = this.findField(name);
        if (!field) {
            return;
        };
        const line = this.lines[field.lineIndex];
        if (getKeywordArea(line).trim() === '') {
            this.lines[field.lineIndex] = padToKeywordArea(getSpecArea(line)) + text;
        } else {
            this.lines.splice(this.endOf(field.lineIndex), 0, keywordLine(text));
        };
    };

    /**
     * Changes SFLSIZ or SFLPAG for one display size. When both sizes share the line, each gets its
     * own, so that the other one keeps its value. Only the secondary size's line has a condition:
     * one on the primary size doesn't compile.
     */
    setTextForFormat(id: RecordKeywordId, newText: string, displayFormat: string | undefined): void {
        const record = this.record();
        const formats = getAvailableDisplayFormats().map(format => format.name);
        const [primary, secondary] = formats;
        const [keyword] = keywordsInEffect(record, id, displayFormat ?? primary);
        const isShared = secondary !== undefined && keywordsOf(record, id).length === 1 && !keyword.displayFormat;
        if (!isShared) {
            this.setText(keyword, newText);
            return;
        };
        const isPrimary = (displayFormat ?? primary) === primary;
        const below = this.setText(keyword, isPrimary ? newText : keyword.value);
        this.lines.splice(below, 0, writeDisplayFormatCondition(keywordLine(isPrimary ? keyword.value : newText), secondary));
    };

    addKeyword(text: string, condition: string): void {
        this.lines.splice(this.endOf(this.record().startIndex), 0, keywordLine(text, condition));
    };

    /** Adds a hidden field after the ones at the top of the record. */
    addField(name: string, format: HiddenFieldFormat): void {
        const { startIndex, fields } = this.record();
        const isUnshown = (field: FieldInfo) => ['H', 'P'].includes((field.usage ?? '').toUpperCase());
        let line = this.endOf(startIndex);
        for (const field of fields.filter(each => each.lineIndex >= line).sort((a, b) => a.lineIndex - b.lineIndex)) {
            const between = this.lines.slice(line, field.lineIndex);
            if (!isUnshown(field) || !between.every(isComment)) {
                break;
            };
            line = this.endOf(field.lineIndex);
        };
        this.lines.splice(line, 0, hiddenFieldSourceLine(name, format));
    };

    private findField(name: string): FieldInfo | undefined {
        return this.record().fields.find(field => field.name.toUpperCase() === name);
    };

    hasField(name: string): boolean {
        return this.findField(name) !== undefined;
    };

    removeField(name: string): void {
        const field = this.findField(name);
        if (field) {
            this.lines.splice(field.lineIndex, this.endOf(field.lineIndex) - field.lineIndex);
        };
    };

    /** Renames a field, also in the record's keywords that use it. */
    renameField(oldName: string, newName: string): void {
        const field = this.findField(oldName);
        if (field) {
            this.lines[field.lineIndex] = replaceAt(this.lines[field.lineIndex], DDS_COL.NAME_START, newName.padEnd(DDS_COL.NAME_END - DDS_COL.NAME_START, ' ')).trimEnd();
        };
        let keyword: AttributeWithIndicators | undefined;
        while ((keyword = findKeywordsUsingField(this.record(), oldName)[0])) {
            this.setText(keyword, renameFieldInKeyword(keyword.value, oldName, newName));
        };
    };
};

/**
 * Writes the changes wanted to a subfile control record. Only what's different is touched.
 * @param lines - The whole source
 * @param defaults - The same defaults it was read with
 * @param displayFormat - The same display size it was read for
 * @returns The new source, all of it
 */
export function applySubfileChanges(lines: string[], recordName: string, changes: SubfileChanges, defaults: NewSubfileSettings, displayFormat?: string): string[] {
    const before = readSubfile(lines, recordName, defaults, displayFormat);
    if (!before) {
        return lines;
    };
    const { settings } = changes;
    const editor = new SubfileEditor([...lines], recordName);

    const currentFields = Object.fromEntries(keywordFields(before.settings).map(field => [field.control, field.name]));
    for (const { control, name } of keywordFields(settings).filter(({ id }) => !before.locked[id])) {
        const oldName = currentFields[control];
        if (oldName && oldName !== name) {
            editor.renameField(oldName, name);
        };
    };
    for (const [oldName, name] of Object.entries(changes.renamedFields)) {
        editor.renameField(oldName, name);
    };

    for (const id of KEYWORD_IDS) {
        if (before.locked[id]) {
            continue;
        };
        const find = () => keywordsOf(editor.record(), id)[0];
        const text = KEYWORDS[id].text(settings);
        const condition = conditionOf(settings, id);
        const keyword = find();
        if (!isIncluded(settings, id)) {
            if (keyword) {
                editor.setText(keyword, '');
            };
        } else if (!keyword) {
            if (id !== 'display' || changes.addDisplay) {
                editor.addKeyword(text, condition ?? '');
            };
        } else {
            // The names of RTNCSRLOC's and SFLCSRRRN's fields changed with the fields, above.
            const changesText = id !== 'cursorLocation' && id !== 'cursorRecordNumber' && text !== KEYWORDS[id].text(before.settings);
            if (changesText && (id === 'size' || id === 'page')) {
                editor.setTextForFormat(id, text, displayFormat);
            } else if (changesText) {
                editor.setText(keyword, text);
            };
            if (condition !== undefined && condition !== conditionOf(before.settings, id)) {
                editor.setCondition(find(), condition);
            };
        };
    };

    const notActive = settings.initialize.include && settings.initialize.type.includes('SFLRNA');
    const wasNotActive = before.settings.initialize.include && before.settings.initialize.type.includes('SFLRNA');
    if (!before.locked.initialize && notActive !== wasNotActive) {
        const keyword = keywordsLike(editor.record(), NOT_ACTIVE)[0];
        if (!notActive && keyword) {
            editor.setText(keyword, '');
        } else if (notActive && !keyword) {
            editor.addKeyword('SFLRNA', '');
        };
    };

    const recordNumber = recordNumberFields(editor.record())[0]?.keyword;
    if (recordNumber && !before.locked.recordNumber && !settings.recordNumber.include) {
        editor.setText(recordNumber, '');
    } else if (recordNumber && !before.locked.recordNumber && settings.recordNumber.options !== before.settings.recordNumber.options) {
        editor.setText(recordNumber, recordNumberKeyword(settings.recordNumber.options));
    };

    changes.removedFields.forEach(name => editor.removeField(name));
    for (const { name, format } of keywordFields(settings).filter(({ id }) => !before.locked[id])) {
        if (!editor.hasField(name)) {
            editor.addField(name, format);
        };
    };
    if (settings.recordNumber.include && !recordNumber) {
        editor.addFieldKeyword(settings.recordNumber.field, recordNumberKeyword(settings.recordNumber.options));
    };
    return editor.lines;
};
