/*
    Christian Larsen, 2026
    "Display file DDS edit"
    utils/dspf-edit.move-settings.ts
*/

import { ExtensionState } from '../dspf-edit.states/state';

const RELATIVE_TO_FIXED_STORAGE_KEY = 'dspf-edit.moveRelativeToFixed';

/**
 * Whether moving a field or constant positioned relative to the one before it ("+n" Position, blank
 * Line) in the preview gives it a fixed position. On by default, as it always was. When off, it keeps
 * its relative position: it can only move along its row, after the end of the element before it
 * (see planMoves in dspf-edit.relative-move.ts). Stored in the extension's global storage.
 */
export function getMoveRelativeToFixed(): boolean {
    return ExtensionState.context.globalState.get<boolean>(RELATIVE_TO_FIXED_STORAGE_KEY) ?? true;
};

/**
 * Saves whether moving a relatively positioned element gives it a fixed position.
 * @param value - The new setting
 */
export async function setMoveRelativeToFixed(value: boolean): Promise<void> {
    await ExtensionState.context.globalState.update(RELATIVE_TO_FIXED_STORAGE_KEY, value);
};
