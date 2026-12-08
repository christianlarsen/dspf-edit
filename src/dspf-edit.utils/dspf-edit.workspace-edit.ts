/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.workspace-edit.ts
*/

// Applying edits to the source: a WorkspaceEdit that reports failure, and refuses read-only files
// before VS Code silently accepts the change.

import * as fs from 'fs';
import * as vscode from 'vscode';

/**
 * Per-document cache of the remote (non-`file:`) read-only stat — e.g. an IBM i source member
 * opened through Code for IBM i, where `vscode.workspace.fs.stat()` means a live round-trip over
 * the connection. Without this, every single edit (each field move/drop, etc.) pays that round-trip
 * again via `isReadOnlyFile()`/`applyWorkspaceEdit()` below, which is fine for a local `file:` (an
 * instant OS call) but was a real, repeated source of latency while connected. Cleared when the
 * document closes, so a freshly (re)opened document always re-checks.
 */
const remoteReadOnlyCache: Map<string, boolean> = new Map();

/** Clears a document's cached remote read-only status (e.g. when it's closed). */
export function clearReadOnlyCache(documentUri: string): void {
    remoteReadOnlyCache.delete(documentUri);
};

/**
 * Whether a URI points at a file the current user can't write to. `vscode.workspace.fs.stat()`'s
 * `permissions` field is unreliable for this: local disk providers commonly leave it unset even
 * for an OS-level read-only file (confirmed — VS Code doesn't even show its own lock icon on such
 * a file's tab), since it's only *required* to be populated by providers that want to opt into
 * VS Code's read-only UI, not a live reflection of OS permission bits. For a `file:` URI, checking
 * the OS permission bits directly via Node's `fs` is the only reliable signal. For anything else
 * (a virtual filesystem provider — e.g. an IBM i source member opened through Code for IBM i),
 * `stat()` is the only option available, so it's used as a best-effort fallback — and cached per
 * document (see `remoteReadOnlyCache` above), since it's the one that's actually expensive.
 * @param uri - The document URI to check
 */
async function isReadOnlyFile(uri: vscode.Uri): Promise<boolean> {
    if (uri.scheme === 'file') {
        try {
            await fs.promises.access(uri.fsPath, fs.constants.W_OK);
            return false;
        } catch {
            return true;
        };
    };

    const cacheKey = uri.toString();
    const cached = remoteReadOnlyCache.get(cacheKey);
    if (cached !== undefined) {
        return cached;
    };

    let isReadOnly: boolean;
    try {
        const stat = await vscode.workspace.fs.stat(uri);
        isReadOnly = Boolean((stat.permissions ?? 0) & vscode.FilePermission.Readonly);
    } catch {
        isReadOnly = false;
    };

    remoteReadOnlyCache.set(cacheKey, isReadOnly);
    return isReadOnly;
};

/**
 * Applies a WorkspaceEdit and reports whether it actually succeeded. Checked in two layers:
 *
 * 1. Proactively, via `isReadOnlyFile()`: a file that's read-only still lets VS Code apply the
 *    edit to the in-memory buffer — it only fails later, silently from this extension's point of
 *    view, when the user tries to save and gets VS Code's own permission-denied error. Catching it
 *    here means the user finds out immediately, from the edit they just made, instead of
 *    discovering it minutes later at save time.
 * 2. Reactively, via `applyEdit`'s own return value: VS Code returns `false` (rather than
 *    throwing) when it rejects an edit for any other reason, which a caller that just `await`s the
 *    call and moves on would otherwise miss entirely.
 *
 * Callers should check the returned boolean and skip their own follow-up (success toast,
 * forceReparse, etc.) when it's `false`.
 * @param workspaceEdit - The edit to apply
 * @param context - Short description of what was being done, used in the failure message (e.g. "add the field")
 */
export async function applyWorkspaceEdit(workspaceEdit: vscode.WorkspaceEdit, context: string): Promise<boolean> {
    const [uri] = workspaceEdit.entries()[0] ?? [];
    if (uri && (await isReadOnlyFile(uri))) {
        vscode.window.showErrorMessage(`Could not ${context} — the document is read-only.`);
        return false;
    };

    const success = await vscode.workspace.applyEdit(workspaceEdit);
    if (!success) {
        vscode.window.showErrorMessage(`Could not ${context} — the document may be read-only.`);
    };
    return success;
};
