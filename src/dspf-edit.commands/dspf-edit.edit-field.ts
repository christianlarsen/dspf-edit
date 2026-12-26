/*
    Christian Larsen, 2025
    "Display file DDS edit"
    dspf-edit.edit-field.ts
*/

import * as vscode from 'vscode';
import { collectNewChoices, buildSelectionFieldLines, insertControlFields } from './dspf-edit.selection-field';
import { DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { fieldsPerRecords, AttributeWithIndicators, attributesFileLevel, FieldInfo, findRecord, getPositionBounds, fieldExistsInRecord, DdsField, DdsRecord } from '../dspf-edit.model/dspf-edit.model';
import { RefKeywordTarget, parseRefKeyword } from '../dspf-edit.ibmi/dspf-edit.ibmi-integration';
import { checkForEditorAndDocument } from '../dspf-edit.utils/dspf-edit.document';
import { replaceKeywordTextInLines, findRecordEndInsertionPoint } from '../dspf-edit.utils/dspf-edit.source-lines';
import { DDS_COL, replaceAt, formatPositionNumber, KEYWORD_LINE_PREFIX, getNameArea, getRowArea, getColArea } from '../dspf-edit.utils/dspf-edit.dds-line';
import { removeWholeKeyword, reparseElement } from './dspf-edit.conditioned-keywords';
import { validateNumericRange } from '../dspf-edit.utils/dspf-edit.input-validation';
import { renameFieldInKeywords } from '../dspf-edit.utils/dspf-edit.field-references';
import { insertHiddenField, usageOfLine } from './dspf-edit.hidden-fields';

/**
 * Interface defining the structure of a field's size properties
 */
interface FieldSize {
    length: number;
    decimals: number | undefined;
};

/**
 * Interface for field validation results
 */
interface ValidationResult {
    isValid: boolean;
    errorMessage?: string;
};

/**
 * Interface for field position on screen
 */
export interface FieldPosition {
    row: number;
    column: number;
};

/**
 * Interface for field usage specification
 */
interface FieldUsage {
    type: 'I' | 'O' | 'B' | 'H' | 'M' | 'P';
    description: string;
};

/**
 * Available field usage types for DDS (position 38)
 */
const FIELD_USAGE_TYPES = {
    'I': { label: 'Input only', description: 'Field passes data from display to program' },
    'O': { label: 'Output only', description: 'Field passes data from program to display' },
    'B': { label: 'Both (Input/Output)', description: 'Field can pass data in both directions' },
    'H': { label: 'Hidden', description: 'Field exists but is not displayed' },
    'M': { label: 'Message', description: 'Special output field for messages' },
    'P': { label: 'Program-to-system', description: 'Special field for program-system communication' }
} as const;

/**
 * Interface for field reference information
 */
interface FieldReference {
    library: string;
    /** Undefined when the field takes its definition from the file-level REF() instead. */
    file?: string;
    field: string;
    /** Record format the field is qualified with (record-format-name/field-name), disambiguating
     * a field name that exists in more than one format of the referenced file. */
    recordFormat?: string;
};

/** Where a referenced field takes its definition from, as picked in the quick kind picker. */
type ReferenceSource = 'ref' | 'file' | 'src';

/** The quick kind picker's result: a common kind+usage combo, a referenced field, or the full flow. */
type QuickFieldKind = { isNumeric: boolean; usage: FieldUsage } | { referenced: ReferenceSource } | { selection: 'single' | 'multiple' } | 'advanced';

/**
 * Interface for field type configuration
 */
interface FieldTypeConfig {
    type: string;
    size: FieldSize;
};

/**
 * Complete new field configuration
 */
interface NewFieldConfig {
    name: string;
    position: FieldPosition;
    usage: FieldUsage;
    isReferenced: boolean;
    reference?: FieldReference;
    typeConfig?: FieldTypeConfig;
};

/**
 * Interface for existing element information (fields and constants)
 */
interface ExistingElementInfo {
    name: string;
    text: string;
    row: number;
    column: number;
    width: number;
    lineIndex: number;
    type: 'field' | 'constant';
};

/**
 * Available field types for DDS based on IBM official documentation
 * Updated with correct length requirements based on IBM System i Programming DDS manual
 */
const FIELD_TYPES = {
    // Character data types - require length
    'A': { label: 'A - Alphanumeric shift', hasLength: true, hasDecimals: false, description: 'Character field with alphanumeric shift', keyboardShift: 'A' },
    'X': { label: 'X - Alphabetic only', hasLength: true, hasDecimals: false, description: 'Character field, only A-Z, comma, period, dash, space', keyboardShift: 'X' },
    'M': { label: 'M - Numeric only character', hasLength: true, hasDecimals: false, description: 'Character field allowing only digits and numeric symbols', keyboardShift: 'M' },
    
    // Numeric data types - require length
    'Y': { label: 'Y - Numeric only', hasLength: true, hasDecimals: true, description: 'Numeric field with editing support', keyboardShift: 'Y' },
    'S': { label: 'S - Signed numeric', hasLength: true, hasDecimals: true, description: 'Numeric field, digits 0-9 only, no editing', keyboardShift: 'S' },
    'N': { label: 'N - Numeric shift', hasLength: true, hasDecimals: true, description: 'Numeric field with numeric shift', keyboardShift: 'N' },
    'D': { label: 'D - Digits only', hasLength: true, hasDecimals: false, description: 'Character/numeric field, digits 0-9 only', keyboardShift: 'D' },
    'F': { label: 'F - Floating point', hasLength: true, hasDecimals: true, description: 'Floating point numeric field', keyboardShift: 'F' },
    
    // Fixed-length data types - NO length required (system defined)
    'L': { label: 'L - Date', hasLength: false, hasDecimals: false, description: 'Date field (length determined by DATFMT)', keyboardShift: 'L' },
    'T': { label: 'T - Time', hasLength: false, hasDecimals: false, description: 'Time field (length=8)', keyboardShift: 'T' },
    'Z': { label: 'Z - Timestamp', hasLength: false, hasDecimals: false, description: 'Timestamp field (length=26)', keyboardShift: 'Z' },
    
    // Special types - require length
    'I': { label: 'I - Inhibit keyboard entry', hasLength: true, hasDecimals: false, description: 'Field that does not accept keyboard input', keyboardShift: 'I' },
    'W': { label: 'W - Katakana', hasLength: true, hasDecimals: false, description: 'Katakana keyboard shift (Japan only)', keyboardShift: 'W' }
} as const;

/**
 * The quick "Add Field" flow's kind+usage combos — mirrors what STRSDA's own shorthand
 * (+B/+O/+I for alphanumeric, +9/+6/+3 for numeric) actually generates, as a single pick instead
 * of a typed code: blank type for alphanumeric, 'Y' keyboard shift for numeric. Hidden fields
 * follow as their own pair, written the way STRSDA writes them (e.g. "10A  H", "4S 0H").
 */
const QUICK_FIELD_KINDS: { label: string; isNumeric: boolean; usage: 'O' | 'B' | 'I' | 'H' }[] = [
    { label: 'Alphanumeric — Output', isNumeric: false, usage: 'O' },
    { label: 'Alphanumeric — Input/Output', isNumeric: false, usage: 'B' },
    { label: 'Alphanumeric — Input', isNumeric: false, usage: 'I' },
    { label: 'Numeric — Output', isNumeric: true, usage: 'O' },
    { label: 'Numeric — Input/Output', isNumeric: true, usage: 'B' },
    { label: 'Numeric — Input', isNumeric: true, usage: 'I' },
    { label: 'Alphanumeric — Hidden', isNumeric: false, usage: 'H' },
    { label: 'Numeric — Hidden', isNumeric: true, usage: 'H' }
];

/** Maximum length of a numeric (zoned decimal) field, per the DDS reference. */
const MAX_NUMERIC_LENGTH = 63;

/**
 * Constants for field editing operations
 */
const FIELD_CONSTANTS = {
    MAX_NAME_LENGTH: 10,
    NUMERIC_TYPES: ['Y', 'P', 'S', 'Z'] as const
} as const;

/**
 * Registers both field editing and adding commands for the VS Code extension
 * 
 * @param context - The VS Code extension context for registering commands and subscriptions
 */
export function registerFieldCommands(context: vscode.ExtensionContext): void {
    // Register edit field command
    const editDisposable = vscode.commands.registerCommand(
        "dspf-edit.edit-field", 
        handleEditFieldCommand
    );
    
    // Register add field command
    const addDisposable = vscode.commands.registerCommand(
        "dspf-edit.add-field", 
        handleAddFieldCommand
    );
    
    // Add both commands to the extension's disposables for proper cleanup
    context.subscriptions.push(editDisposable, addDisposable);
};

/**
 * Legacy function for backward compatibility
 */
export function editField(context: vscode.ExtensionContext): void {
    registerFieldCommands(context);
};

// EDIT FIELD FUNCTIONALITY 

/** One row of the "Edit Field" menu: what can be changed, and its current value. */
type EditFieldProperty = 'name' | 'kind' | 'size' | 'usage';

/** What one change asks for: the field's name, kind, size and usage once it's applied. */
export interface FieldEditTarget {
    name: string;
    isNumeric: boolean;
    size: FieldSize;
    usage?: EditableUsage;
};

/**
 * Main command handler for editing DDS fields: a menu listing the field's name, kind, size and
 * usage with their current values. Picking one asks only for that, applies it at once, and the
 * menu comes back with the values refreshed, until it's closed with Escape.
 * 
 * @param node - The selected DDS node from the tree view
 */
async function handleEditFieldCommand(node: DdsNode): Promise<void> {
    try {
        // Check for editor and document
        const { editor, document } = checkForEditorAndDocument();
        if (!document || !editor) {
            return;
        };

        // Validate the selected node
        const validationResult = validateNodeForEdit(node);
        if (!validationResult.isValid) {
            vscode.window.showWarningMessage(validationResult.errorMessage!);
            return;
        };

        // validateNodeForEdit made sure it is a field
        let element = node.ddsElement as DdsField;
        let focus: EditFieldProperty | undefined;

        while (true) {
            const property = await showEditFieldMenu(element, focus);
            if (!property) {
                return;
            };
            focus = property;

            const target = await collectFieldEditTarget(element, property);
            if (target && await applyFieldEdit(editor, element, target)) {
                await vscode.commands.executeCommand('cursorRight');
                await vscode.commands.executeCommand('cursorLeft');
            };

            const reparsed = reparseElement(editor, element);
            if (!reparsed) {
                return;
            };
            element = reparsed;
        };

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        vscode.window.showErrorMessage(`Failed to edit field: ${errorMessage}`);
        console.error('Error in editField command:', error);
    };
};

/** The field's size as the menu and the size prompt show it: 10, or 7,2. */
function sizeText(length: number, decimals?: number): string {
    return decimals && decimals > 0 ? `${length},${decimals}` : `${length}`;
};

/**
 * Shows the "Edit Field" menu and resolves to the property picked, or undefined when closed.
 * Usage is only listed for an output, input or input/output field.
 * @param focus - The row to start on: the one changed last
 */
function showEditFieldMenu(element: DdsField, focus: EditFieldProperty | undefined): Promise<EditFieldProperty | undefined> {
    const usage = editableUsageOf(element);
    const items: (vscode.QuickPickItem & { property: EditFieldProperty })[] = [
        { property: 'name', label: '$(edit) Name', description: element.name },
        { property: 'kind', label: '$(symbol-type-parameter) Kind', description: isNumericFieldForEdit(element) ? 'Numeric' : 'Alphanumeric' },
        { property: 'size', label: '$(symbol-ruler) Size', description: sizeText(element.length ?? 0, element.decimals) },
        ...(usage ? [{ property: 'usage' as EditFieldProperty, label: '$(arrow-swap) Usage', description: USAGE_LABELS[usage] }] : [])
    ];

    return new Promise(resolve => {
        const quickPick = vscode.window.createQuickPick<typeof items[number]>();
        quickPick.items = items;
        const focused = items.find(item => item.property === focus);
        if (focused) {
            quickPick.activeItems = [focused];
        };
        quickPick.title = `Edit field ${element.name}`;
        quickPick.placeholder = 'Select what to change — Escape to close';
        quickPick.ignoreFocusOut = true;

        let settled = false;
        const finish = (result: EditFieldProperty | undefined) => {
            if (settled) {
                return;
            };
            settled = true;
            resolve(result);
            quickPick.hide();
        };
        quickPick.onDidAccept(() => finish(quickPick.selectedItems[0]?.property));
        quickPick.onDidHide(() => {
            finish(undefined);
            quickPick.dispose();
        });
        quickPick.show();
    });
};

/**
 * Asks for the one property picked in the menu, keeping the rest as they are.
 * Switching kind keeps the length (a numeric field gets no decimals, and only asks for the size
 * when the length is more than a numeric field can have).
 * @returns The field once changed, or undefined when cancelled or left as it was
 */
async function collectFieldEditTarget(element: DdsField, property: EditFieldProperty): Promise<FieldEditTarget | undefined> {
    const current: FieldEditTarget = {
        name: element.name,
        isNumeric: isNumericFieldForEdit(element),
        size: { length: element.length ?? 0, decimals: isNumericFieldForEdit(element) ? (element.decimals ?? 0) : undefined },
        usage: editableUsageOf(element)
    };

    switch (property) {
        case 'name': {
            const name = await promptForFieldName(element);
            return name && name !== current.name ? { ...current, name } : undefined;
        };
        case 'kind': {
            const isNumeric = await promptForFieldKind(current.isNumeric, current.name);
            if (isNumeric === undefined || isNumeric === current.isNumeric) {
                return undefined;
            };
            let size: FieldSize | undefined = { length: current.size.length, decimals: isNumeric ? 0 : undefined };
            if (isNumeric && size.length > MAX_NUMERIC_LENGTH) {
                size = await promptForFieldSize(element, current.name, true);
                if (!size) {
                    return undefined;
                };
            };
            return { ...current, isNumeric, size };
        };
        case 'size': {
            const size = await promptForFieldSize(element, current.name, current.isNumeric);
            if (!size || (size.length === current.size.length && (size.decimals ?? 0) === (current.size.decimals ?? 0))) {
                return undefined;
            };
            return { ...current, size };
        };
        case 'usage': {
            const usage = await promptForFieldUsage(element, current.usage!, current.name);
            return usage && usage !== current.usage ? { ...current, usage } : undefined;
        };
    };
};

/**
 * Writes the field's new name, kind, size and usage. Switching kind or usage can leave keywords
 * that no longer apply (EDTCDE/EDTWRD/EDTMSK need a numeric field, CHECK(LC)/LOWER a character
 * one; validity checks need an input-capable field, editing an output-capable one) — confirm
 * removing them before touching anything, so the field never ends up in an uncompilable
 * in-between state.
 * @returns True when the field was changed
 */
export async function applyFieldEdit(editor: vscode.TextEditor, element: DdsField, target: FieldEditTarget): Promise<boolean> {
    const kindChanged = target.isNumeric !== isNumericFieldForEdit(element);
    const usageChanged = target.usage !== editableUsageOf(element);

    const removals: KeywordRemoval[] = [
        ...(kindChanged ? findIncompatibleKeywords(element, target.isNumeric).map(attr => ({ attr })) : []),
        ...(usageChanged ? findUsageIncompatibleKeywords(element, target.usage!) : [])
    ];
    const removedKeywords = removals.map(removal => removal.replacement !== undefined
        ? `${removal.removedCodes!.join(' ')} from ${removal.attr.value}` : removal.attr.value);
    if (removals.length > 0) {
        const change = kindChanged ? `to ${target.isNumeric ? 'numeric' : 'alphanumeric'}` : `to ${USAGE_LABELS[target.usage!].toLowerCase()}`;
        const confirmation = await vscode.window.showWarningMessage(
            `Changing '${element.name}' ${change} requires removing: ${removedKeywords.join(', ')}. Remove them and continue?`,
            { modal: true },
            'Remove and Continue'
        );
        if (confirmation !== 'Remove and Continue') {
            return false;
        };
        if (!(await removeIncompatibleKeywords(editor, element, removals))) {
            return false;
        };
    };

    await applyFieldChanges(editor, element, target.name, target.size, kindChanged ? target.isNumeric : undefined, usageChanged ? target.usage : undefined);
    const renamedKeywords = await renameFieldInKeywords(editor, element.recordname, element.name, target.name);
    if (!renamedKeywords) {
        vscode.window.showWarningMessage(`Field '${element.name}' renamed to '${target.name}', but not in every keyword that uses it.`);
        return true;
    };

    const removalSummary = removedKeywords.length > 0 ? ` (removed ${removedKeywords.join(', ')})` : '';
    const summary = target.name !== element.name ? `renamed to '${target.name}'${renamedKeywords.length > 0 ? `, also in ${renamedKeywords.join(', ')}` : ''}`
        : kindChanged ? `now ${target.isNumeric ? 'numeric' : 'alphanumeric'}, size ${sizeText(target.size.length, target.size.decimals)}`
        : usageChanged ? `now ${USAGE_LABELS[target.usage!].toLowerCase()}`
        : `now size ${sizeText(target.size.length, target.size.decimals)}`;
    vscode.window.showInformationMessage(`Field '${element.name}' ${summary}${removalSummary}.`);

    if (usageChanged && target.usage !== 'I' && hasKeyword(element, /^DFT\(/i) && !hasKeyword(element, /^OVRDTA\b/i)) {
        vscode.window.showWarningMessage(
            `'${target.name}' has a default value (DFT): on an output-capable field it also needs OVRDTA on the field and PUTOVR on the record.`
        );
    };
    return true;
};

// ADD FIELD FUNCTIONALITY

/**
 * Main command handler for adding new DDS fields
 * 
 * @param node - The selected DDS node from the tree view
 */
async function handleAddFieldCommand(node: DdsNode): Promise<void> {
    try {
        // Check for editor and document
        const { editor, document } = checkForEditorAndDocument();
        if (!document || !editor) {
            return;
        };

        // Validate the selected node
        const validationResult = validateNodeForAdd(node);
        if (!validationResult.isValid) {
            vscode.window.showWarningMessage(validationResult.errorMessage!);
            return;
        };

        // validateNodeForAdd made sure it is a record
        const element = node.ddsElement as DdsRecord;

        // Collect complete field configuration (the quick kind+usage+size flow, or the full
        // usage/referenced/type flow behind its "More options..." entry)
        const fieldResult = await collectNewFieldConfiguration(editor, element);
        if (!fieldResult) {
            return; // User cancelled
        };

        // Insert the new field into the document (and a multiple-choice field's control fields)
        await insertNewField(editor, element, fieldResult.line);
        if (fieldResult.controlFieldLines && 'name' in element && !(await insertControlFields(editor, element.name, fieldResult.controlFieldLines))) {
            return;
        };

        // Show success message
        if ('name' in element) {
            vscode.window.showInformationMessage(
                `Field '${fieldResult.name}' successfully added to record '${element.name}'.`
            );
        };

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        vscode.window.showErrorMessage(`Failed to add field: ${errorMessage}`);
        console.error('Error in addField command:', error);
    };
};

/**
 * Adds a new field to a record at an already-known screen position (used by the preview panel's
 * "+ Field" placement mode, where the position comes from a canvas click instead of the
 * absolute/relative positioning sub-flow). Collects the same name + quick kind/usage/size (or, via
 * "More options...", the full usage/referenced/type flow) as the tree's "Add field" command, just
 * skipping the position-picking step.
 * @param recordName - Name of the record to add the field to
 * @param position - Row/column already determined (e.g. by a preview click); ignored for usage
 * types that don't have a screen position (Hidden, Message, Program-to-system)
 */
export async function addFieldAtPosition(recordName: string, position: FieldPosition): Promise<void> {
    try {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const recordElement = { name: recordName };

        const fieldName = await promptForNewFieldName(recordElement);
        if (!fieldName) {
            return;
        };

        const quickKind = await collectQuickFieldKind(fieldName, recordName);
        if (quickKind === null) {
            return;
        };

        let newFieldLine: string;
        let controlFieldLines: string[] = [];

        if (quickKind !== 'advanced' && 'selection' in quickKind) {
            const texts = await collectNewChoices(fieldName);
            if (!texts) {
                return;
            };
            ({ line: newFieldLine, controlFieldLines } = selectionFieldSource(fieldName, quickKind.selection === 'multiple', texts, position, recordName));
        } else if (quickKind !== 'advanced' && !('referenced' in quickKind)) {
            const size = await collectQuickFieldSize(fieldName, quickKind.isNumeric);
            if (!size) {
                return;
            };

            newFieldLine = generateQuickFieldLines(fieldName, quickKind.isNumeric, quickKind.usage, size, position);
        } else {
            const advanced = quickKind === 'advanced'
                ? await collectAdvancedFieldDefinition(fieldName, recordName)
                : await collectReferencedFieldDefinition(fieldName, quickKind.referenced, recordName);
            if (!advanced) {
                return;
            };

            // These usage types don't have screen positions, same as the tree command's own flow.
            const finalPosition: FieldPosition = (advanced.usage.type === 'H' || advanced.usage.type === 'M' || advanced.usage.type === 'P')
                ? { row: 0, column: 0 }
                : position;

            newFieldLine = generateNewFieldLine({
                name: fieldName,
                position: finalPosition,
                usage: advanced.usage,
                isReferenced: advanced.isReferenced,
                reference: advanced.reference,
                typeConfig: advanced.typeConfig
            });
        };

        await insertNewField(editor, recordElement, newFieldLine);
        if (!(await insertControlFields(editor, recordName, controlFieldLines))) {
            return;
        };

        vscode.window.showInformationMessage(`Field '${fieldName}' successfully added to record '${recordName}'.`);

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        vscode.window.showErrorMessage(`Failed to add field: ${errorMessage}`);
        console.error('Error in addFieldAtPosition:', error);
    };
};

/**
 * Shows the quick "Add Field" kind picker: the six common kind+usage combos (mirroring what
 * STRSDA's own +B/+O/+I/+9/+6/+3 shorthand generates), hidden alphanumeric/numeric, a referenced field (position 29 `R`) by
 * where it takes its definition from — the file-level REF() file (only offered when the file has
 * one), another database file, or a field earlier in this source (*SRC, only offered when there is
 * one) — plus a "More options..." entry that opens the full usage/type flow for anything else
 * (Message/Program-to-system usage, or a data type other than plain alphanumeric/numeric).
 * @param fieldName - The field's name, shown in the picker's title
 * @param recordName - The record the field is added to, for the *SRC entry
 */
async function collectQuickFieldKind(fieldName: string, recordName: string): Promise<QuickFieldKind | null> {
    type KindPick = vscode.QuickPickItem & { index?: number; advanced?: boolean; referenced?: ReferenceSource; selection?: 'single' | 'multiple' };

    const fileLevelRef = getFileLevelRef();
    const referencedItems: KindPick[] = [
        ...(fileLevelRef ? [{
            label: '$(references) Referenced from REF file',
            description: formatRefFile(fileLevelRef),
            referenced: 'ref' as const
        }] : []),
        {
            label: '$(references) Referenced from another file',
            description: 'REFFLD(field library/file)',
            referenced: 'file'
        },
        ...(getSourceFieldCandidates(recordName).length > 0 ? [{
            label: '$(references) Referenced from this source',
            description: 'REFFLD(field *SRC)',
            referenced: 'src' as const
        }] : [])
    ];

    const quickItems: KindPick[] = QUICK_FIELD_KINDS.map((kind, index) => ({
        label: kind.label,
        description: kind.usage === 'H' ? 'Not displayed, no position' : undefined,
        index
    }));
    const items: KindPick[] = [
        ...quickItems.slice(0, 3),
        { label: '', kind: vscode.QuickPickItemKind.Separator },
        ...quickItems.slice(3, 6),
        { label: 'Hidden', kind: vscode.QuickPickItemKind.Separator },
        ...quickItems.slice(6),
        { label: 'Selection', kind: vscode.QuickPickItemKind.Separator },
        { label: '$(circle-large-outline) Single choice — radio buttons', description: '2Y 0 SNGCHCFLD, with its choices', selection: 'single' },
        { label: '$(check) Multiple choice — check boxes', description: '2Y 0 MLTCHCFLD, with its choices', selection: 'multiple' },
        { label: 'Referenced', kind: vscode.QuickPickItemKind.Separator },
        ...referencedItems,
        { label: '', kind: vscode.QuickPickItemKind.Separator },
        {
            label: 'More options...',
            description: 'Message/Program-to-system usage, or another data type (date, time, ...)',
            advanced: true
        }
    ];

    const selection = await vscode.window.showQuickPick(items, {
        title: `Add field '${fieldName}' — Kind`,
        placeHolder: 'Select the field kind, or "More options..." for the full flow',
        ignoreFocusOut: true
    });

    if (!selection) {
        return null;
    };
    if (selection.advanced) {
        return 'advanced';
    };
    if (selection.referenced) {
        return { referenced: selection.referenced };
    };
    if (selection.selection) {
        return { selection: selection.selection };
    };
    if (typeof selection.index !== 'number') {
        return null;
    };

    const kind = QUICK_FIELD_KINDS[selection.index];
    return {
        isNumeric: kind.isNumeric,
        usage: { type: kind.usage, description: FIELD_USAGE_TYPES[kind.usage].description }
    };
};

/**
 * Collects the size for the quick "Add Field" flow: just a length for an alphanumeric field, or
 * N/N,D (total digits/decimal places) for a numeric one — reusing the same size format and
 * validation as the full flow's own numeric size prompt.
 * @param fieldName - The field's name, shown in the prompt's title
 * @param isNumeric - Whether the chosen kind was numeric
 */
async function collectQuickFieldSize(fieldName: string, isNumeric: boolean): Promise<FieldSize | null> {
    if (isNumeric) {
        const sizeInput = await vscode.window.showInputBox({
            title: `Size for field '${fieldName}'`,
            prompt: "Enter size as: N (for integer) or N,D (for decimal where N=total digits, D=decimal places)",
            placeHolder: "10,2",
            validateInput: validateNumericFieldSize
        });
        if (!sizeInput) {
            return null;
        };
        return parseSize(sizeInput);
    };

    const lengthInput = await vscode.window.showInputBox({
        title: `Length for field '${fieldName}'`,
        prompt: "Enter field length (1-32766)",
        placeHolder: "10",
        validateInput: validateFieldLength
    });
    if (!lengthInput) {
        return null;
    };
    return { length: Number(lengthInput), decimals: 0 };
};

/**
 * Builds the DDS line for a field created via the quick kind+usage+size flow: the data type
 * column stays blank for alphanumeric (DDS's own default) and gets keyboard shift 'Y' for numeric —
 * exactly what STRSDA itself generates for +B/+O/+I and +9/+6/+3. A numeric field with decimals
 * also gets an auto-generated EDTWRD() appended right on the same line, so the decimal point
 * actually shows, matching STRSDA's own behavior instead of leaving the user to add it by hand.
 * @param name - The field's name
 * @param isNumeric - Whether the chosen kind was numeric
 * @param usage - The field's usage (O/B/I)
 * @param size - The field's length and (for numeric) decimal places
 * @param position - The field's screen row/column
 */
export function generateQuickFieldLines(name: string, isNumeric: boolean, usage: FieldUsage, size: FieldSize, position: FieldPosition): string {
    let line = ' '.repeat(80);
    line = replaceAt(line, DDS_COL.FORM_TYPE, 'A');
    line = replaceAt(line, DDS_COL.NAME_START, name.padEnd(10, ' '));
    line = replaceAt(line, DDS_COL.LENGTH_START, size.length.toString().padStart(5, ' '));

    if (usage.type === 'H') {
        // A hidden field has no keyboard shift to speak of: written the way STRSDA writes it,
        // 'A' for alphanumeric and 'S' (zoned decimal, decimals always explicit) for numeric,
        // with no position (not valid for a hidden field) and no edit word (never displayed).
        line = replaceAt(line, DDS_COL.DATA_TYPE, isNumeric ? 'S' : 'A');
        if (isNumeric) {
            line = replaceAt(line, DDS_COL.DECIMALS_START, (size.decimals ?? 0).toString().padStart(2, ' '));
        };
        line = replaceAt(line, DDS_COL.USAGE, 'H');
        return line.trimEnd();
    };

    if (isNumeric) {
        // Decimal positions (36-37) must always be written explicitly, even "0" — per the DDS
        // reference, leaving them blank makes the field CHARACTER type regardless of what's in
        // the type column, which is exactly what produced CPD7408 ("decimal positions or field
        // length not valid") for a numeric field with 0 decimal places. The keyboard shift the
        // system itself assigns is 'S' (signed numeric) unless an editing keyword is present
        // (added below as EDTWRD when there are decimals), in which case it's 'Y' (numeric
        // only) — same S/Y pairing STRSDA itself generates.
        const decimals = size.decimals ?? 0;
        line = replaceAt(line, DDS_COL.DATA_TYPE, decimals ? 'Y' : 'S');
        line = replaceAt(line, DDS_COL.DECIMALS_START, decimals.toString().padStart(2, ' '));
    };

    if (usage.type !== 'O') {
        line = replaceAt(line, DDS_COL.USAGE, usage.type);
    };

    line = replaceAt(line, DDS_COL.ROW_START, formatPositionNumber(position.row));
    line = replaceAt(line, DDS_COL.COL_START, formatPositionNumber(position.column));

    if (isNumeric && size.decimals) {
        const mask = ' '.repeat(size.length - size.decimals) + '.' + ' '.repeat(size.decimals);
        line = replaceAt(line, DDS_COL.KEYWORD_START, `EDTWRD('${mask}')`);
    };

    return line.trimEnd();
};

/**
 * Collects a field's full definition via the original, exhaustive flow — usage including Hidden/
 * Message/Program-to-system, and the DDS field types valid for that usage — reached through the
 * quick kind picker's "More options..." entry. (A referenced field has entries of its own in that picker.)
 * Per the DDS reference, a message field (M) is always character, so only its length is asked.
 * @param fieldName - The field's name, shown in the various prompts' titles
 * @param recordName - The record the field is added to (a message field isn't valid in a subfile record)
 */
async function collectAdvancedFieldDefinition(fieldName: string, recordName: string): Promise<{
    usage: FieldUsage;
    isReferenced: boolean;
    reference?: FieldReference;
    typeConfig?: FieldTypeConfig;
} | null> {
    const usage = await collectFieldUsage(fieldName, isSubfileRecord(recordName));
    if (!usage) {
        return null;
    };

    if (usage.type === 'M') {
        const length = await promptForMessageFieldLength(fieldName);
        if (!length) {
            return null;
        };
        return { usage, isReferenced: false, typeConfig: { type: '', size: { length, decimals: 0 } } };
    };

    const typeConfig = await collectFieldTypeConfiguration(fieldName, usage.type);
    if (!typeConfig) {
        return null;
    };

    return { usage, isReferenced: false, typeConfig };
};

/**
 * Collects a referenced field's definition: which field it references (from the source picked in
 * the quick kind picker), then its usage.
 * @param fieldName - The new field's name, the default referenced field name
 * @param source - Where the definition comes from: the REF() file, another file, or this source
 * @param recordName - The record the field is added to, for a *SRC reference
 */
async function collectReferencedFieldDefinition(fieldName: string, source: ReferenceSource, recordName: string): Promise<{
    usage: FieldUsage;
    isReferenced: boolean;
    reference?: FieldReference;
    typeConfig?: FieldTypeConfig;
} | null> {
    const reference = source === 'ref' ? await collectRefFileReference(fieldName)
        : source === 'src' ? await collectSourceFieldReference(fieldName, recordName)
        : await collectFieldReferenceFromFile(fieldName);
    if (!reference) {
        return null;
    };

    const usage = await collectFieldUsage(fieldName);
    if (!usage) {
        return null;
    };

    return { usage, isReferenced: true, reference };
};

/**
 * Collects complete configuration for a new field through user interaction, and returns the DDS
 * line ready to insert: the quick kind+usage+size flow in the common case, or (via its
 * "More options..." entry) the full usage/referenced-field/type flow for anything else.
 * @param recordElement - The record element where the field will be added
 * @returns The field's name (for the success message) and its generated source line, or null if cancelled
 */
async function collectNewFieldConfiguration(editor: vscode.TextEditor, recordElement: { name: string }): Promise<{ name: string; line: string; controlFieldLines?: string[] } | null> {
    const fieldName = await promptForNewFieldName(recordElement);
    if (!fieldName) {
        return null;
    };

    const quickKind = await collectQuickFieldKind(fieldName, recordElement.name);
    if (quickKind === null) {
        return null;
    };

    if (quickKind !== 'advanced' && 'selection' in quickKind) {
        const texts = await collectNewChoices(fieldName);
        if (!texts) {
            return null;
        };
        const position = await collectFieldPosition(editor, fieldName, recordElement, { length: 2, decimals: 0 });
        if (!position) {
            return null;
        };
        return { name: fieldName, ...selectionFieldSource(fieldName, quickKind.selection === 'multiple', texts, position, recordElement.name) };
    };

    if (quickKind !== 'advanced' && !('referenced' in quickKind)) {
        const size = await collectQuickFieldSize(fieldName, quickKind.isNumeric);
        if (!size) {
            return null;
        };

        // A hidden field has no position.
        const position = quickKind.usage.type === 'H'
            ? { row: 0, column: 0 }
            : await collectFieldPosition(editor, fieldName, recordElement, size);
        if (!position) {
            return null;
        };

        return { name: fieldName, line: generateQuickFieldLines(fieldName, quickKind.isNumeric, quickKind.usage, size, position) };
    };

    const advanced = quickKind === 'advanced'
        ? await collectAdvancedFieldDefinition(fieldName, recordElement.name)
        : await collectReferencedFieldDefinition(fieldName, quickKind.referenced, recordElement.name);
    if (!advanced) {
        return null;
    };

    // Hidden/Message/Program-to-system usage doesn't have a screen position.
    let position: FieldPosition;
    if (advanced.usage.type === 'H' || advanced.usage.type === 'M' || advanced.usage.type === 'P') {
        position = { row: 0, column: 0 };
    } else {
        const fieldPosition = await collectFieldPosition(editor, fieldName, recordElement, advanced.typeConfig?.size);
        if (!fieldPosition) {
            return null;
        };
        position = fieldPosition;
    };

    return {
        name: fieldName,
        line: generateNewFieldLine({
            name: fieldName,
            position,
            usage: advanced.usage,
            isReferenced: advanced.isReferenced,
            reference: advanced.reference,
            typeConfig: advanced.typeConfig
        })
    };
};

/**
 * Asks for a new hidden field: its name, then its kind — alphanumeric, numeric, referenced, or
 * another data type (date, time, ...). It has no position.
 * @param recordName - The record it is added to
 * @returns Its name and source line(s), or null if cancelled
 */
export async function collectNewHiddenField(recordName: string): Promise<{ name: string; line: string } | null> {
    const recordElement = { name: recordName };
    const fieldName = await promptForNewFieldName(recordElement, `Add hidden field to record '${recordName}'`);
    if (!fieldName) {
        return null;
    };

    type HiddenKindPick = vscode.QuickPickItem & { isNumeric?: boolean; referenced?: ReferenceSource; otherType?: boolean };
    const fileLevelRef = getFileLevelRef();
    const items: HiddenKindPick[] = [
        { label: 'Alphanumeric', description: 'A', isNumeric: false },
        { label: 'Numeric', description: 'S, zoned decimal', isNumeric: true },
        { label: 'Referenced', kind: vscode.QuickPickItemKind.Separator },
        ...(fileLevelRef ? [{ label: '$(references) Referenced from REF file', description: formatRefFile(fileLevelRef), referenced: 'ref' as const }] : []),
        { label: '$(references) Referenced from another file', description: 'REFFLD(field library/file)', referenced: 'file' },
        ...(getSourceFieldCandidates(recordName).length > 0
            ? [{ label: '$(references) Referenced from this source', description: 'REFFLD(field *SRC)', referenced: 'src' as const }]
            : []),
        { label: '', kind: vscode.QuickPickItemKind.Separator },
        { label: 'Another data type...', description: 'Date, time, timestamp, floating point, ...', otherType: true }
    ];
    const selection = await vscode.window.showQuickPick(items, {
        title: `Add hidden field '${fieldName}' — Kind`,
        placeHolder: 'Select the field kind',
        ignoreFocusOut: true
    });
    if (!selection) {
        return null;
    };

    const usage: FieldUsage = { type: 'H', description: FIELD_USAGE_TYPES['H'].description };
    const noPosition: FieldPosition = { row: 0, column: 0 };

    if (selection.referenced) {
        const reference = selection.referenced === 'ref' ? await collectRefFileReference(fieldName)
            : selection.referenced === 'src' ? await collectSourceFieldReference(fieldName, recordName)
            : await collectFieldReferenceFromFile(fieldName);
        if (!reference) {
            return null;
        };
        return { name: fieldName, line: generateNewFieldLine({ name: fieldName, position: noPosition, usage, isReferenced: true, reference }) };
    };

    if (selection.otherType) {
        const typeConfig = await collectFieldTypeConfiguration(fieldName, 'H');
        if (!typeConfig) {
            return null;
        };
        return { name: fieldName, line: generateNewFieldLine({ name: fieldName, position: noPosition, usage, isReferenced: false, typeConfig }) };
    };

    const isNumeric = selection.isNumeric === true;
    const size = await collectQuickFieldSize(fieldName, isNumeric);
    if (!size) {
        return null;
    };
    return { name: fieldName, line: generateQuickFieldLines(fieldName, isNumeric, usage, size, noPosition) };
};

/**
 * Prompts for new field name with validation against existing fields
 * @param title - The prompt's title, when not the plain "Add new field to record ..."
 */
async function promptForNewFieldName(recordElement: { name: string }, title?: string): Promise<string | undefined> {
    const newName = await vscode.window.showInputBox({
        title: title ?? `Add new field to record '${recordElement.name}'`,
        prompt: "Enter the field name (max 10 characters, no spaces, cannot start with number)",
        placeHolder: "NEWFIELD",
        validateInput: (value: string) => validateNewFieldName(value, recordElement)
    });

    return newName?.trim().toUpperCase();
};

/**
 * Validates new field name ensuring it doesn't exist in the record
 */
function validateNewFieldName(value: string, recordElement: { name: string }): string | null {
    const basicValidation = validateFieldNameFormat(value);
    if (basicValidation) {
        return basicValidation;
    };

    const trimmedValue = value.trim().toUpperCase();

    // Check if field already exists in the record
    if (fieldExistsInRecord(trimmedValue, recordElement.name)) {
        return `Field '${trimmedValue}' already exists in record '${recordElement.name}'.`;
    };

    return null;
};

/**
 * Collects field usage type (I/O/B/H/M/P)
 */
async function collectFieldUsage(fieldName: string, inSubfileRecord: boolean = false): Promise<FieldUsage | null> {
    // A message field isn't valid in a subfile record, per the DDS reference.
    const usageOptions = Object.entries(FIELD_USAGE_TYPES).filter(([key]) => !(key === 'M' && inSubfileRecord)).map(([key, config]) => ({
        label: `${key} - ${config.label}`,
        description: config.description,
        detail: key === 'O' ? 'Default if not specified' : '',
        value: key as 'I' | 'O' | 'B' | 'H' | 'M' | 'P'
    }));

    const selection = await vscode.window.showQuickPick(usageOptions, {
        title: `Field Usage for '${fieldName}'`,
        placeHolder: "Select how the field will be used",
        canPickMany: false,
        ignoreFocusOut: true
    });

    if (!selection) {
        return null;
    };

    return {
        type: selection.value,
        description: FIELD_USAGE_TYPES[selection.value].description
    };
};

/** The file-level REF() keyword's target, if the file has one. */
function getFileLevelRef(): RefKeywordTarget | undefined {
    const attr = attributesFileLevel.find(a => /^REF\(/i.test(a.value.trim()));
    return attr ? parseRefKeyword(attr.value) : undefined;
};

/** Formats a REF() target's file as [library/]file. */
function formatRefFile(ref: RefKeywordTarget): string {
    return ref.library ? `${ref.library}/${ref.file}` : ref.file;
};

/**
 * Collects a reference to a field of the file-level REF() file: only the referenced field's name
 * is asked for, since DDS takes the file (and library/record format) from REF().
 * @param fieldName - The new field's name, the default referenced field name
 */
async function collectRefFileReference(fieldName: string): Promise<FieldReference | null> {
    const fileLevelRef = getFileLevelRef();
    const refFile = fileLevelRef ? formatRefFile(fileLevelRef) : 'REF file';

    const referencedField = await vscode.window.showInputBox({
        title: `Reference for field '${fieldName}' in ${refFile}`,
        prompt: "Enter referenced field name (max 10 characters) — if it's the same as the field's own name, no REFFLD is needed",
        placeHolder: fieldName,
        value: fieldName,
        validateInput: (value) => validateFieldNameFormat(value)
    });
    if (!referencedField) {
        return null;
    };

    return {
        library: '',
        field: referencedField.trim().toUpperCase()
    };
};

/**
 * Fields a new field in the given record can reference with *SRC: per the DDS reference, the
 * referenced field must precede it, and a new field goes at the end of its record — so every field
 * of that record and of the records before it. Listed nearest first.
 * @param recordName - The record the new field is added to
 */
function getSourceFieldCandidates(recordName: string): { record: string; field: FieldInfo }[] {
    const recordIndex = fieldsPerRecords.findIndex(r => r.record === recordName);
    if (recordIndex < 0) {
        return [];
    };

    return fieldsPerRecords
        .slice(0, recordIndex + 1)
        .flatMap(record => record.fields.map(field => ({ record: record.record, field })))
        .reverse();
};

/**
 * Collects a reference to a field earlier in this same source (REFFLD(field *SRC)), picked from a
 * list. One in another record is qualified with its record format, so it can't be mistaken for a
 * field of the same name in the new field's own record.
 * @param fieldName - The new field's name, shown in the picker's title
 * @param recordName - The record the new field is added to
 */
async function collectSourceFieldReference(fieldName: string, recordName: string): Promise<FieldReference | null> {
    const describe = (field: FieldInfo) => field.referenced
        ? 'referenced'
        : `(${field.decimals !== undefined ? `${field.length},${field.decimals}` : field.length})${(field.type ?? '').trim()}`;

    const selection = await vscode.window.showQuickPick(
        getSourceFieldCandidates(recordName).map(({ record, field }) => ({
            label: field.name,
            description: `${record} · ${describe(field)}`,
            record,
            field
        })),
        {
            title: `Reference for field '${fieldName}' in this source (*SRC)`,
            placeHolder: 'Select the field to take the definition from',
            matchOnDescription: true,
            ignoreFocusOut: true
        }
    );
    if (!selection) {
        return null;
    };

    return {
        library: '',
        file: '*SRC',
        field: selection.field.name.toUpperCase(),
        recordFormat: selection.record === recordName ? undefined : selection.record.toUpperCase()
    };
};

/**
 * Collects a field's reference to a file of its own, written as REFFLD(field [library/]file).
 * @param fieldName - The new field's name, the default referenced field name
 */
async function collectFieldReferenceFromFile(fieldName: string): Promise<FieldReference | null> {
    // Get library name (optional — DDS uses the current library list, *LIBL, when omitted)
    const library = await vscode.window.showInputBox({
        title: `Reference for field '${fieldName}' - Step 1/4`,
        prompt: "Enter library name (max 10 characters), or leave empty to use the library list (*LIBL)",
        placeHolder: "LIBRARY (optional)",
        validateInput: (value) => validateLibraryFileName(value, "Library", false)
    });
    if (library === undefined) {
        return null;
    };

    // Get file name
    const file = await vscode.window.showInputBox({
        title: `Reference for field '${fieldName}' - Step 2/4`,
        prompt: "Enter file name (max 10 characters)",
        placeHolder: "FILE",
        validateInput: (value) => validateLibraryFileName(value, "File")
    });
    if (!file) {
        return null;
    };

    // Get referenced field name
    const referencedField = await vscode.window.showInputBox({
        title: `Reference for field '${fieldName}' - Step 3/4`,
        prompt: "Enter referenced field name (max 10 characters)",
        placeHolder: fieldName,
        value: fieldName,
        validateInput: (value) => validateFieldNameFormat(value)
    });
    if (!referencedField) {
        return null;
    };

    // Get the record format the field belongs to (optional) — needed only when the referenced
    // file has more than one record format containing a field with that name.
    const recordFormat = await vscode.window.showInputBox({
        title: `Reference for field '${fieldName}' - Step 4/4`,
        prompt: "Enter record format name (max 10 characters), or leave empty if the file has only one record format",
        placeHolder: "RECORD FORMAT (optional)",
        validateInput: (value) => value.trim() === '' ? null : validateFieldNameFormat(value)
    });
    if (recordFormat === undefined) {
        return null;
    };

    return {
        library: library.toUpperCase(),
        file: file.toUpperCase(),
        field: referencedField.trim().toUpperCase(),
        recordFormat: recordFormat.trim() === '' ? undefined : recordFormat.trim().toUpperCase()
    };
};

/**
 * Validates library and file names
 */
export function validateLibraryFileName(value: string, type: string, required: boolean = true): string | null {
    const trimmedValue = value.trim();

    if (trimmedValue === '') {
        return required ? `${type} name cannot be empty.` : null;
    };

    if (trimmedValue.length > 10) {
        return `${type} name must be 10 characters or fewer.`;
    };
    
    if (/\s/.test(trimmedValue)) {
        return `${type} name cannot contain spaces.`;
    };
    
    if (!/^[A-Za-z@#$][A-Za-z0-9@#$Ñ]*$/.test(trimmedValue)) {
        return `Invalid characters in ${type.toLowerCase()} name. Use letters, numbers, @, #, $, Ñ`;
    };
    
    return null;
};

/**
 * Collects field type configuration (type, size, decimals)
 * Updated to handle fixed-length fields correctly
 */
async function collectFieldTypeConfiguration(fieldName: string, usage: string): Promise<FieldTypeConfig | null> {
    // Get field type
    const fieldType = await promptForFieldType(fieldName, usage);
    if (!fieldType) {
        return null;
    };

    const typeConfig = FIELD_TYPES[fieldType as keyof typeof FIELD_TYPES];
    
    // Get field size based on type
    let fieldSize: FieldSize;
    
    if (typeConfig.hasLength) {
        // Field requires user-specified length
        const promptedSize = await promptForNewFieldSize(fieldName, fieldType);
        if (!promptedSize) {
            return null;
        };
        fieldSize = promptedSize;
    } else {
        // Fixed-length field - system determines length
        fieldSize = getSystemDefinedLength(fieldType);
    }

    return {
        type: fieldType,
        size: fieldSize
    };
};

/**
 * Gets system-defined lengths for fixed-length field types
 */
function getSystemDefinedLength(fieldType: string): FieldSize {
    switch (fieldType) {
        case 'L': // Date - length determined by DATFMT (default *ISO = 10)
            return { length: 10, decimals: 0 };
        case 'T': // Time - always length 8 
            return { length: 8, decimals: 0 };
        case 'Z': // Timestamp - always length 26
            return { length: 26, decimals: 0 };
        default:
            // This should not happen as we only call this for fixed-length types
            return { length: 10, decimals: 0 };
    }
};

/**
 * Asks for a message field's length. Per the DDS reference it should fit the message line: less than
 * 79 positions on a 24 x 80 display, or 131 on 27 x 132 — longer text is truncated.
 * @param fieldName - The field's name, shown in the prompt's title
 */
async function promptForMessageFieldLength(fieldName: string): Promise<number | null> {
    const lengthInput = await vscode.window.showInputBox({
        title: `Length for message field '${fieldName}'`,
        prompt: "Enter field length — a message field is always character, and should be under 79 (24 x 80) or 131 (27 x 132) to fit the message line",
        placeHolder: "78",
        validateInput: (value) => validateFieldLength(value)
    });
    return lengthInput ? Number(lengthInput) : null;
};

/** Whether a record is a subfile record (SFL keyword). */
function isSubfileRecord(recordName: string): boolean {
    return findRecord(recordName)?.attributes?.some(attr => attr.value.trim().toUpperCase() === 'SFL') ?? false;
};

/**
 * Data types not valid for a usage, per the DDS reference: a program-to-system field (P) is
 * numeric or alphanumeric only, so no date/time/timestamp.
 */
const TYPES_NOT_VALID_FOR_USAGE: Record<string, string[]> = {
    P: ['L', 'T', 'Z']
};

/**
 * Prompts user to select field type, among those valid for the field's usage
 * @param fieldName - The field's name, shown in the picker's title
 * @param usage - The field's usage (I/O/B/H/P)
 */
async function promptForFieldType(fieldName: string, usage: string): Promise<string | null> {
    const notValid = TYPES_NOT_VALID_FOR_USAGE[usage] ?? [];
    const typeOptions = Object.entries(FIELD_TYPES).filter(([key]) => !notValid.includes(key)).map(([key, config]) => ({
        label: key,
        description: config.label,
        detail: config.hasLength ? config.description : `${config.description} (Fixed length)`
    }));

    const selection = await vscode.window.showQuickPick(typeOptions, {
        title: `Field Type for '${fieldName}'`,
        placeHolder: "Select the field type",
        canPickMany: false,
        ignoreFocusOut: true
    });

    return selection?.label || null;
};

/**
 * Prompts for field size based on field type
 * Updated to only be called for variable-length fields
 */
async function promptForNewFieldSize(fieldName: string, fieldType: string): Promise<FieldSize | null> {
    const typeConfig = FIELD_TYPES[fieldType as keyof typeof FIELD_TYPES];
    
    if (typeConfig.hasDecimals) {
        // Numeric field - ask for total length and decimals
        const sizeInput = await vscode.window.showInputBox({
            title: `Size for ${typeConfig.label} field '${fieldName}'`,
            prompt: "Enter size as: N (for integer) or N,D (for decimal where N=total digits, D=decimal places)",
            placeHolder: "10,2",
            validateInput: validateNumericFieldSize
        });
        
        if (!sizeInput) {
            return null;
        };
        return parseSize(sizeInput);
    } else {
        // Non-numeric field - ask for length only
        const lengthInput = await vscode.window.showInputBox({
            title: `Length for ${typeConfig.label} field '${fieldName}'`,
            prompt: "Enter field length (1-32766)",
            placeHolder: "10",
            validateInput: (value) => validateFieldLength(value)
        });
        
        if (!lengthInput) {
            return null;
        };
        return { length: Number(lengthInput), decimals: 0 };
    };
};

/**
 * Validates field length for non-decimal types
 */
function validateFieldLength(value: string): string | null {
    const trimmedValue = value.trim();
    
    if (trimmedValue === '') {
        return "Field length is required.";
    };

    const length = Number(trimmedValue);
    if (isNaN(length)) {
        return "Field length must be a valid number.";
    };

    if (length <= 0) {
        return "Field length must be greater than 0.";
    };

    if (length > 32766) {
        return "Field length cannot exceed 32766.";
    };

    return null;
};

/**
 * Collects field position information with relative positioning options
 */
async function collectFieldPosition(editor: vscode.TextEditor, fieldName: string, recordElement: { name: string }, fieldSize?: FieldSize): Promise<FieldPosition | null> {
    // First ask if user wants relative or absolute positioning
    const positioningType = await vscode.window.showQuickPick(
        [
            { 
                label: "Absolute position", 
                description: "Enter specific row and column",
                value: "absolute" 
            },
            { 
                label: "Relative to existing element", 
                description: "Position above, below, or to the right of an existing field or constant",
                value: "relative" 
            }
        ],
        {
            title: `Choose positioning method for field '${fieldName}' in record ${recordElement.name}`,
            placeHolder: "Select how to position the new field"
        }
    );

    if (!positioningType) {
        return null;
    };

    if (positioningType.value === "relative") {
        return await getRelativeFieldPosition(editor, recordElement, fieldSize);
    } else {
        return await getAbsoluteFieldPosition(fieldName, recordElement.name);
    };
};

/**
 * Gets relative position information based on existing fields and constants
 */
async function getRelativeFieldPosition(editor: vscode.TextEditor, recordElement: { name: string }, fieldSize?: FieldSize): Promise<FieldPosition | null> {
    // Get existing elements (fields and constants) in this record
    const existingElements = await getExistingElementsInRecord(editor, recordElement.name);
    
    if (existingElements.length === 0) {
        vscode.window.showInformationMessage("No existing fields or constants found in this record. Using absolute positioning.");
        return await getAbsoluteFieldPosition("field", recordElement.name);
    };

    // Show elements for selection
    const selectedElement = await vscode.window.showQuickPick(
        existingElements.map(element => ({
            label: `${element.name} (${element.type})`,
            description: `Row: ${element.row}, Col: ${element.column}, Width: ${element.width}`,
            detail: `Line: ${element.lineIndex + 1} - "${element.text}"`,
            element: element
        })),
        {
            title: "Select reference element",
            placeHolder: "Choose the field or constant to position relative to"
        }
    );

    if (!selectedElement) {
        return null;
    };

    // Ask for relative position (above, below, or right)
    const relativePosition = await vscode.window.showQuickPick(
        [
            { 
                label: "Above", 
                description: "Position the new field above the selected element",
                value: "above" 
            },
            { 
                label: "Below", 
                description: "Position the new field below the selected element",
                value: "below" 
            },
            { 
                label: "To the right", 
                description: "Position the new field to the right of the selected element",
                value: "right" 
            }
        ],
        {
            title: "Relative position",
            placeHolder: "Where should the new field be positioned?"
        }
    );

    if (!relativePosition) {
        return null;
    };

    // Calculate the new position
    const referenceElement = selectedElement.element;
    let newRow: number;
    let newColumn: number;

    switch (relativePosition.value) {
        case "above":
            newRow = referenceElement.row - 1;
            newColumn = referenceElement.column;
            break;
        case "below":
            newRow = referenceElement.row + 1;
            newColumn = referenceElement.column;
            break;
        case "right":
            newRow = referenceElement.row;
            switch(referenceElement.type) {
                case 'constant' :
                    newColumn = referenceElement.column + (referenceElement.width - 2) + 1; // +1 for spacing
                    break;
                case 'field' :
                    newColumn = referenceElement.column + referenceElement.width + 1; // +1 for spacing
                    break;
            }
            break;
        default:
            return null;
    };

    // Validate the new position
    const { minRow, maxRows, maxCols } = getPositionBounds(recordElement.name);

    if (newRow < minRow || newRow > maxRows) {
        vscode.window.showErrorMessage(
            minRow > 1
                ? `Cannot position field at row ${newRow} — it's occupied by the subfile header. Row must be between ${minRow} and ${maxRows}.`
                : `Cannot position field at row ${newRow}. Row must be between 1 and ${maxRows}.`
        );
        return null;
    };

    if (newColumn < 1 || newColumn > maxCols) {
        vscode.window.showErrorMessage(`Cannot position field at column ${newColumn}. Column must be between 1 and ${maxCols}.`);
        return null;
    };

    // Check if the new field would fit within screen bounds
    if (fieldSize && newColumn + fieldSize.length - 1 > maxCols) {
        vscode.window.showErrorMessage(`Field would extend beyond screen width (column ${newColumn + fieldSize.length - 1}). Maximum column is ${maxCols}.`);
        return null;
    };

    return {
        row: newRow,
        column: newColumn
    };
};

/**
 * Gets absolute position information for a field
 * @param fieldName - The field's name, shown in the prompts' titles
 * @param recordName - The record the field is being added to, used to resolve window-aware bounds
 * (a window's own content rectangle) rather than the whole file's declared size
 */
async function getAbsoluteFieldPosition(fieldName: string, recordName: string): Promise<FieldPosition | null> {
    const { minRow, maxRows, maxCols } = getPositionBounds(recordName);

    // Get row position
    const row = await vscode.window.showInputBox({
        title: `Position for field '${fieldName}' - Row`,
        prompt: minRow > 1
            ? `Enter row position (${minRow}-${maxRows}) — rows above ${minRow} are occupied by the subfile header`
            : `Enter row position (1-${maxRows})`,
        placeHolder: "10",
        validateInput: (value) => validateNumericRange(value, minRow, maxRows, "Row")
    });
    if (!row) {
        return null;
    };

    // Get column position
    const column = await vscode.window.showInputBox({
        title: `Position for field '${fieldName}' - Column`,
        prompt: `Enter column position (1-${maxCols})`,
        placeHolder: "20",
        validateInput: (value) => validateNumericRange(value, 1, maxCols, "Column")
    });
    if (!column) {
        return null;
    };

    return {
        row: Number(row),
        column: Number(column)
    };
};

/**
 * Gets existing elements (fields and constants) in a specific record
 */
async function getExistingElementsInRecord(editor: vscode.TextEditor, recordName: string): Promise<ExistingElementInfo[]> {
    if (!editor) {
        return [];
    };

    const elements: ExistingElementInfo[] = [];
    const document = editor.document;
    
    // Find record boundaries
    const recordInfo = findRecord(recordName);
    if (!recordInfo) {
        return [];
    };

    // Scan through the record lines to find fields and constants
    for (let lineIndex = recordInfo.startIndex; lineIndex <= recordInfo.endIndex; lineIndex++) {
        if (lineIndex >= document.lineCount) {
            break;
        };
        
        const line = document.lineAt(lineIndex);
        
        // Try to parse as a field first
        const field = parseFieldFromLine(line.text, lineIndex);
        if (field) {
            elements.push(field);
            continue;
        }
        
        // Try to parse as a constant
        const constant = parseConstantFromLine(line.text, lineIndex);
        if (constant) {
            elements.push(constant);
        }
    }

    // Sort elements by row, then by column
    elements.sort((a, b) => {
        if (a.row !== b.row) {
            return a.row - b.row;
        };
        return a.column - b.column;
    });

    return elements;
};

/**
 * Parses a field from a DDS line
 */
function parseFieldFromLine(lineText: string, lineIndex: number): ExistingElementInfo | null {
    // DDS field format: check if this looks like a field line
    if (lineText.length < 44) {
        return null;
    };
    if (!lineText.startsWith('     A')) {
        return null;
    };
    
    // Extract field name (positions 19-28)
    const nameArea = getNameArea(lineText);
    if (!nameArea) {
        return null;
    };
    
    // Extract row and column (raw offsets 38-41 and 41-44)
    const rowStr = getRowArea(lineText).trim();
    const colStr = getColArea(lineText).trim();

    if (!rowStr || !colStr) {
        return null;
    };

    const row = parseInt(rowStr, 10);
    const column = parseInt(colStr, 10);

    if (isNaN(row) || isNaN(column)) {
        return null;
    };

    const lengthStr = lineText.substring(32, 34).trim();
    const length = parseInt(lengthStr, 10) || 10; // Default to 10 if can't parse
    
    return {
        name: nameArea,
        text: nameArea,
        row: row,
        column: column,
        width: length,
        lineIndex: lineIndex,
        type: 'field'
    };
};

/**
 * Parses a constant from a DDS line
 */
function parseConstantFromLine(lineText: string, lineIndex: number): ExistingElementInfo | null {
    // DDS constant format: positions 7-38 are name/blank, 39-41 is row, 42-44 is column, 45+ is constant value
    if (lineText.length < 45) {
        return null;
    };
    
    // Check if this is a constant line (starts with "     A" and has quotes in the constant area)
    if (!lineText.startsWith('     A')) {
        return null;
    };
    
    const constantArea = lineText.substring(DDS_COL.KEYWORD_START);
    if (!constantArea.includes("'")) {
        return null;
    };
    
    // Extract row and column
    const rowStr = getRowArea(lineText).trim();
    const colStr = getColArea(lineText).trim();
    
    if (!rowStr || !colStr) {
        return null;
    };
    
    const row = parseInt(rowStr, 10);
    const column = parseInt(colStr, 10);
    
    if (isNaN(row) || isNaN(column)) {
        return null;
    };
    
    // Extract the constant text (find the content between quotes)
    const quoteStart = constantArea.indexOf("'");
    if (quoteStart === -1) {
        return null;
    };
    
    let text = '';
    let i = quoteStart + 1;
    let inQuotes = true;
    
    // Handle multi-line constants by continuing to next lines if needed
    while (inQuotes && i < constantArea.length) {
        if (constantArea[i] === "'") {
            inQuotes = false;
        } else {
            text += constantArea[i];
        }
        i++;
    };
    
    // If we didn't find the closing quote, it might be a multi-line constant
    if (inQuotes) {
        text = constantArea.substring(quoteStart + 1);
        // For simplicity, we'll truncate multi-line constants in the display
        if (text.length > 20) {
            text = text.substring(0, 20) + '...';
        }
    };

    // Calculate width (including quotes)
    const displayText = text || 'Constant';
    const width = displayText.length + 2; // +2 for quotes

    return {
        name: displayText,
        text: displayText,
        row: row,
        column: column,
        width: width,
        lineIndex: lineIndex,
        type: 'constant'
    };
};

/**
 * Generates a DDS line for the new field
 * Updated to handle fixed-length fields correctly
 * A REFFLD too long for positions 45-80 is continued on a second line, so the result may hold two
 * source lines separated by a newline.
 */
/**
 * The source of a new selection field (2Y 0B with SNGCHCFLD or MLTCHCFLD, then its choices), and
 * for a multiple-choice field the control fields its CHCCTLs name — see dspf-edit.selection-field.ts.
 */
function selectionFieldSource(name: string, multiple: boolean, texts: string[], position: FieldPosition, recordName: string): { line: string; controlFieldLines: string[] } {
    const fieldLine = generateNewFieldLine({
        name,
        position,
        usage: { type: 'B', description: FIELD_USAGE_TYPES['B'].description },
        isReferenced: false,
        typeConfig: { type: 'Y', size: { length: 2, decimals: 0 } }
    });
    const { lines, controlFieldLines } = buildSelectionFieldLines(fieldLine, multiple, texts, recordName);
    return { line: lines, controlFieldLines };
};

export function generateNewFieldLine(config: NewFieldConfig): string {
    let line = ' '.repeat(80);
    line = replaceAt(line, DDS_COL.FORM_TYPE, 'A');

    // Columns 19-28: Field name (padded to 10 characters)
    const paddedName = config.name.padEnd(10, ' ');
    line = replaceAt(line, DDS_COL.NAME_START, paddedName);

    // A keyword line continuing the field's REFFLD, when it doesn't fit in positions 45-80.
    let continuationLine: string | undefined;

    if (config.isReferenced && config.reference) {
        // Referenced field - use R and reference specification
        line = replaceAt(line, DDS_COL.REFERENCE, 'R');
        
        // Reference specification: REFFLD([record-format-name/]referenced-field-name [library-name/]database-file-name)
        // With no file, the definition comes from the file-level REF(): a field with the same
        // name as the one it references needs no REFFLD at all, otherwise REFFLD(name) alone.
        const qualifiedField = config.reference.recordFormat ? `${config.reference.recordFormat}/${config.reference.field}` : config.reference.field;
        if (config.reference.file) {
            const qualifiedFile = config.reference.library ? `${config.reference.library}/${config.reference.file}` : config.reference.file;
            const refSpec = `REFFLD(${qualifiedField} ${qualifiedFile})`;
            if (44 + refSpec.length <= 80) {
                line = replaceAt(line, DDS_COL.KEYWORD_START, refSpec);
            } else {
                // Fully qualified (record format, library, 10-character names) it can run up to
                // 51 characters: the file goes on a "-" continuation line, resuming at position 45.
                line = replaceAt(line, DDS_COL.KEYWORD_START, `REFFLD(${qualifiedField} -`);
                continuationLine = KEYWORD_LINE_PREFIX + `${qualifiedFile})`;
            };
        } else if (qualifiedField !== config.name.trim().toUpperCase()) {
            line = replaceAt(line, DDS_COL.KEYWORD_START, `REFFLD(${qualifiedField})`);
        };
    } else if (config.typeConfig) {
        // New field with type specification
        
        const fieldType = FIELD_TYPES[config.typeConfig.type as keyof typeof FIELD_TYPES] as (typeof FIELD_TYPES)[keyof typeof FIELD_TYPES] | undefined;

        // Only specify length for fields that require it. With no data type at all (a message
        // field), just the length: blank type and decimal positions mean character.
        if (!fieldType || fieldType.hasLength) {
            const sizeStr = config.typeConfig.size.length.toString().padStart(5, ' ');
            line = replaceAt(line, DDS_COL.LENGTH_START, sizeStr);
        };

        if (fieldType) {
            line = replaceAt(line, DDS_COL.DATA_TYPE, fieldType.keyboardShift);

            // Decimal positions (36-37) must always be written explicitly, even "0" — leaving them
            // blank makes DDS treat the field as character type regardless of the keyboard shift
            // above, producing CPD7408 ("decimal positions or field length not valid") for a
            // numeric type (Y/S/N/F) with 0 decimal places.
            if (fieldType.hasDecimals && config.typeConfig.size.decimals !== undefined) {
                const decStr = config.typeConfig.size.decimals.toString().padStart(2, ' ');
                line = replaceAt(line, DDS_COL.DECIMALS_START, decStr);
            };
        };
    };

    // Usage (position 38) - Only specify if not Output (default)
    if (config.usage.type !== 'O') {
        line = replaceAt(line, DDS_COL.USAGE, config.usage.type);
    };

    // Position specification (columns 40-41 for row, 43-44 for column)
    // Only for fields that appear on display (not H, M, P)
    if (config.usage.type !== 'H' && config.usage.type !== 'M' && config.usage.type !== 'P') {
        line = replaceAt(line, DDS_COL.ROW_START, formatPositionNumber(config.position.row));
        line = replaceAt(line, DDS_COL.COL_START, formatPositionNumber(config.position.column));
    };

    return continuationLine ? `${line.trimEnd()}\n${continuationLine}` : line.trimEnd();
};


/**
 * Inserts the new field into the document
 */
export async function insertNewField(editor: vscode.TextEditor, recordElement: { name: string }, fieldLine: string): Promise<void> {
    // A hidden field goes with the other hidden fields, at the top of the record.
    if (usageOfLine(fieldLine) === 'H') {
        if (!(await insertHiddenField(editor, recordElement.name, fieldLine))) {
            throw new Error("Failed to insert new field into the document.");
        };
        return;
    };

    const workspaceEdit = new vscode.WorkspaceEdit();
    const uri = editor.document.uri;

    // Find the appropriate insertion point (end of file or before next record)
    const insertLineIndex = findRecordEndInsertionPoint(recordElement.name);
        
    if (insertLineIndex >= editor.document.lineCount) {
        workspaceEdit.insert(uri, new vscode.Position(insertLineIndex, 0), '\n');        
    };
    workspaceEdit.insert(uri, new vscode.Position(insertLineIndex, 0), fieldLine);
    if (insertLineIndex < editor.document.lineCount) {
        workspaceEdit.insert(uri, new vscode.Position(insertLineIndex, 0), '\n');        
    };
    
    const success = await vscode.workspace.applyEdit(workspaceEdit);
    if (!success) {
        throw new Error("Failed to insert new field into the document.");
    };
};

// FIELD EXISTENCE CHECK FUNCTION

// SHARED VALIDATION AND UTILITY FUNCTIONS

/**
 * Validates that the selected node is a valid field for editing
 */
function validateNodeForEdit(node: DdsNode): ValidationResult {
    if (!node?.ddsElement) {
        return {
            isValid: false,
            errorMessage: "Invalid node selected. Please select a valid DDS element."
        };
    };

    if (node.ddsElement.kind !== "field") {
        return {
            isValid: false,
            errorMessage: "Only fields can be edited. Please select a field element."
        };
    };

    return { isValid: true };
};

/**
 * Validates that the selected node is valid for adding fields
 */
function validateNodeForAdd(node: DdsNode): ValidationResult {
    if (!node?.ddsElement) {
        return {
            isValid: false,
            errorMessage: "Invalid node selected. Please select a valid DDS element."
        };
    };

    if (node.ddsElement.kind !== "record") {
        return {
            isValid: false,
            errorMessage: "Fields can only be added to records. Please select a record element."
        };
    };

    return { isValid: true };
};

/**
 * Validates field name format (shared between edit and add)
 */
export function validateFieldNameFormat(value: string): string | null {
    const trimmedValue = value.trim();
    
    if (trimmedValue === '') {
        return "The field name cannot be empty.";
    };
    
    if (trimmedValue.length > FIELD_CONSTANTS.MAX_NAME_LENGTH) {
        return `The name must be ${FIELD_CONSTANTS.MAX_NAME_LENGTH} characters or fewer.`;
    };
    
    if (/\s/.test(trimmedValue)) {
        return "The name cannot contain spaces.";
    };
    
    if (/^\d/.test(trimmedValue)) {
        return "The name cannot start with a number.";
    };
    
    if (!/^[A-Za-z@#$][A-Za-z0-9@#$_]*$/.test(trimmedValue)) {
        return "The name can only contain letters, numbers, @, #, $, and underscores, and must start with a letter, @, #, or $.";
    };

    return null;
};

// EDIT FIELD FUNCTIONS

/**
 * Prompts the user for a new field name with comprehensive validation
 */
async function promptForFieldName(element: DdsField): Promise<string | undefined> {
    const newName = await vscode.window.showInputBox({
        title: `Set new name for field '${element.name}'`,
        value: element.name,
        prompt: "Enter the new field name (max 10 characters, no spaces, cannot start with number)",
        validateInput: (value: string) => validateFieldName(value, element)
    });

    return newName?.trim().toUpperCase();
};

/**
 * Validates a field name according to DDS naming rules (for editing)
 */
function validateFieldName(value: string, element: DdsField): string | null {
    const basicValidation = validateFieldNameFormat(value);
    if (basicValidation) {
        return basicValidation;
    };
    
    // DDS field name cannot exceed 10 characters
    if (value.trim().length > 10) {
        return "Field name cannot exceed 10 characters.";
    };

    // Another field of the same record can't have it
    const name = value.trim().toUpperCase();
    const recordEntry = findRecord(element.recordname);
    if (name !== element.name.toUpperCase() && recordEntry?.fields.some(f => f.name.toUpperCase() === name)) {
        return `Field "${name}" already exists in record "${element.recordname}".`;
    };
    
    return null;
};

/**
 * Prompts the user for field size specification. Decimal places only make sense for a numeric
 * field — for an alphanumeric one they're dropped from whatever's parsed, even if typed anyway.
 * @param isNumeric - The field's kind as just chosen in promptForFieldKind
 */
async function promptForFieldSize(element: DdsField, fieldName: string, isNumeric: boolean): Promise<FieldSize | undefined> {
    const currentSizeDisplay = element.decimals && element.decimals > 0
        ? `${element.length},${element.decimals}`
        : `${element.length}`;

    const newSizeInput = await vscode.window.showInputBox({
        title: `Set size for field '${fieldName}'`,
        value: currentSizeDisplay,
        prompt: isNumeric
            ? "Enter size as: N (for integer) or N,D (for decimal where N=total digits, D=decimal places)"
            : "Enter the field's length",
        validateInput: isNumeric ? validateNumericFieldSize : validateFieldSize
    });

    if (!newSizeInput) {
        return undefined;
    };

    const size = parseSize(newSizeInput);
    return isNumeric ? size : { length: size.length, decimals: undefined };
};

/**
 * Prompts the user to keep the field's current kind (alphanumeric/numeric) or switch it — the
 * "Edit Field" flow's own type step; previously this flow could only rename/resize a field, never
 * change what kind it is. Returns undefined when cancelled.
 * @param currentIsNumeric - The field's current kind, from isNumericFieldForEdit
 * @param fieldName - The field's (possibly just-renamed) name, for the picker's title
 */
async function promptForFieldKind(currentIsNumeric: boolean, fieldName: string): Promise<boolean | undefined> {
    const options: (vscode.QuickPickItem & { isNumeric: boolean })[] = [
        { label: 'Alphanumeric', description: !currentIsNumeric ? '(current)' : undefined, isNumeric: false },
        { label: 'Numeric', description: currentIsNumeric ? '(current)' : undefined, isNumeric: true }
    ];

    const selection = await vscode.window.showQuickPick(options, {
        title: `Set kind for field '${fieldName}'`,
        placeHolder: "Choose the field's kind — switching removes any keyword that no longer applies"
    });

    return selection?.isNumeric;
};

/**
 * Validates field size input format and constraints
 */
function validateNumericFieldSize(value: string): string | null {
    const error = validateFieldSize(value);
    if (error) {
        return error;
    };
    return parseInt(value.trim(), 10) > MAX_NUMERIC_LENGTH
        ? `A numeric field cannot exceed ${MAX_NUMERIC_LENGTH} digits.`
        : null;
};

/**
 * Validates a size given as N or N,D.
 */
function validateFieldSize(value: string): string | null {
    const trimmedValue = value.trim();
    
    if (trimmedValue === '') {
        return "Size is required.";
    };

    const match = trimmedValue.match(/^(\d+)(?:,(\d+))?$/);
    if (!match) {
        return "Size must be a number or in the format N,D (e.g., '10' or '10,2').";
    };

    const totalLength = parseInt(match[1], 10);
    const decimals = match[2] ? parseInt(match[2], 10) : 0;

    if (totalLength <= 0) {
        return "Total size must be greater than 0.";
    };

    if (totalLength > 999) {
        return "Total size cannot exceed 999.";
    };

    if (decimals < 0) {
        return "Decimal places cannot be negative.";
    };

    if (decimals >= totalLength) {
        return "Decimal places must be less than total size.";
    };

    return null;
};

/**
 * Field-level keywords that only make sense on a numeric field — offered for automatic removal
 * (after confirmation) when a field switches from numeric to alphanumeric. EDTMSK always goes
 * together with EDTCDE/EDTWRD since it requires one of them as its base.
 */
const NUMERIC_ONLY_KEYWORD_PATTERNS = [/^EDTCDE\(/i, /^EDTWRD\(/i, /^EDTMSK\(/i];

/**
 * Field-level keywords that only make sense on a character field — offered for automatic removal
 * (after confirmation) when a field switches from alphanumeric to numeric. CNTFLD (split into
 * lines) needs data type A.
 */
const ALPHA_ONLY_KEYWORD_PATTERNS = [/^CHECK\(.*\bLC\b.*\)$/i, /^LOWER\b/i, /^CNTFLD\(/i];

/**
 * Whether a field currently reads as numeric, per the same DDS Type/decimal-positions default rule
 * used throughout the extension (see isNumericFieldType in dspf-edit.record-preview-panel.ts):
 * blank Type is numeric only when decimal positions are also given; any other non-blank, non-'A'
 * Type is numeric.
 * @param element - The DDS field element
 */
function isNumericFieldForEdit(element: DdsField): boolean {
    const trimmedType = (element.type || '').trim().toUpperCase();
    return trimmedType !== '' ? trimmedType !== 'A' : element.decimals !== undefined;
};

/**
 * Finds the field's own keywords that would no longer be valid once it switches to `becomingNumeric`.
 * @param element - The DDS field element being edited
 * @param becomingNumeric - The kind the field is switching to
 */
function findIncompatibleKeywords(element: DdsField, becomingNumeric: boolean): { value: string; lineIndex: number; lastLineIndex?: number }[] {
    // Read from the element itself rather than the shared model, which may not have caught up
    // with a change just made from the same menu.
    const attributes = (element.attributes ?? []) as { value: string; lineIndex: number; lastLineIndex?: number }[];
    const patterns = becomingNumeric ? ALPHA_ONLY_KEYWORD_PATTERNS : NUMERIC_ONLY_KEYWORD_PATTERNS;
    return attributes.filter(attr => patterns.some(pattern => pattern.test(attr.value.trim())));
};

// FIELD USAGE

/** The usages a field can be switched between in "Edit Field". */
export type EditableUsage = 'O' | 'I' | 'B';

/** Position 38 of the DDS line, zero-based. */
const USAGE_COLUMN = 37;

const USAGE_LABELS: Record<EditableUsage, string> = { O: 'Output', I: 'Input', B: 'Input/Output' };

/** One keyword to take off the field: whole, or (`replacement`) only some of its values. */
export interface KeywordRemoval {
    attr: { value: string; lineIndex: number; lastLineIndex?: number };
    /** The keyword left once `removedCodes` are taken out — DSPATR(HI) for PR out of DSPATR(PR HI). */
    replacement?: string;
    removedCodes?: string[];
};

/**
 * Keywords only valid on an input-capable field (usage I or B), removed when it becomes output
 * only: validity checks and the keywords that work on what the user types.
 */
const INPUT_CAPABLE_KEYWORD_PATTERNS = [
    /^CHECK\(/i, /^CHGINPDFT\b/i, /^CHKMSGID\(/i, /^COMP\(/i, /^CMP\(/i, /^RANGE\(/i, /^VALUES\(/i,
    /^DUP\b/i, /^BLANKS\(/i, /^AUTO\(/i, /^LOWER\b/i, /^CNTFLD\(/i, /^EDTMSK\(/i, /^ENTFLDATR\b/i,
    /^FLDCSRPRG\(/i, /^VALNUM\b/i, /^SFLROLVAL\b/i
];

/** DSPATR values only valid on an input-capable field. */
const INPUT_CAPABLE_DSPATR_CODES = ['PR', 'MDT', 'OID', 'SP'];

/**
 * Keywords only valid on an output-capable field (usage O or B), removed when it becomes input
 * only: editing (EDTMSK goes with the EDTCDE/EDTWRD it needs) and the keywords that work on what
 * the program writes.
 */
const OUTPUT_CAPABLE_KEYWORD_PATTERNS = [
    /^EDTCDE\(/i, /^EDTWRD\(/i, /^EDTMSK\(/i, /^DFTVAL\(/i, /^OVRDTA\b/i, /^FLTFIXDEC\b/i, /^MSGID\(/i, /^SFLRCDNBR\b/i
];

/** Keywords that make a field a selection field or push buttons, which must be input-capable. */
const SELECTION_FIELD_PATTERN = /^(SNGCHCFLD|MLTCHCFLD|PSHBTNFLD)\b/i;

/** The field's usage when it is one "Edit Field" can change (blank is output), otherwise undefined. */
function editableUsageOf(element: DdsField): EditableUsage | undefined {
    const usage = (element.usage || ' ').trim().toUpperCase() || 'O';
    return usage === 'O' || usage === 'I' || usage === 'B' ? usage : undefined;
};

/** True when the field has a keyword matching the pattern. */
function hasKeyword(element: DdsField, pattern: RegExp): boolean {
    return (element.attributes ?? []).some((attr: { value: string }) => pattern.test(attr.value.trim()));
};

/**
 * Asks for the field's usage, its current one first so Enter keeps it. A selection field or push
 * buttons can't become output only, so that choice isn't offered for them.
 * @returns The usage, or undefined if cancelled
 */
async function promptForFieldUsage(element: DdsField, currentUsage: EditableUsage, fieldName: string): Promise<EditableUsage | undefined> {
    const mustBeInputCapable = hasKeyword(element, SELECTION_FIELD_PATTERN);
    const usages: EditableUsage[] = (['O', 'I', 'B'] as EditableUsage[])
        .filter(usage => !(mustBeInputCapable && usage === 'O'))
        .sort((a, b) => Number(b === currentUsage) - Number(a === currentUsage));

    const options: (vscode.QuickPickItem & { usage: EditableUsage })[] = usages.map(usage => ({
        label: USAGE_LABELS[usage],
        description: usage === currentUsage ? '(current)' : undefined,
        usage
    }));

    const selection = await vscode.window.showQuickPick(options, {
        title: `Set usage for field '${fieldName}'`,
        placeHolder: "Choose the field's usage — switching removes any keyword that no longer applies"
    });

    return selection?.usage;
};

/**
 * Finds the field's own keywords that would no longer be valid once its usage becomes `newUsage`:
 * input-only keywords when it becomes output only, output-only keywords when it becomes input
 * only. Input/output keeps them all.
 * @param element - The DDS field element being edited
 * @param newUsage - The usage the field is switching to
 */
export function findUsageIncompatibleKeywords(element: DdsField, newUsage: EditableUsage): KeywordRemoval[] {
    if (newUsage === 'B') {
        return [];
    };
    const attributes = (element.attributes ?? []) as { value: string; lineIndex: number; lastLineIndex?: number }[];
    const patterns = newUsage === 'O' ? INPUT_CAPABLE_KEYWORD_PATTERNS : OUTPUT_CAPABLE_KEYWORD_PATTERNS;

    return attributes.flatMap((attr): KeywordRemoval[] => {
        const value = attr.value.trim();
        if (patterns.some(pattern => pattern.test(value))) {
            return [{ attr }];
        };
        if (newUsage === 'O' && /^DSPATR\(/i.test(value)) {
            const codes = value.substring(value.indexOf('(') + 1, value.lastIndexOf(')')).trim().split(/\s+/);
            const removedCodes = codes.filter(code => INPUT_CAPABLE_DSPATR_CODES.includes(code.toUpperCase()));
            if (removedCodes.length === 0) {
                return [];
            };
            const kept = codes.filter(code => !removedCodes.includes(code));
            return [kept.length === 0 ? { attr } : { attr, replacement: `DSPATR(${kept.join(' ')})`, removedCodes }];
        };
        return [];
    });
};

/**
 * Removes the given (already user-confirmed) incompatible keywords from the field, last line first
 * so an earlier removal never shifts the line index of one still pending — same reasoning as
 * removeEditingFromField in dspf-edit.add-editing-keywords.ts. A keyword on a line of its own goes
 * with its line and its indicators; one sharing a DSPATR with values that still apply only loses
 * those values. A field's own attribute lines are always at or after its definition line, so this
 * never touches (or shifts) `element.lineIndex` itself.
 * @param editor - The active text editor
 * @param element - The DDS field element the keywords belong to
 * @param removals - The keywords to remove
 */
export async function removeIncompatibleKeywords(editor: vscode.TextEditor, element: DdsField, removals: KeywordRemoval[]): Promise<boolean> {
    const sorted = [...removals].sort((a, b) => b.attr.lineIndex - a.attr.lineIndex);
    for (const { attr, replacement } of sorted) {
        const value = { keywordText: attr.value, lineIndex: attr.lineIndex, lastLineIndex: attr.lastLineIndex ?? attr.lineIndex };
        const done = replacement !== undefined
            ? await replaceKeywordTextInLines(editor, value.lineIndex, value.lastLineIndex, value.keywordText, replacement)
            : await removeWholeKeyword(editor, element, value);
        if (!done) {
            return false;
        };
    };
    return true;
};

/**
 * Applies the field changes to the active document
 */
async function applyFieldChanges(
    editor: vscode.TextEditor,
    element: DdsField,
    newName: string,
    newSize: FieldSize,
    newKindIsNumeric?: boolean,
    newUsage?: EditableUsage
): Promise<void> {
    const lineIndex = element.lineIndex;
    const originalLine = editor.document.lineAt(lineIndex).text;
    
    let updatedLine = buildUpdatedLine(originalLine, newName, newSize, newKindIsNumeric);
    if (newUsage) {
        // Output is written blank, as DDS defaults it — unless the line already spelled out an 'O'.
        const usageChar = newUsage === 'O' && updatedLine.charAt(USAGE_COLUMN) !== 'O' ? ' ' : newUsage;
        updatedLine = updatedLine.substring(0, USAGE_COLUMN) + usageChar + updatedLine.substring(USAGE_COLUMN + 1);
    };
    
    const workspaceEdit = new vscode.WorkspaceEdit();
    const documentUri = editor.document.uri;
    const lineRange = new vscode.Range(lineIndex, 0, lineIndex, originalLine.length);
    
    workspaceEdit.replace(documentUri, lineRange, updatedLine);
    
    const success = await vscode.workspace.applyEdit(workspaceEdit);
    if (!success) {
        throw new Error("Failed to apply changes to the document.");
    };
};

/**
 * Constructs the updated line with new field name, size and (when switching kind) type.
 * @param newKindIsNumeric - Only set when the field's kind is actually changing: the new type
 * column is written explicitly (blank for alphanumeric; 'S', or 'Y' when it has decimals, for
 * numeric — the same S/Y pairing generateQuickFieldLines already uses for a brand-new field).
 * Left undefined for a same-kind edit, which keeps the previous behavior of leaving the type
 * column untouched and only refreshing decimal positions when it was already numeric.
 */
function buildUpdatedLine(originalLine: string, newName: string, newSize: FieldSize, newKindIsNumeric?: boolean): string {
    let line = originalLine.padEnd(50, ' ');

    const paddedName = newName.padEnd(FIELD_CONSTANTS.MAX_NAME_LENGTH, ' ')
                             .substring(0, FIELD_CONSTANTS.MAX_NAME_LENGTH);
    line = line.substring(0, DDS_COL.NAME_START) +
           paddedName +
           line.substring(DDS_COL.NAME_END);

    const sizeString = newSize.length.toString().padStart(5, ' ').substring(0, 5);
    line = line.substring(0, DDS_COL.LENGTH_START) +
           sizeString +
           line.substring(DDS_COL.LENGTH_END);

    if (newKindIsNumeric !== undefined) {
        // A hidden field is written the way a new one is: 'S' for numeric, 'A' for alphanumeric.
        const isHidden = line.charAt(DDS_COL.USAGE).toUpperCase() === 'H';
        if (newKindIsNumeric) {
            const decimals = newSize.decimals ?? 0;
            const typeChar = decimals > 0 && !isHidden ? 'Y' : 'S';
            line = line.substring(0, DDS_COL.DATA_TYPE) + typeChar + line.substring(DDS_COL.DATA_TYPE + 1);
            const decimalString = decimals.toString().padStart(2, ' ').substring(0, 2);
            line = line.substring(0, DDS_COL.DECIMALS_START) +
                   decimalString +
                   line.substring(DDS_COL.DECIMALS_END);
        } else {
            line = line.substring(0, DDS_COL.DATA_TYPE) + (isHidden ? 'A' : ' ') + line.substring(DDS_COL.DATA_TYPE + 1);
            line = line.substring(0, DDS_COL.DECIMALS_START) +
                   '  ' +
                   line.substring(DDS_COL.DECIMALS_END);
        };
        return line;
    };

    const typeCharacter = line.substring(DDS_COL.DATA_TYPE, DDS_COL.DATA_TYPE + 1);
    // A blank type is numeric too when the field has decimal positions (e.g. "5 0B").
    const isNumericField = (FIELD_CONSTANTS.NUMERIC_TYPES as readonly string[]).includes(typeCharacter)
        || (typeCharacter === ' ' && line.substring(DDS_COL.DECIMALS_START, DDS_COL.DECIMALS_END).trim() !== '');

    if (isNumericField && newSize.decimals !== undefined) {
        const decimalString = newSize.decimals.toString().padStart(2, ' ').substring(0, 2);
        line = line.substring(0, DDS_COL.DECIMALS_START) +
               decimalString +
               line.substring(DDS_COL.DECIMALS_END);
    };

    return line;
};

/**
 * Parses a size string into length and decimal components.
 * @param newSize - Size string in format "length" or "length,decimals"
 * @returns Object containing parsed length and decimals values
 */
function parseSize(newSize: string): { length: number, decimals: number } {
    const [intPart, decPart] = newSize.split(',');

    const length = parseInt(intPart, 10);
    const decimals = decPart ? parseInt(decPart, 10) : 0;

    return { length, decimals };
};
