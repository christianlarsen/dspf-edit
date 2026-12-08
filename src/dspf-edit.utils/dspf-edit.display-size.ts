/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.display-size.ts
*/

// Display sizes: the DSPSIZ keyword (asking for it, writing and updating it) and conditioning
// source lines on one display format (*DS3/*DS4).

import * as vscode from 'vscode';
import { attributesFileLevel } from '../dspf-edit.model/dspf-edit.model';
import { pickForActiveFormat } from '../dspf-edit.parser/dspf-edit.parser';
import { ExtensionState } from '../dspf-edit.states/state';
import { DDS_COL } from './dspf-edit.dds-line';
import { applyWorkspaceEdit } from './dspf-edit.workspace-edit';

/**
 * Available display sizes for DSPSIZ specification.
 */
export interface DisplaySize {
    rows: number;
    cols: number;
    name: string;
    description: string;
};

/**
 * DSPSIZ configuration for file-level specification.
 */
export interface DspsizConfig {
    sizes: DisplaySize[];
    needsDspsiz: boolean;
};

/**
 * Standard display size configurations according to IBM DDS manual.
 */
export const STANDARD_DISPLAY_SIZES: DisplaySize[] = [
    { rows: 24, cols: 80, name: '*DS3', description: 'Standard 24x80 display' },
    { rows: 27, cols: 132, name: '*DS4', description: 'Wide 27x132 display' }
];

/**
 * Checks if DSPSIZ specification is needed in the current document.
 * DSPSIZ is required when there are no existing records or DSPSIZ specifications.
 * @param editor - The active text editor
 * @returns True if DSPSIZ needs to be specified
 */
export async function checkIfDspsizNeeded(editor: vscode.TextEditor): Promise<boolean> {
    const documentText = editor.document.getText();
    
    // Check if DSPSIZ already exists
    const dspsizRegex = /^\s*A\s+.*DSPSIZ\s*\(/im;
    if (dspsizRegex.test(documentText)) {
        return false;
    };

    // Check if there are existing records (R specification)
    const recordRegex = /^\s*A\s+.*R\s+\w+/im;
    return !recordRegex.test(documentText);
};

/**
 * Collects DSPSIZ configuration from user.
 * @param existingSizes - Sizes the file already declares, when adding to an existing DSPSIZ (e.g.
 * the "Add Display Size" command) rather than declaring one from scratch — pre-checked in the
 * picker so the user adds to them instead of starting over. Empty (the default) for the from-scratch
 * case, which pre-checks the standard 24x80 size instead.
 * @returns DSPSIZ configuration or null if cancelled
 */
export async function collectDspsizConfiguration(existingSizes: DisplaySize[] = []): Promise<DspsizConfig | null> {
    // Ask user which display sizes to support
    const existingNames = new Set(existingSizes.map(s => s.name));
    const sizeOptions = STANDARD_DISPLAY_SIZES.map(size => ({
        label: `${size.rows}x${size.cols} (${size.name})`,
        description: size.description,
        picked: existingSizes.length > 0
            ? existingNames.has(size.name)
            : (size.rows === 24 && size.cols === 80) // Default to standard size, from scratch
    }));

    const selectedSizes = await vscode.window.showQuickPick(sizeOptions, {
        title: 'DSPSIZ Configuration - Display Sizes',
        placeHolder: 'Select display size(s) to support',
        canPickMany: true,
        ignoreFocusOut: true
    });

    if (!selectedSizes || selectedSizes.length === 0) {
        return null;
    };

    // Map selected options back to DisplaySize objects
    const selectedDisplaySizes: DisplaySize[] = [];
    for (const option of selectedSizes) {
        const size = STANDARD_DISPLAY_SIZES.find(s => 
            option.label.includes(`${s.rows}x${s.cols}`)
        );
        if (size) {
            selectedDisplaySizes.push(size);
        };
    };

    // Sort by standard order (24x80 first, then 27x132)
    selectedDisplaySizes.sort((a, b) => {
        if (a.rows === 24 && a.cols === 80) {
            return -1;
        };
        if (b.rows === 24 && b.cols === 80) {
            return 1;
        };
        return a.rows - b.rows;
    });

    return {
        sizes: selectedDisplaySizes,
        needsDspsiz: true
    };
};

/**
 * Generates DSPSIZ specification lines according to IBM DDS manual.
 * @param dspsizConfig - DSPSIZ configuration
 * @returns Array of formatted DSPSIZ lines
 */
export function generateDspsizLines(dspsizConfig: DspsizConfig): string[] {
    if (!dspsizConfig.needsDspsiz || dspsizConfig.sizes.length === 0) {
        return [];
    };

    const basePrefix = '     A                                      ';
    const sizes = dspsizConfig.sizes;

    if (sizes.length === 1) {
        // Single size specification
        const size = sizes[0];
        return [`${basePrefix}DSPSIZ(${size.rows} ${size.cols} ${size.name})`];
    };

    // Multiple sizes specification
    const lines: string[] = [];
    const maxLineLength = 80;
    
    // Start building the DSPSIZ specification
    let currentLine = `${basePrefix}DSPSIZ(`;
    
    for (let i = 0; i < sizes.length; i++) {
        const size = sizes[i];
        const sizeSpec = `${size.rows} ${size.cols} ${size.name}`;
        const separator = i < sizes.length - 1 ? ' ' : ')';
        const fullSpec = sizeSpec + separator;

        // Check if adding this size would exceed line length
        if (currentLine.length + fullSpec.length > maxLineLength - 1) { // -1 for continuation character
            // Need to continue on next line
            lines.push(currentLine + '-');
            currentLine = `${basePrefix}       ${fullSpec}`;
        } else {
            currentLine += fullSpec;
        };
    };

    // Add the final line
    lines.push(currentLine);

    return lines;
};

/**
 * Inserts DSPSIZ lines at the beginning of the file (before any records).
 * @param editor - The active text editor
 * @param dspsizLines - Array of DSPSIZ lines to insert
 */
export async function insertDspsizLines(editor: vscode.TextEditor, dspsizLines: string[]): Promise<boolean> {
    if (dspsizLines.length === 0) {
        return true;
    };

    const workspaceEdit = new vscode.WorkspaceEdit();
    const uri = editor.document.uri;

    // Find the correct insertion point (before first record, after any existing file-level attributes)
    const insertionPoint = findDspsizInsertionPoint(editor);

    // Create the complete DSPSIZ text with proper line breaks
    const dspsizText = dspsizLines.join('\n') + '\n';

    workspaceEdit.insert(uri, new vscode.Position(insertionPoint, 0), dspsizText);
    return applyWorkspaceEdit(workspaceEdit, 'add the DSPSIZ specification');
};

/**
 * Updates the file's DSPSIZ specification to declare the given complete set of sizes — used by the
 * "Add Display Size" command, as opposed to `insertDspsizLines`, which only covers declaring DSPSIZ
 * from scratch when the file has none yet. When an existing DSPSIZ attribute is found (via
 * `attributesFileLevel`, already parsed), its line range — including any wrapped continuation lines
 * — is replaced wholesale with the freshly generated lines; otherwise falls back to inserting a new
 * DSPSIZ specification, same as the from-scratch case.
 * @param editor - The active text editor
 * @param sizes - The complete set of sizes the file should declare afterward (existing + newly added)
 */
export async function updateDspsizLines(editor: vscode.TextEditor, sizes: DisplaySize[]): Promise<boolean> {
    const dspsizLines = generateDspsizLines({ sizes, needsDspsiz: true });
    if (dspsizLines.length === 0) {
        return true;
    };

    const existingAttr = attributesFileLevel.find(attr => attr.value.toUpperCase().includes('DSPSIZ('));
    if (!existingAttr) {
        return insertDspsizLines(editor, dspsizLines);
    };

    const workspaceEdit = new vscode.WorkspaceEdit();
    const uri = editor.document.uri;
    const lastLineIndex = existingAttr.lastLineIndex ?? existingAttr.lineIndex;
    const range = new vscode.Range(
        existingAttr.lineIndex, 0,
        lastLineIndex, editor.document.lineAt(lastLineIndex).text.length
    );
    workspaceEdit.replace(uri, range, dspsizLines.join('\n'));
    return applyWorkspaceEdit(workspaceEdit, 'update the DSPSIZ specification');
};

/**
 * Finds the correct insertion point for DSPSIZ specification.
 * Should be after existing file-level attributes but before the first record.
 * @param editor - The active text editor
 * @returns Line number where DSPSIZ should be inserted
 */
function findDspsizInsertionPoint(editor: vscode.TextEditor): number {
    let insertionPoint = 0;
    let foundFileAttributes = false;

    for (let i = 0; i < editor.document.lineCount; i++) {
        const lineText = editor.document.lineAt(i).text;
        const trimmedLine = lineText.trim();

        // Skip empty lines and comments (column 7 = '*', regardless of column 6 being 'A' or blank)
        if (!trimmedLine || (lineText.length > 6 && lineText.charAt(6) === '*')) {
            continue;
        };

        // If this is a record definition (R in position 17), stop here
        if (lineText.length > 16 && lineText[16] === 'R') {
            return insertionPoint;
        };

        // If this is a file-level attribute line (starts with A and has content after position 44)
        if (trimmedLine.startsWith('A ') && lineText.length > DDS_COL.KEYWORD_START) {
            foundFileAttributes = true;
            insertionPoint = i + 1;
        } else if (!foundFileAttributes && trimmedLine.startsWith('A ')) {
            // First A line found, but not clearly a file attribute
            insertionPoint = i;
        };
    };

    return insertionPoint;
};

/**
 * Resolves which declared display format (e.g. *DS3/*DS4) an operation should use, for a command with
 * no display format of its own to go by (i.e. invoked from the tree rather than the preview panel).
 * Uses the size currently selected in the open Screen Preview, when there is one; only asks when the
 * preview is closed. Only meant to be called once the caller has already confirmed the file
 * declares more than one format — with just one, there's nothing to ask.
 * @param declaredFormats - The file's declared DSPSIZ formats (from `getAvailableDisplayFormats`)
 */
export async function pickDisplayFormat(declaredFormats: Array<{ name: string; rows: number; cols: number }>): Promise<string | undefined> {
    const previewFormat = ExtensionState.previewDisplayFormat;
    if (previewFormat && declaredFormats.some(f => f.name === previewFormat)) {
        return previewFormat;
    };

    const picked = await vscode.window.showQuickPick(
        declaredFormats.map(f => ({ label: f.name, description: `${f.rows}x${f.cols}` })),
        { placeHolder: 'This file declares more than one display size — which one should this use?' }
    );
    return picked?.label;
};

/**
 * Stamps (or clears) a display-format condition (e.g. "*DS3") onto a DDS line, in the same 9-character
 * zone (columns 8-16, 0-based 7-15) that normally holds indicators — see `parseDisplayFormatCondition`
 * in the parser for the read side of this convention, and `setIndicatorsOnLine` in
 * dspf-edit.add-indicators.ts for the equivalent indicator-writing convention this mirrors. Per the DDS
 * reference ("Condition for display files"), the format name itself must start in column 9, not 8 —
 * column 8 (0-based index 7) is reserved for an optional 'N' (NOT) prefix, which this writer never
 * produces, so it's always left blank.
 * @param lineText - The line to stamp (must already have its keyword text in place)
 * @param formatName - Display format name (e.g. "*DS3") to condition the line on, or undefined to
 * leave the line unconditioned (returned unchanged)
 */
export function writeDisplayFormatCondition(lineText: string, formatName?: string): string {
    if (!formatName) {
        return lineText;
    };

    const line = lineText.padEnd(80, ' ');
    const formatZone = ' ' + formatName.padEnd(8, ' ').substring(0, 8);
    return (line.substring(0, 7) + formatZone + line.substring(16)).trimEnd();
};

/**
 * A single existing line of a keyword that can be conditioned per DSPSIZ display format (WINDOW,
 * WDWTITLE, SFLPAG, SFLSIZ, ...) — the minimal shape `applyDisplayFormatSplitEdit` needs to pick the
 * right candidate and locate it in the document.
 */
export interface DisplayFormatConditionable {
    lineIndex: number;
    displayFormat?: string;
};

/**
 * Applies the "split on edit" rule to a workspace edit for a keyword that may be conditioned per
 * display format, so that editing it while previewing one format never silently changes another.
 *
 * Rule: resolve which existing line is actually in effect for `activeFormat` the same way the
 * preview already resolves it for reading (`pickForActiveFormat`: a line explicitly conditioned for
 * it, else the shared unconditioned line, else the first candidate). If there's already more than
 * one candidate line for this keyword (the file declares at most one format, or this keyword was
 * already split before), just rewrite the effective one in place with the new value — already
 * correctly scoped, no change in behavior. Otherwise (exactly one shared line, and the file declares
 * more than one format), every other declared format currently falling back to that same line gets
 * its own new line inserted right after, preserving the line's OLD value; the original line is then
 * rewritten in place with the NEW value — so afterward every declared format has its own line and
 * none are left relying on a fallback that just changed under them.
 *
 * Per the DDS reference (see `writeDisplayFormatCondition`), only the *non-primary* (secondary)
 * display size may ever carry an explicit condition — conditioning a line on the primary size's own
 * name is a compile error, so the primary format's line (`declaredFormats[0]`) is always written
 * unconditioned instead, standing in as the default/fallback line the secondary's condition overrides.
 * @param workspaceEdit - Edit to add the replace/insert operations to
 * @param document - The document being edited (for reading each candidate line's current text/range)
 * @param candidates - This keyword's existing lines on the record, in source order
 * @param activeFormat - Display format (e.g. "*DS3") currently being previewed/edited, or undefined
 * @param declaredFormats - Every display format the file declares (from `getAvailableDisplayFormats`),
 * primary first — DDS allows at most one primary and one secondary size.
 * @param generateLine - Produces the full line text to write, given the resolved line's current text
 * and the format it should end up conditioned on (undefined for the rewritten/active line only when
 * no split occurs). Called once per line written (1 rewrite, plus 1 insert per other format on split).
 */
export function applyDisplayFormatSplitEdit<T extends DisplayFormatConditionable>(
    workspaceEdit: vscode.WorkspaceEdit,
    document: vscode.TextDocument,
    candidates: T[],
    activeFormat: string | undefined,
    declaredFormats: string[],
    generateLine: (existingLineText: string, format?: string) => string
): void {
    if (candidates.length === 0) {
        return;
    };

    const effective = pickForActiveFormat(candidates, activeFormat);
    if (!effective) {
        return;
    };

    const uri = document.uri;
    const effectiveLine = document.lineAt(effective.lineIndex);

    // No-op guard: if the edit wouldn't actually change this line's content (e.g. a drag that ends
    // back where it started), skip entirely — including the split, which should never fire for a
    // change that isn't really happening.
    const proposedLine = generateLine(effectiveLine.text, effective.displayFormat);
    if (proposedLine === effectiveLine.text) {
        return;
    };

    // Whether this keyword still has just one shared line is what decides whether a split is
    // needed — not whether the *effective* line happens to be unconditioned, since the primary
    // format's line is deliberately always unconditioned (see above) even once already split.
    const needsSplit = !!activeFormat && candidates.length === 1 && declaredFormats.length > 1;

    if (!needsSplit) {
        workspaceEdit.replace(uri, effectiveLine.range, proposedLine);
        return;
    };

    const primaryFormat = declaredFormats[0];

    // One line per declared format, in declared order — so the primary's unconditioned line always
    // comes first, followed by the secondary's conditioned one, whichever format is being edited.
    // The active format's line gets the NEW value; every other format keeps the OLD value it was
    // falling back to until now.
    // The shared line can itself carry a condition (e.g. only a *DS4 line exists) — blank that zone
    // out for the primary's line, which must stay unconditioned.
    const clearCondition = (text: string) => effective.displayFormat
        ? (text.padEnd(16, ' ').substring(0, 7) + ' '.repeat(9) + text.substring(16)).trimEnd()
        : text;
    const rewrittenText = generateLine(effectiveLine.text, activeFormat);
    const lines = declaredFormats.map(format => {
        const text = format === activeFormat ? rewrittenText : effectiveLine.text;
        return format === primaryFormat ? clearCondition(text) : writeDisplayFormatCondition(text, format);
    });
    workspaceEdit.replace(uri, effectiveLine.range, lines.join('\n'));
};

/**
 * Handles the complete DSPSIZ workflow: check if needed, collect configuration, and insert.
 * This is a convenience function that combines all DSPSIZ operations.
 * @param editor - The active text editor
 * @param operationName - Name of the operation for user messages (e.g., "record creation", "key command addition")
 * @returns DSPSIZ configuration that was applied, or null if not needed/cancelled
 */
export async function handleDspsizWorkflow(editor: vscode.TextEditor, operationName: string): Promise<DspsizConfig | null> {
    // Check if DSPSIZ needs to be defined
    const needsDspsiz = await checkIfDspsizNeeded(editor);
    
    if (!needsDspsiz) {
        return null; // DSPSIZ not needed
    };

    // Collect DSPSIZ configuration from user
    const dspsizConfig = await collectDspsizConfiguration();
    if (!dspsizConfig) {
        return null; // User cancelled
    };

    // Generate and insert DSPSIZ lines
    const dspsizLines = generateDspsizLines(dspsizConfig);
    if (!(await insertDspsizLines(editor, dspsizLines))) {
        return null;
    };

    // Show informational message
    const sizesText = dspsizConfig.sizes.map(s => `${s.rows}x${s.cols}`).join(', ');
    vscode.window.showInformationMessage(
        `DSPSIZ specification added (${sizesText}) for ${operationName}.`
    );

    return dspsizConfig;
};
