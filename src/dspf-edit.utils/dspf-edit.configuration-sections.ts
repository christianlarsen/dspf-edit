/*
    Christian Larsen, 2026
    "Display file DDS edit"
    utils/dspf-edit.configuration-sections.ts
*/

import { ExtensionState } from '../dspf-edit.states/state';

const OPEN_SECTIONS_STORAGE_KEY = 'dspf-edit.configurationOpenSections';

/** The ids of the Configuration panel's groups and sections left open. All closed the first time. */
export function getOpenConfigurationSections(): string[] {
    return ExtensionState.context.globalState.get<string[]>(OPEN_SECTIONS_STORAGE_KEY) ?? [];
};

/**
 * Saves which groups and sections of the Configuration panel are open.
 * @param ids - The ids of the open ones
 */
export async function setOpenConfigurationSections(ids: string[]): Promise<void> {
    await ExtensionState.context.globalState.update(OPEN_SECTIONS_STORAGE_KEY, ids);
};
