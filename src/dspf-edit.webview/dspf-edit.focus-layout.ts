/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.focus-layout.ts

    Focus mode with previews in several editor groups. VS Code only maximizes one group, so instead the
    groups without a preview (the source's, above all) are merged into the others, behind the previews,
    and put back afterwards.
*/

import * as vscode from 'vscode';

/** View type of the preview's webview panels. */
export const PREVIEW_VIEW_TYPE = 'dspfEditRecordPreview';

interface EditorLayout {
    orientation?: number;
    groups: EditorLayoutGroup[];
};
interface EditorLayoutGroup {
    size?: number;
    groups?: EditorLayoutGroup[];
};

/** What focus mode hid, to put it back. */
export interface HiddenGroups {
    /** The editor groups there were, in order: the tabs of each one hidden, or none for a previews' one. */
    groups: Array<{ tabs: string[]; activeTab: string | undefined } | undefined>;
    layout: EditorLayout;
};

/** Identifies a tab, also after moving it to another group. */
export function tabKey(tab: vscode.Tab): string {
    const input = tab.input;
    const uri = input instanceof vscode.TabInputTextDiff ? `${input.original}|${input.modified}`
        : input && typeof input === 'object' && 'uri' in input ? String(input.uri)
            : input instanceof vscode.TabInputWebview ? input.viewType
                : '';
    return `${tab.label}|${uri}`;
};

function isPreviewTab(tab: vscode.Tab): boolean {
    return tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith(PREVIEW_VIEW_TYPE);
};

function hasPreview(group: vscode.TabGroup): boolean {
    return group.tabs.some(isPreviewTab);
};

/** The editor groups, in the order VS Code numbers them. */
function groupsInOrder(): vscode.TabGroup[] {
    return [...vscode.window.tabGroups.all].sort((a, b) => a.viewColumn - b.viewColumn);
};

function countLayoutGroups(groups: EditorLayoutGroup[]): number {
    return groups.reduce((total, group) => total + (group.groups?.length ? countLayoutGroups(group.groups) : 1), 0);
};

/** Waits until something VS Code was asked to do shows in its tabs (or for a second at most). */
async function until(condition: () => boolean): Promise<boolean> {
    for (let i = 0; i < 50 && !condition(); i++) {
        await new Promise(resolve => setTimeout(resolve, 20));
    };
    return condition();
};

const FOCUS_GROUP_COMMANDS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']
    .map(position => `workbench.action.focus${position}EditorGroup`);

async function focusGroup(column: number): Promise<boolean> {
    await vscode.commands.executeCommand(FOCUS_GROUP_COMMANDS[column - 1]);
    return until(() => vscode.window.tabGroups.activeTabGroup.viewColumn === column);
};

/** Moves a tab to another group, at its end. */
async function moveTab(tab: vscode.Tab, column: number): Promise<void> {
    const key = tabKey(tab);
    const from = tab.group.viewColumn;
    if (from === column || !(await focusGroup(from))) {
        return;
    };

    await vscode.commands.executeCommand('workbench.action.openEditorAtIndex', tab.group.tabs.indexOf(tab));
    const isActive = () => {
        const active = vscode.window.tabGroups.activeTabGroup.activeTab;
        return active !== undefined && tabKey(active) === key;
    };
    if (!(await until(isActive))) {
        return;
    };
    await vscode.commands.executeCommand('moveActiveEditor', { to: 'position', by: 'group', value: column });
    await until(() => groupsInOrder().some(group => group.viewColumn === column && group.tabs.some(t => tabKey(t) === key)));
};

/** Whether the previews are in several groups, so that maximizing one would hide the others. */
export function previewsInSeveralGroups(): boolean {
    return groupsInOrder().filter(hasPreview).length > 1;
};

/** Whether the groups can be hidden and put back: all of them in the main window, and few enough. */
export async function canHideGroups(): Promise<boolean> {
    const layout = await vscode.commands.executeCommand<EditorLayout>('vscode.getEditorLayout');
    const count = vscode.window.tabGroups.all.length;
    return count <= FOCUS_GROUP_COMMANDS.length && countLayoutGroups(layout.groups) === count;
};

/**
 * Hides every group without a preview, merging it into another.
 * @returns What was hidden, or undefined when every group has a preview
 */
export async function hideOtherGroups(): Promise<HiddenGroups | undefined> {
    const before = groupsInOrder();
    if (before.every(hasPreview)) {
        return undefined;
    };

    const hidden: HiddenGroups = {
        layout: await vscode.commands.executeCommand<EditorLayout>('vscode.getEditorLayout'),
        groups: before.map(group => hasPreview(group) ? undefined : {
            tabs: group.tabs.map(tabKey),
            activeTab: group.activeTab && tabKey(group.activeTab)
        })
    };

    for (let group = before.find(g => !hasPreview(g)); group; group = groupsInOrder().find(g => !hasPreview(g))) {
        const count = vscode.window.tabGroups.all.length;
        if (!(await focusGroup(group.viewColumn))) {
            break;
        };
        // Into the next group: when that one has no preview either, it's the next one to be merged
        await vscode.commands.executeCommand('workbench.action.joinTwoGroups');
        if (!(await until(() => vscode.window.tabGroups.all.length < count))) {
            break;
        };
    };
    await vscode.commands.executeCommand('workbench.action.evenEditorWidths');
    return hidden;
};

/** Whether a tab is one of the hidden ones. */
export function isHiddenTab(hidden: HiddenGroups, tab: vscode.Tab): boolean {
    const key = tabKey(tab);
    return hidden.groups.some(group => group?.tabs.includes(key));
};

function findTab(key: string): vscode.Tab | undefined {
    return groupsInOrder().flatMap(group => group.tabs).find(tab => tabKey(tab) === key);
};

/**
 * Puts the hidden groups back where they were, with the sizes they had. If the previews' groups aren't
 * the same ones now, everything hidden goes into a single group, on the left.
 */
export async function restoreGroups(hidden: HiddenGroups): Promise<void> {
    const now = groupsInOrder();
    const previewGroups = hidden.groups.filter(group => group === undefined).length;
    const keys = hidden.groups.flatMap(group => group?.tabs ?? []);

    if (now.length !== previewGroups || !now.every(hasPreview)) {
        // A group left without previews already shows what was hidden behind them
        let target = now.find(group => !hasPreview(group))?.viewColumn as number | undefined;
        if (target === undefined) {
            target = await addGroup(0);
        };
        for (const key of keys) {
            const tab = findTab(key);
            if (tab) {
                await moveTab(tab, target);
            };
        };
        await closeIfEmpty(target);
        return;
    };

    let complete = true;
    for (let i = 0; i < hidden.groups.length; i++) {
        const group = hidden.groups[i];
        if (!group) {
            continue;
        };

        const column = await addGroup(i);
        for (const key of group.tabs) {
            const tab = findTab(key);
            if (tab) {
                await moveTab(tab, column);
            };
        };
        const activeTab = groupsInOrder()[column - 1]?.tabs.findIndex(tab => tabKey(tab) === group.activeTab) ?? -1;
        if (activeTab >= 0 && await focusGroup(column)) {
            await vscode.commands.executeCommand('workbench.action.openEditorAtIndex', activeTab);
        };
        // What was in it has been closed meanwhile
        if (await closeIfEmpty(column)) {
            complete = false;
            break;
        };
    };
    if (complete && vscode.window.tabGroups.all.length === hidden.groups.length) {
        await vscode.commands.executeCommand('vscode.setEditorLayout', hidden.layout);
    };
};

/**
 * Adds an empty group at a place in the order of the groups.
 * @param index - Zero-based place
 * @returns The new group's column
 */
async function addGroup(index: number): Promise<number> {
    const count = vscode.window.tabGroups.all.length;
    await focusGroup(index === 0 ? 1 : index);
    await vscode.commands.executeCommand(index === 0 ? 'workbench.action.newGroupLeft' : 'workbench.action.newGroupRight');
    await until(() => vscode.window.tabGroups.all.length > count);
    return index + 1;
};

async function closeIfEmpty(column: number): Promise<boolean> {
    const group = groupsInOrder()[column - 1];
    if (!group || group.tabs.length > 0) {
        return false;
    };
    await vscode.window.tabGroups.close(group);
    return true;
};
