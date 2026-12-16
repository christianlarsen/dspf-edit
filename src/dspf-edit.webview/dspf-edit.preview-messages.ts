/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.webview/dspf-edit.preview-messages.ts
*/

// The messages the Screen Preview's page (media/preview.js) posts to the extension, one entry per
// `type`. The page is ours, but its values still get checked before use (see `isNumber`).

/** One element moved by a drag: its new row and column, and the offset it is drawn at. */
export interface PreviewMove {
    lineIndex: number;
    newRow: number;
    newCol: number;
    rowOffset: number;
    colOffset: number;
};

export type PreviewMessage =
    // Menus
    | { type: 'openMenuCommands' }
    | { type: 'compileMenu' }
    | { type: 'setMenuOptions'; commandLine: string; functionKeys: boolean }
    // Source navigation and undo
    | { type: 'navigate'; lineIndex: number }
    | { type: 'undo' }
    | { type: 'redo' }
    // Moving and resizing elements
    | { type: 'move'; moves: PreviewMove[] }
    | { type: 'resizeField'; lineIndex: number; newLength: number }
    | { type: 'resizeConstant'; lineIndex: number; newLength: number }
    | { type: 'resizeConstantLeft'; lineIndex: number; newLength: number }
    | { type: 'centerElement'; lineIndex: number }
    // Windows
    | { type: 'resize'; newRows: number; newCols: number }
    | { type: 'moveWindow'; newRow: number; newCol: number }
    | { type: 'editWindowTitle' }
    | { type: 'windowMenu' }
    | { type: 'alignWindow'; axis: string; alignment: string }
    // Selected elements
    | { type: 'elementMenu'; lineIndices: number[] }
    | { type: 'recordMenu' }
    | { type: 'deleteSelection'; lineIndices: number[] }
    // Copy and paste shortcuts (Ctrl/Cmd+C, Ctrl/Cmd+V)
    | { type: 'copySelection'; lineIndices: number[] }
    | { type: 'pasteShortcut' }
    // Placing new elements with a click
    | { type: 'addConstantAt'; row: number; col: number }
    | { type: 'addFieldAt'; row: number; col: number }
    | { type: 'pasteElementsAt'; row: number; col: number }
    // What is shown
    | { type: 'switchToRecord'; recordName: string }
    | { type: 'setOverlay'; recordName: string; checked: boolean }
    | { type: 'setDisplayFormat'; name: string | null }
    | { type: 'setIndicatorsEnabled'; enabled: boolean }
    | { type: 'toggleIndicator'; number: number }
    | { type: 'indicatorMenu' }
    // Subfiles
    | { type: 'toggleSubfileDrop' }
    | { type: 'sflpagIncrement' }
    | { type: 'sflpagDecrement' }
    // Toolbar
    | { type: 'toggleFocusMode' }
    | { type: 'openManual' }
    | { type: 'openConfiguration' };

/** The messages handled even when the panel shows another document than the active one. */
export const SOURCE_INDEPENDENT_MESSAGES: readonly string[] = ['toggleFocusMode', 'openConfiguration', 'openManual'];

/** Whether a value from the page is really a number. */
export function isNumber(value: unknown): value is number {
    return typeof value === 'number';
};
