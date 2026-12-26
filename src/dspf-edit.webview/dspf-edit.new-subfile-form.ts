/*
    Christian Larsen, 2026
    "Display file DDS edit"
    webview/dspf-edit.new-subfile-form.ts
*/

import { parseIndicatorInput } from '../dspf-edit.commands/dspf-edit.add-indicators';
import { validateFieldNameFormat } from '../dspf-edit.commands/dspf-edit.edit-field';
import { DEFAULT_NEW_SUBFILE_SETTINGS, NewSubfileSettings, SUBFILE_END_TYPES, SUBFILE_INITIALIZE_TYPES, SUBFILE_RECORD_NUMBER_OPTIONS, newSubfileNeedsPaging } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';

/** The Subfiles form's controls as the page sends them: text boxes and lists as text, check boxes as booleans. */
export type NewSubfileFormValues = Record<string, string | boolean>;

/** What a form gives: the settings, or what's wrong with it, by control. */
export type NewSubfileFormResult =
    | { settings: NewSubfileSettings; errors?: undefined }
    | { settings?: undefined; errors: Record<string, string> };

/** One row of the form: a keyword (or the program's fields), with its controls. */
interface FormRow {
    title: string;
    description: string;
    /** Its check box; without one, it's always written. */
    include?: string;
    controls: { key: string; label: string; kind: 'indicator' | 'name' | 'names' | 'select' | 'key' | 'number'; options?: string[] }[];
};

/** What the list shows for SFLRCDNBR without options, which are written as nothing. */
const NO_OPTIONS = 'NONE';

const ROWS: FormRow[] = [
    {
        title: 'SFLSIZ, SFLPAG', description: 'Proposed when asking for them. Blank for no proposal',
        controls: [
            { key: 'size', label: 'Size', kind: 'number' },
            { key: 'page', label: 'Page', kind: 'number' }
        ]
    },
    {
        title: 'OVERLAY', description: 'Shown without erasing the screen first', include: 'overlay.include',
        controls: [{ key: 'overlay.condition', label: 'Indicator', kind: 'indicator' }]
    },
    {
        title: 'RTNCSRLOC', description: 'Returns the record and field the cursor is on', include: 'cursorLocation.include',
        controls: [
            { key: 'cursorLocation.recordField', label: 'Record', kind: 'name' },
            { key: 'cursorLocation.nameField', label: 'Field', kind: 'name' }
        ]
    },
    {
        title: 'SFLCSRRRN', description: 'Returns the subfile record the cursor is on', include: 'cursorRecordNumber.include',
        controls: [{ key: 'cursorRecordNumber.field', label: 'Field', kind: 'name' }]
    },
    {
        title: 'SFLDSP', description: 'Shows the subfile. Always written',
        controls: [{ key: 'display.condition', label: 'Indicator', kind: 'indicator' }]
    },
    {
        title: 'SFLDSPCTL', description: 'Shows the control record', include: 'displayControl.include',
        controls: [{ key: 'displayControl.condition', label: 'Indicator', kind: 'indicator' }]
    },
    {
        title: 'SFLCLR', description: 'Clears the subfile. Needs an indicator', include: 'clear.include',
        controls: [{ key: 'clear.condition', label: 'Indicator', kind: 'indicator' }]
    },
    {
        title: 'SFLINZ', description: 'Fills the subfile with blank records. With SFLRNA, not active until written', include: 'initialize.include',
        controls: [
            { key: 'initialize.type', label: 'Write', kind: 'select', options: SUBFILE_INITIALIZE_TYPES },
            { key: 'initialize.condition', label: 'Indicator', kind: 'indicator' }
        ]
    },
    {
        title: 'SFLDLT', description: 'Deletes the subfile. Needs an indicator', include: 'delete.include',
        controls: [{ key: 'delete.condition', label: 'Indicator', kind: 'indicator' }]
    },
    {
        title: 'SFLEND', description: 'Tells whether there are more records. Needs an indicator', include: 'end.include',
        controls: [
            { key: 'end.type', label: 'Type', kind: 'select', options: SUBFILE_END_TYPES },
            { key: 'end.condition', label: 'Indicator', kind: 'indicator' }
        ]
    },
    {
        title: 'SFLDROP', description: 'Starts truncated, one line per record. The key folds it', include: 'drop.include',
        controls: [
            { key: 'drop.key', label: 'Key', kind: 'key' },
            { key: 'drop.condition', label: 'Indicator', kind: 'indicator' }
        ]
    },
    {
        title: 'SFLFOLD', description: 'Starts folded, records in full. The key truncates it', include: 'fold.include',
        controls: [
            { key: 'fold.key', label: 'Key', kind: 'key' },
            { key: 'fold.condition', label: 'Indicator', kind: 'indicator' }
        ]
    },
    {
        title: 'SFLRCDNBR', description: 'Shows the page with the record whose number is in this 4S 0 field', include: 'recordNumber.include',
        controls: [
            { key: 'recordNumber.options', label: 'Options', kind: 'select', options: SUBFILE_RECORD_NUMBER_OPTIONS.map(options => options || NO_OPTIONS) },
            { key: 'recordNumber.field', label: 'Field', kind: 'name' }
        ]
    },
    {
        title: 'Program fields', description: 'Hidden 4S 0 fields for the program, separated by commas. Blank for none',
        controls: [{ key: 'programFields', label: 'Names', kind: 'names' }]
    }
];

/** The value of each control of the form for these settings. */
export function newSubfileFormValues(settings: NewSubfileSettings): NewSubfileFormValues {
    return {
        'size': settings.size,
        'page': settings.page,
        'overlay.include': settings.overlay.include,
        'overlay.condition': settings.overlay.condition,
        'cursorLocation.include': settings.cursorLocation.include,
        'cursorLocation.recordField': settings.cursorLocation.recordField,
        'cursorLocation.nameField': settings.cursorLocation.nameField,
        'cursorRecordNumber.include': settings.cursorRecordNumber.include,
        'cursorRecordNumber.field': settings.cursorRecordNumber.field,
        'display.condition': settings.display.condition,
        'displayControl.include': settings.displayControl.include,
        'displayControl.condition': settings.displayControl.condition,
        'clear.include': settings.clear.include,
        'clear.condition': settings.clear.condition,
        'initialize.include': settings.initialize.include,
        'initialize.condition': settings.initialize.condition,
        'initialize.type': settings.initialize.type,
        'delete.include': settings.delete.include,
        'delete.condition': settings.delete.condition,
        'end.include': settings.end.include,
        'end.condition': settings.end.condition,
        'end.type': settings.end.type,
        'drop.include': settings.drop.include,
        'drop.condition': settings.drop.condition,
        'drop.key': settings.drop.key,
        'fold.include': settings.fold.include,
        'fold.condition': settings.fold.condition,
        'fold.key': settings.fold.key,
        'recordNumber.include': settings.recordNumber.include,
        'recordNumber.field': settings.recordNumber.field,
        'recordNumber.options': settings.recordNumber.options || NO_OPTIONS,
        'programFields': settings.programFields.join(', ')
    };
};

/**
 * Reads the form into settings, checking what wouldn't compile: indicators, field names, and the
 * same field defined twice. What's wrong in an unchecked row doesn't count, as it isn't written: it
 * goes back to its default value.
 * @param asRead - For a subfile of the source, the values it has: they're taken as they are, right
 * or wrong, so that something else can be changed. Its SFLSIZ and SFLPAG can't be left blank.
 */
export function readNewSubfileForm(values: NewSubfileFormValues, asRead?: NewSubfileFormValues): NewSubfileFormResult {
    const errors: Record<string, string> = {};
    const defaults = newSubfileFormValues(DEFAULT_NEW_SUBFILE_SETTINGS);
    const text = (key: string) => String(values[key] ?? '').trim().toUpperCase();
    const allNames = new Set<string>();
    const isAsRead = (key: string) => {
        const include = `${key.split('.')[0]}.include`;
        return !!asRead && values[key] === asRead[key] && asRead[include] !== false;
    };

    const indicator = (key: string, included: boolean, required: boolean = false): string => {
        const typed = text(key);
        if (isAsRead(key)) {
            return typed;
        };
        const parsed = typed ? parseIndicatorInput(typed, 1)?.indicator : '';
        const error = parsed === undefined ? 'Type an indicator from 01 to 99, with an N before it for "off" (80, N80).'
            : required && !parsed ? 'This keyword needs an indicator.'
            : undefined;
        if (error === undefined) {
            return parsed as string;
        };
        if (included) {
            errors[key] = error;
        };
        return String(defaults[key]);
    };

    const fieldName = (key: string, included: boolean, name: string = text(key), usedNames: Set<string> = allNames): string => {
        const error = (isAsRead(key) ? null : validateFieldNameFormat(name))
            ?? (included && usedNames.has(name) ? `${name} is already used by another field.` : null);
        if (included) {
            usedNames.add(name);
        };
        if (!error) {
            return name;
        };
        if (included) {
            errors[key] ??= error;
        };
        return String(defaults[key]);
    };

    const recordCount = (key: string): string => {
        const typed = text(key);
        if (isAsRead(key)) {
            return typed;
        };
        if (typed === '' && asRead) {
            errors[key] = 'Type a number from 1 to 9999.';
            return '';
        };
        if (typed === '' || (/^\d{1,4}$/.test(typed) && Number(typed) > 0)) {
            return typed && String(Number(typed));
        };
        errors[key] = 'Type a number from 1 to 9999, or leave it blank.';
        return '';
    };

    const commandKey = (key: string, included: boolean): string => {
        if (isAsRead(key)) {
            return text(key);
        };
        const match = /^(CA|CF)0?([1-9]|1\d|2[0-4])$/.exec(text(key));
        if (match) {
            return match[1] + match[2].padStart(2, '0');
        };
        if (included) {
            errors[key] = 'Type a key from CF01 to CF24, or CA01 to CA24.';
        };
        return String(defaults[key]);
    };

    const included = (key: string) => values[`${key}.include`] === true;
    const oneOf = (key: string, options: string[]): string =>
        options.includes(text(key)) || isAsRead(key) ? text(key) : String(defaults[key]);
    const settings: NewSubfileSettings = {
        size: recordCount('size'),
        page: recordCount('page'),
        overlay: { include: included('overlay'), condition: indicator('overlay.condition', included('overlay')) },
        cursorLocation: {
            include: included('cursorLocation'),
            recordField: fieldName('cursorLocation.recordField', included('cursorLocation')),
            nameField: fieldName('cursorLocation.nameField', included('cursorLocation'))
        },
        cursorRecordNumber: {
            include: included('cursorRecordNumber'),
            field: fieldName('cursorRecordNumber.field', included('cursorRecordNumber'))
        },
        display: { condition: indicator('display.condition', true) },
        displayControl: { include: included('displayControl'), condition: indicator('displayControl.condition', included('displayControl')) },
        clear: { include: included('clear'), condition: indicator('clear.condition', included('clear'), true) },
        initialize: {
            include: included('initialize'),
            condition: indicator('initialize.condition', included('initialize')),
            type: oneOf('initialize.type', SUBFILE_INITIALIZE_TYPES)
        },
        delete: { include: included('delete'), condition: indicator('delete.condition', included('delete'), true) },
        end: {
            include: included('end'),
            condition: indicator('end.condition', included('end'), true),
            type: oneOf('end.type', SUBFILE_END_TYPES)
        },
        drop: { include: included('drop'), condition: indicator('drop.condition', included('drop')), key: commandKey('drop.key', included('drop')) },
        fold: { include: included('fold'), condition: indicator('fold.condition', included('fold')), key: commandKey('fold.key', included('fold')) },
        recordNumber: {
            include: included('recordNumber'),
            // It can be one of the program's fields, so it isn't checked against those.
            field: fieldName('recordNumber.field', included('recordNumber'), undefined, new Set(allNames)),
            options: SUBFILE_RECORD_NUMBER_OPTIONS.find(options => options === text('recordNumber.options')) ?? (text('recordNumber.options') === NO_OPTIONS ? '' : DEFAULT_NEW_SUBFILE_SETTINGS.recordNumber.options)
        },
        programFields: text('programFields').split(/[\s,]+/).filter(Boolean).map(name => fieldName('programFields', true, name))
    };

    const changed = (...keys: string[]) => !asRead || keys.some(key => values[key] !== asRead[key]);
    if (settings.drop.include && settings.fold.include && settings.drop.key !== settings.fold.key
        && changed('drop.include', 'fold.include', 'drop.key', 'fold.key')) {
        errors['fold.key'] ??= `SFLDROP and SFLFOLD must use the same key (${settings.drop.key}).`;
    };

    if (newSubfileNeedsPaging(settings) && changed('drop.include', 'fold.include', 'size', 'page') && settings.size && settings.page && Number(settings.page) >= Number(settings.size)) {
        errors['page'] ??= 'With SFLDROP or SFLFOLD, the page must be smaller than the size.';
    };

    return Object.keys(errors).length > 0 ? { errors } : { settings };
};

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** What's different in the form of a subfile of the source. */
export interface ExistingSubfileForm {
    /** The rows that can't be changed, by the first part of their controls' keys, with the reason. */
    locked: Partial<Record<string, string>>;
    /** Html to go before the program's fields row, which there adds new ones. */
    beforeProgramFields: string;
};

/** The rows whose text is different for a subfile of the source. */
const EXISTING_ROWS: Record<string, Pick<FormRow, 'title' | 'description'>> = {
    size: { title: 'SFLSIZ, SFLPAG', description: 'Records in the subfile, and in each page' },
    programFields: { title: 'New fields', description: 'Hidden 4S 0 fields to add for the program, separated by commas' }
};

/** The form's rows. Each control carries its key in data-subfile, which the page's script reads. */
export function newSubfileFormHtml(settings: NewSubfileSettings, existing?: ExistingSubfileForm): string {
    const values = newSubfileFormValues(settings);
    return ROWS.map(eachRow => {
        const row = existing ? { ...eachRow, ...EXISTING_ROWS[eachRow.controls[0].key] } : eachRow;
        const reasonOf = (key: string) => existing?.locked[key.split('.')[0]];
        const reasons = [...new Set(row.controls.map(({ key }) => reasonOf(key)).filter(Boolean))];
        const before = existing && row.controls[0].key === 'programFields' ? existing.beforeProgramFields : '';
        const controls = row.controls.map(({ key, label, kind, options = [] }) => {
            const value = escapeHtml(String(values[key]));
            // A locked value can be longer than what can be typed there, as several indicators are.
            const lock = reasonOf(key) ? `data-locked disabled style="min-width: ${value.length + 1}ch"` : '';
            const listed = options.includes(String(values[key])) ? options : [value, ...options];
            const input = kind === 'select'
                ? `<select data-subfile="${key}" ${lock}>${listed.map(type => `<option ${type === values[key] ? 'selected' : ''}>${type}</option>`).join('')}</select>`
                : `<input type="text" class="${kind}" data-subfile="${key}" value="${value}" ${lock} spellcheck="false" ${kind === 'indicator' ? 'maxlength="3"' : kind === 'key' || kind === 'number' ? 'maxlength="4"' : kind === 'name' ? 'maxlength="10"' : ''}>`;
            return `<label>${label} ${input}</label>`;
        }).join('\n');
        const checkbox = row.include
            ? `<input type="checkbox" data-subfile="${row.include}" ${reasons.length > 0 ? 'disabled' : ''} ${values[row.include] ? 'checked' : ''}>`
            : '<span class="no-check"></span>';
        return `${before}
<div class="subfile-row">
    <label class="keyword">${checkbox}<span><span class="hex">${row.title}</span><br><small>${row.description}</small></span></label>
    <div class="controls">${controls}</div>
    ${reasons.length > 0 ? `<div class="locked">${reasons.join(' ')}</div>` : ''}
    <div class="error" hidden></div>
</div>`;
    }).join('');
};

/** The form's styles, for the <style> of the page that shows it. */
export const SUBFILE_FORM_STYLES = `    .subfile-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        padding: 6px 0;
        font-size: 12px;
    }
    .subfile-row .keyword {
        flex: 1 1 200px;
        display: flex;
        align-items: flex-start;
        gap: 6px;
    }
    .subfile-row small {
        opacity: 0.7;
    }
    .subfile-row .no-check {
        flex: none;
        width: 21px;
    }
    .subfile-row .controls {
        margin-left: auto;
        display: flex;
        flex-wrap: wrap;
        gap: 4px 12px;
    }
    .subfile-row input[type="text"], .subfile-row select {
        background: var(--vscode-input-background, #3c3c3c);
        color: var(--vscode-input-foreground, inherit);
        border: 1px solid var(--vscode-input-border, #555555);
        border-radius: 2px;
        padding: 2px 4px;
        font-family: var(--vscode-editor-font-family, monospace);
        font-size: 12px;
        text-transform: uppercase;
    }
    .subfile-row input.indicator { width: 4ch; }
    .subfile-row input.key, .subfile-row input.number { width: 5ch; }
    .subfile-row input.name { width: 11ch; }
    .subfile-row input.names { width: 24ch; }
    .subfile-row :disabled { opacity: 0.4; }
    .subfile-row input.invalid { border-color: var(--vscode-inputValidation-errorBorder, #be1100); }
    .error {
        font-size: 12px;
        color: var(--vscode-errorForeground, #f48771);
    }
    .subfile-row .locked { flex-basis: 100%; padding-left: 27px; opacity: 0.8; font-style: italic; }
    .subfile-row .error { flex-basis: 100%; }`;

/** What the form's page needs to work with it: its controls, their values, and showing what's wrong with them. */
export const SUBFILE_FORM_SCRIPT = `    const subfileControls = [...document.querySelectorAll('[data-subfile]')];
    const subfileValue = control => control.type === 'checkbox' ? control.checked : control.value;

    // The controls of an unchecked keyword are disabled: it isn't written.
    function updateSubfileRows() {
        document.querySelectorAll('.subfile-row').forEach(row => {
            const checkbox = row.querySelector('input[type="checkbox"]');
            row.querySelectorAll('.controls [data-subfile]').forEach(control => {
                control.disabled = 'locked' in control.dataset || (!!checkbox && !checkbox.checked);
            });
        });
    }
    updateSubfileRows();

    const subfileFormValues = () => Object.fromEntries(subfileControls.map(control => [control.dataset.subfile, subfileValue(control)]));

    // Marks the wrong controls, and says why below each row.
    function showSubfileErrors(errors) {
        subfileControls.forEach(control => control.classList.toggle('invalid', control.dataset.subfile in errors));
        document.querySelectorAll('.subfile-row').forEach(row => {
            const invalid = row.querySelector('.invalid');
            const error = row.querySelector('.error');
            error.textContent = invalid ? errors[invalid.dataset.subfile] : '';
            error.hidden = !invalid;
        });
    }`;
