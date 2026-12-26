/*
    Christian Larsen, 2026
    "Display file DDS edit"
    webview/dspf-edit.new-subfile-form.ts
*/

import { parseIndicatorInput } from '../dspf-edit.commands/dspf-edit.add-indicators';
import { validateFieldNameFormat } from '../dspf-edit.commands/dspf-edit.edit-field';
import { DEFAULT_NEW_SUBFILE_SETTINGS, NewSubfileSettings, SUBFILE_END_TYPES, newSubfileNeedsPaging } from '../dspf-edit.utils/dspf-edit.new-subfile-settings';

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
    controls: { key: string; label: string; kind: 'indicator' | 'name' | 'names' | 'endType' | 'key' | 'number' }[];
};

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
        title: 'SFLEND', description: 'Tells whether there are more records. Needs an indicator', include: 'end.include',
        controls: [
            { key: 'end.type', label: 'Type', kind: 'endType' },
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
        'end.include': settings.end.include,
        'end.condition': settings.end.condition,
        'end.type': settings.end.type,
        'drop.include': settings.drop.include,
        'drop.condition': settings.drop.condition,
        'drop.key': settings.drop.key,
        'fold.include': settings.fold.include,
        'fold.condition': settings.fold.condition,
        'fold.key': settings.fold.key,
        'programFields': settings.programFields.join(', ')
    };
};

/**
 * Reads the form into settings, checking what wouldn't compile: indicators, field names, and the
 * same field defined twice. What's wrong in an unchecked row doesn't count, as it isn't written: it
 * goes back to its default value.
 */
export function readNewSubfileForm(values: NewSubfileFormValues): NewSubfileFormResult {
    const errors: Record<string, string> = {};
    const defaults = newSubfileFormValues(DEFAULT_NEW_SUBFILE_SETTINGS);
    const text = (key: string) => String(values[key] ?? '').trim().toUpperCase();
    const usedNames = new Set<string>();

    const indicator = (key: string, included: boolean, required: boolean = false): string => {
        const typed = text(key);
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

    const fieldName = (key: string, included: boolean, name: string = text(key)): string => {
        const error = validateFieldNameFormat(name)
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
        if (typed === '' || (/^\d{1,4}$/.test(typed) && Number(typed) > 0)) {
            return typed && String(Number(typed));
        };
        errors[key] = 'Type a number from 1 to 9999, or leave it blank.';
        return '';
    };

    const commandKey = (key: string, included: boolean): string => {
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
    const endType = text('end.type');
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
        end: {
            include: included('end'),
            condition: indicator('end.condition', included('end'), true),
            type: SUBFILE_END_TYPES.includes(endType) ? endType : DEFAULT_NEW_SUBFILE_SETTINGS.end.type
        },
        drop: { include: included('drop'), condition: indicator('drop.condition', included('drop')), key: commandKey('drop.key', included('drop')) },
        fold: { include: included('fold'), condition: indicator('fold.condition', included('fold')), key: commandKey('fold.key', included('fold')) },
        programFields: text('programFields').split(/[\s,]+/).filter(Boolean).map(name => fieldName('programFields', true, name))
    };

    if (settings.drop.include && settings.fold.include && settings.drop.key !== settings.fold.key) {
        errors['fold.key'] ??= `SFLDROP and SFLFOLD must use the same key (${settings.drop.key}).`;
    };

    if (newSubfileNeedsPaging(settings) && settings.size && settings.page && Number(settings.page) >= Number(settings.size)) {
        errors['page'] ??= 'With SFLDROP or SFLFOLD, the page must be smaller than the size.';
    };

    return Object.keys(errors).length > 0 ? { errors } : { settings };
};

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The form's rows. Each control carries its key in data-subfile, which the page's script reads. */
export function newSubfileFormHtml(settings: NewSubfileSettings): string {
    const values = newSubfileFormValues(settings);
    return ROWS.map(row => {
        const controls = row.controls.map(({ key, label, kind }) => {
            const value = escapeHtml(String(values[key]));
            const input = kind === 'endType'
                ? `<select data-subfile="${key}">${SUBFILE_END_TYPES.map(type => `<option ${type === values[key] ? 'selected' : ''}>${type}</option>`).join('')}</select>`
                : `<input type="text" class="${kind}" data-subfile="${key}" value="${value}" spellcheck="false" ${kind === 'indicator' ? 'maxlength="3"' : kind === 'key' || kind === 'number' ? 'maxlength="4"' : kind === 'name' ? 'maxlength="10"' : ''}>`;
            return `<label>${label} ${input}</label>`;
        }).join('\n');
        const checkbox = row.include
            ? `<input type="checkbox" data-subfile="${row.include}" ${values[row.include] ? 'checked' : ''}>`
            : '<span class="no-check"></span>';
        return `
<div class="subfile-row">
    <label class="keyword">${checkbox}<span><span class="hex">${row.title}</span><br><small>${row.description}</small></span></label>
    <div class="controls">${controls}</div>
    <div class="error" hidden></div>
</div>`;
    }).join('');
};
