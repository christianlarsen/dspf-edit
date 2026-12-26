/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.record-preview-panel.ts
*/

import * as vscode from 'vscode';
import { FieldsPerRecord, FieldInfo, DdsSize, DdsAttribute, AttributeWithIndicators, DdsIndicator, fieldsPerRecords, attributesFileLevel, records, getDefaultSize, getAvailableDisplayFormats, getSizeForFormat, SYSTEM_FIELD_PLACEHOLDER, groupIndicatorsByCondition, findRecord, DdsField, DdsConstant } from '../dspf-edit.model/dspf-edit.model';
import { checkForEditorAndDocument, updateTreeProvider, isMenuImageDocument } from '../dspf-edit.utils/dspf-edit.document';
import { applyWorkspaceEdit } from '../dspf-edit.utils/dspf-edit.workspace-edit';
import { applyDisplayFormatSplitEdit } from '../dspf-edit.utils/dspf-edit.display-size';
import { getBackgroundColor, getDdsColorMap, getReferencedFieldColor } from '../dspf-edit.utils/dspf-edit.preview-colors';
import { getOverlaySubfilePair, getOverlayKeepOnSwitch } from '../dspf-edit.utils/dspf-edit.overlay-settings';
import { DdsTreeProvider, DdsNode } from '../dspf-edit.providers/dspf-edit.providers';
import { ExtensionState } from '../dspf-edit.states/state';
import { HiddenGroups, PREVIEW_VIEW_TYPE, canHideGroups, hideOtherGroups, isHiddenTab, previewsInSeveralGroups, restoreGroups } from './dspf-edit.focus-layout';
import { isDefinedInSource } from '../dspf-edit.utils/dspf-edit.referenced-definition';
import { PositionedElement, planMoves, MIN_PLUS, MAX_PLUS } from '../dspf-edit.utils/dspf-edit.relative-move';
import { getMoveRelativeToFixed } from '../dspf-edit.utils/dspf-edit.move-settings';
import { LineChange, changesLines, shiftLine } from '../dspf-edit.utils/dspf-edit.line-shift';
import { getResolvedRef } from '../dspf-edit.ibmi/dspf-edit.ibmi-integration';
import { layoutSubfileInstances } from '../dspf-edit.utils/dspf-edit.subfile-layout';
import { choiceBlankLinesBefore } from '../dspf-edit.utils/dspf-edit.choice-text';
import { getDisplayType } from '../dspf-edit.utils/dspf-edit.display-type-settings';
import { resolveRecordSizeForFormat, filterForActiveFormat, pickForActiveFormat, rewriteWindowDefinition, describeRuntimeWindowPlacement, windowPositionFieldNames, WindowDefinition } from '../dspf-edit.parser/dspf-edit.parser';
import { editWindowTitleForRecord } from '../dspf-edit.commands/dspf-edit.window-title';
import { deleteUnusedWindowPositionFields } from '../dspf-edit.commands/dspf-edit.window-position-fields';
import { SubfileSettingsPanel } from './dspf-edit.subfile-settings-panel';
import { showHiddenFieldsWindow } from '../dspf-edit.commands/dspf-edit.hidden-fields-window';
import { changeWindowPositionForRecord } from '../dspf-edit.commands/dspf-edit.window-resize';
import { getConstantTextFromUser, insertNewConstant, updateExistingConstant } from '../dspf-edit.commands/dspf-edit.edit-constant';
import { addFieldAtPosition } from '../dspf-edit.commands/dspf-edit.edit-field';
import { addColorToMultipleElements } from '../dspf-edit.commands/dspf-edit.add-color';
import { addAttributeToMultipleElements } from '../dspf-edit.commands/dspf-edit.add-attribute';
import { removeElements } from '../dspf-edit.commands/dspf-edit.remove-element';
import { CopiedElement, getCopiedElements, setCopiedElements, readElementLines, placeElements, spansOverlap, pastedFieldName, pastedLines, insertPastedElements } from '../dspf-edit.commands/dspf-edit.copy-elements';
import { copyFormat, pasteFormat, getCopiedFormat } from '../dspf-edit.commands/dspf-edit.copy-format';
import { HorizontalAlignment, WindowAlignment, WINDOW_ALIGNMENTS, computeAlignedColumns, computeWindowAlignedPosition } from '../dspf-edit.utils/dspf-edit.alignment';
import { menuOptionOfConstant, findCmdPromptConstantLine, menuBottomLayout, menuLastTextRow, MenuCommandLine } from '../dspf-edit.utils/dspf-edit.menu';
import { DDS_COL, formatRowField, formatPositionNumber, getRowArea, unescapeDdsQuotes } from '../dspf-edit.utils/dspf-edit.dds-line';
import { PlacementLimits, placementRefusal } from './dspf-edit.preview-placement';
import { getMenuCommandsFor, getMenuCreateOptions, setMenuCreateOptions, menuPlacementRefusal } from '../dspf-edit.commands/dspf-edit.menu-members';
import { getIndicatorSets, saveIndicatorSet, deleteIndicatorSet } from '../dspf-edit.utils/dspf-edit.indicator-sets';
import { getEditingMask } from './dspf-edit.preview-edit-masks';
import { getFieldPlaceholderText, getDefaultValueText, fitDefaultValueText, getSystemConstantText, hasCodedLength, getContinuedFieldWidth, isChoiceField, getChoiceLayout, ChoiceOption, getChoiceOptions, getDisplayColor, hasDisplayAttribute, attributeGroupKey } from './dspf-edit.preview-field-display';
import { FunctionKeyCommand, getEffectiveFunctionKeyCommands, isSflRecordInfo, isSflCtlRecordInfo, findSflFoldToggleKeyNumber, sflInitiallyFolded, findOwnSflPagAttribute, findSubfilePageSize, findSubfileLineSpacing, findSubfilePairRecordName, getEffectiveSize } from './dspf-edit.preview-record-info';
import { WINDOW_BORDER_TOP, WINDOW_BORDER_BOTTOM, WINDOW_BORDER_LEFT, WINDOW_BORDER_RIGHT, findWindowAttribute, findWindowTitles, resolveTitleAppearance, WindowBorder, DEFAULT_WDWBORDER_CHARS, DEFAULT_WDWBORDER_COLOR, combineWdwBorderLevel, findWindowOwnerRecordName, windowOwnerOf } from './dspf-edit.preview-window';
import { PreviewMessage, PreviewMove, SOURCE_INDEPENDENT_MESSAGES, isNumber } from './dspf-edit.preview-messages';

/**
 * Item sent to the webview for rendering (a single field or constant on the screen grid).
 */
/** The DSPF-edit manual, opened by the preview's "? Manual" button. */
const MANUAL_URL = 'https://christianlarsen.github.io/dspf-edit/';

interface PreviewItem {
    kind: 'field' | 'constant';
    name: string;
    text: string;
    row: number;
    col: number;
    length: number;
    lineIndex: number;
    color: string;
    highIntensity: boolean;
    reverseImage: boolean;
    blink: boolean;
    underline: boolean;
    columnSeparator: boolean;
    nonDisplay: boolean;
    /** Row/col offset that was added to place this item, so a drag-to-move can be converted back to record-local coordinates. */
    rowOffset: number;
    colOffset: number;
    /** True when this item belongs to the record overlaid *behind* a window, not the record being previewed. */
    isBackground: boolean;
    /** False for subfile page-repeat ghosts and background items: only the "real" instance can be clicked/dragged. */
    isInteractive: boolean;
    /** On a menu image, for an option number constant ("1.", "90. Sign Off"): its command, for the tooltip. */
    menuCommand?: string;
    /** True for input-capable fields (usage I or B), shown underlined instead of boxed. Always false for constants and output-only fields. */
    isInputCapable: boolean;
    /**
     * True when `isInputCapable`'s automatic underline actually applies. False only when a
     * CHGINPDFT keyword (with no parameters) coded on the field, its record, or the file — nearest
     * level wins — has suppressed that default; a field with its own DSPATR() naming UL is always
     * exempt from that suppression (see `isDefaultUnderlineSuppressed`), so this is otherwise always
     * true for an input-capable field.
     */
    hasDefaultUnderline: boolean;
    /**
     * True when this background item shares the *same* window as the record being previewed
     * (an auto-paired SFL/SFLCTL half, or the window's owner record) rather than belonging to a
     * genuinely different record positioned behind it. The window's own opaque frame is drawn over
     * "behind" background items (they're physically covered by the window), but same-window items
     * must be drawn on top of that frame fill, since they're part of the window's own content.
     */
    sameWindow?: boolean;
    /**
     * Which record this item belongs to — only set on a background item (see `isBackground`).
     * Drives the preview's double-click-to-switch gesture: double-clicking a dimmed background
     * item (e.g. an SFL detail record's own SFLCTL header, shown behind it automatically) retargets
     * the whole preview to that record, the same as picking it in the tree.
     */
    sourceRecord?: string;
    /**
     * True for a referenced field (REFFLD/position-29 `R`) not resolved yet, and not defined in the
     * source either (see isDefinedInSource): its real type/length live in the external database field. Rendered in a distinct color with a dashed box: as a
     * single placeholder character, or at the length coded in the source when there is one (see
     * hasCodedLength), instead of pretending to know its size.
     */
    isReferenced?: boolean;
    /**
     * True only for a field whose displayed width equals its raw DDS length one-to-one — a plain
     * alphanumeric or unedited numeric field, not referenced, not a system keyword (DATE, USER...),
     * and not carrying an editing mask (EDTCDE/EDTWRD widen the display beyond the raw length).
     * Drives whether the preview offers a drag handle on its right edge to resize it.
     */
    isResizable?: boolean;
    /** For a resizable field: the shortest length its own type allows (decimals + 1 for a numeric field with decimals, else 1). */
    minLength?: number;
    /**
     * True for a genuine constant literal (same gating as `isResizable` — not a system keyword).
     * Drives whether the preview offers a *second* drag handle, on the constant's left edge, to
     * grow/shrink its *leading* blank padding instead of its trailing one.
     */
    isResizableLeft?: boolean;
    /** For a left-resizable constant: the shortest length that doesn't eat into its own non-leading-blank text (mirrors `minLength`, from the other end). */
    minLengthLeft?: number;
    /**
     * A field's real DDS length/decimals, for display in the preview's selection bar — omitted
     * for constants and for a referenced field whose real length dspf-edit has no way to read
     * (see `isReferenced`), since there's nothing true to show there.
     */
    dataLength?: number;
    decimals?: number;
    /** For a referenced field, shown in the selection bar: resolved, defined in the source (see
     * isDefinedInSource) or still pending. Undefined for any other field, and for a constant. */
    reference?: 'resolved' | 'defined' | 'pending';
    /** A field's RANGE()/COMP()/VALUES() validity checks, formatted as they read in DDS source
     * (e.g. "VALUES(0 2 4 5 7 8)"), for display in the preview's selection bar. Undefined when the
     * field has none, or for a constant. */
    validityChecks?: string;
    /**
     * Only set on an item sent in the render message's `hiddenItems` list (one whose conditioning
     * indicators aren't satisfied right now, so it isn't on the screen): the condition it would
     * show on, as it reads in DDS (e.g. "shown on 61 N62", ORed groups joined by "or"). The preview
     * draws these as dotted "ghosts" only while its "Hidden" toggle is on; then they can be clicked,
     * selected, moved and edited like any other element (issue #138), but never picked up by "Area".
     */
    hiddenReason?: string;
};

/** A rectangle in the coordinates of the canvas being drawn (the full display size). */
interface WindowFrame {
    row: number;
    col: number;
    rows: number;
    cols: number;
};

/**
 * The indicators turned on in the preview for each record (keyed by the source's URI and the
 * record), so coming back to a record shows it as it was left: another record's indicators are
 * usually different ones. Kept for the session only, also after closing the preview.
 */
const activeIndicatorsPerRecord = new Map<string, Set<number>>();

/** The indicators on for a record of the current source: the same Set every time, so changing it is remembered. */
function activeIndicatorsFor(recordName: string): Set<number> {
    const key = `${ExtensionState.lastDdsDocument?.uri.toString() ?? ''}|${recordName}`;
    let active = activeIndicatorsPerRecord.get(key);
    if (!active) {
        active = new Set();
        activeIndicatorsPerRecord.set(key, active);
    };
    return active;
};

/** A preview shortcut as written on this system's keyboard: Cmd+C on a Mac, Ctrl+C elsewhere. */
function shortcutKey(letter: string): string {
    return `${process.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+${letter}`;
};

/**
 * Read-only visual preview panel for a single DDS record.
 * Shows fields/constants positioned on a monospace grid matching the record's screen size.
 * WINDOW records are drawn at their real screen position, on a canvas sized to the full display,
 * optionally with another record overlaid behind them to see how the window sits on top of it.
 * Refreshes automatically whenever the DDS source is re-parsed.
 */
export class RecordPreviewPanel {

    /** Every open preview panel. */
    private static readonly panels: Set<RecordPreviewPanel> = new Set();
    /** The main preview panel, the one that follows the tree selection. */
    private static main: RecordPreviewPanel | undefined;
    /** The panel last opened, shown or clicked: its display format is the one tree commands use. */
    private static active: RecordPreviewPanel | undefined;
    /** The source line a click in a preview is selecting in the tree: that selection isn't the user's
     * own, so no preview follows it. Kept for a moment, as the tree reports it later. */
    private static treeSyncLine: number | undefined;
    private static treeSyncTimeout: NodeJS.Timeout | undefined;
    /** The record (document URI + record name) whose field/constant a preview click last revealed in
     * the tree. A click in a different record collapses the tree first, so only that one stays open. */
    private static treeSyncRecord: string | undefined;
    /** The editor group maximized by "focus mode", while it's on. Shared by every panel: VS Code
     * maximizes a whole group, whichever of its tabs is shown. */
    private static focusColumn: vscode.ViewColumn | undefined;
    /** What focus mode has hidden, while it's on with previews in several groups: nothing is maximized
     * then (see dspf-edit.focus-layout.ts). */
    private static hiddenGroups: HiddenGroups | undefined;
    /** Set while the groups are being hidden or put back. */
    private static changingFocus = false;
    private static focusSubscription: vscode.Disposable | undefined;

    private readonly panel: vscode.WebviewPanel;
    private recordName: string;
    private treeSubscription: vscode.Disposable | undefined;
    private treeProvider: DdsTreeProvider | undefined;
    /** Records the user has checked in the Overlay list, drawn dimmed behind the previewed record.
     * Kept when switching records within the same DDS file (see documentUri), unless the
     * "keep overlays" setting is off. */
    private overlayRecordNames: Set<string> = new Set();
    /** The DDS document the previewed record belongs to. While another one is being worked with, the
     * panel shows and edits nothing (see isForCurrentDocument): the parsed model is always the
     * current document's, so its lines and records would be taken for this one's. */
    private documentUri: string | undefined = ExtensionState.lastDdsDocument?.uri.toString();
    private indicatorsEnabled = false;
    /** The indicators on for the previewed record (see activeIndicatorsFor): the rest are off. */
    private activeIndicators: Set<number>;
    /** Simulates a subfile's SFLDROP/SFLFOLD toggle, once the user has actually clicked it — only
     * meaningful while previewing the SFLCTL (header) record, since the detail record's own preview
     * always forces folded regardless (see resolveSubfileExpanded/canToggleSubfileFold), so editing
     * it always shows every field/constant. undefined (the default) means "not yet touched", in
     * which case the header's own DDS-declared initial state applies instead (see
     * sflInitiallyFolded). true shows every row of the subfile's template ("folded"); false shows
     * only its first row ("truncated"). */
    private subfileExpandedOverride: boolean | undefined = undefined;
    private activeDisplayFormat: string | undefined;
    private lastRecordInfo: FieldsPerRecord | undefined;
    private lastSize: DdsSize | undefined;
    /** The previewed record's own items as last sent to the webview, so actions on a selection
     * (see `alignElements`) work from the exact positions and widths the user is looking at. */
    private lastItems: PreviewItem[] = [];
    /** The fields/constants hidden by their indicators in the last render (see PreviewItem.hiddenReason). */
    private lastHiddenItems: PreviewItem[] = [];
    /** The field/constant last clicked in the preview while the tree view was hidden: its tree
     * selection is synced only once the tree is shown again (see syncTreeSelection), since revealing
     * a node in a hidden tree would bring the whole Side Bar back on its own. */
    private pendingTreeSyncLine: number | undefined;
    private treeVisibilitySubscription: vscode.Disposable | undefined;
    /** Edits that moved source lines since the webview was last refreshed: what it has selected is
     * moved along with them on the next refresh, at the same time as it gets the new items. */
    private pendingLineEdits: LineChange[][] = [];
    private documentChangeSubscription: vscode.Disposable;

    /**
     * @param recordName - Name of the record to preview
     * @param ownTab - Whether it's a "Preview in New Tab" panel: always this record's, whatever is
     * selected in the tree
     */
    private constructor(recordName: string, private readonly ownTab: boolean) {
        this.recordName = recordName;
        this.activeIndicators = activeIndicatorsFor(recordName);

        this.panel = vscode.window.createWebviewPanel(
            PREVIEW_VIEW_TYPE,
            RecordPreviewPanel.titleFor(recordName, ownTab),
            // Next to the previews there are already, as another tab of their group
            { viewColumn: RecordPreviewPanel.previewsColumn() ?? vscode.ViewColumn.Beside, preserveFocus: true },
            // retainContextWhenHidden: without it, VS Code tears down the webview's live page
            // (canvas, drag state, everything) whenever it's hidden — which moving/dragging the
            // panel to a different editor group briefly does — and only reloads the static HTML on
            // return, with nothing to trigger a fresh 'render' message; the canvas just stays blank
            // until some unrelated state change (editing the document, switching records...) happens
            // to call render() again. Keeping the page alive in the background avoids that entirely.
            { enableScripts: true, retainContextWhenHidden: true }
        );

        if (ownTab) {
            // A pin on its tab, to tell it from the main preview
            const icon = (theme: string) =>
                vscode.Uri.joinPath(ExtensionState.context.extensionUri, 'assets', `preview-pin-${theme}.svg`);
            this.panel.iconPath = { light: icon('light'), dark: icon('dark') };
        };

        this.panel.webview.html = this.getHtml();

        this.panel.webview.onDidReceiveMessage(message => this.onDidReceiveMessage(message));

        RecordPreviewPanel.panels.add(this);
        this.postFocusMode();
        this.makeActive();
        this.panel.onDidChangeViewState(() => {
            if (this.panel.active) {
                this.makeActive();
            };
        });

        this.documentChangeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
            if (event.document.uri.toString() === this.documentUri && changesLines(event.contentChanges)) {
                this.pendingLineEdits.push([...event.contentChanges]);
            };
        });

        this.panel.onDidDispose(() => {
            this.documentChangeSubscription.dispose();
            this.treeSubscription?.dispose();
            this.treeVisibilitySubscription?.dispose();
            RecordPreviewPanel.panels.delete(this);
            if (RecordPreviewPanel.main === this) {
                RecordPreviewPanel.main = undefined;
            };
            if (RecordPreviewPanel.active === this) {
                RecordPreviewPanel.active = undefined;
                ExtensionState.previewDisplayFormat = undefined;
                // Whichever preview is in sight now
                const others = [...RecordPreviewPanel.panels];
                (others.find(other => other.panel.visible) ?? others[0])?.makeActive();
            };
            if (RecordPreviewPanel.panels.size === 0) {
                if (RecordPreviewPanel.hiddenGroups) {
                    void RecordPreviewPanel.showHiddenGroups();
                } else {
                    RecordPreviewPanel.setFocusColumn(undefined);
                };
            };
        });
    }

    /** The editor group the open previews are in: the active one's, or any other's. */
    private static previewsColumn(): vscode.ViewColumn | undefined {
        return (RecordPreviewPanel.active ?? [...RecordPreviewPanel.panels][0])?.panel.viewColumn;
    };

    /** Makes this the panel whose display format tree commands use. */
    private makeActive(): void {
        RecordPreviewPanel.active = this;
        ExtensionState.previewDisplayFormat = this.isForCurrentDocument() ? this.activeDisplayFormat : undefined;
    };

    /** The record's own tab ("Preview in New Tab") in the current document, if it has one. */
    private static ownTabOf(recordName: string): RecordPreviewPanel | undefined {
        return [...RecordPreviewPanel.panels].find(panel =>
            panel.ownTab && panel.recordName === recordName && panel.isForCurrentDocument());
    };

    /** Brings the panel to the front of its group, wherever that is, without taking the focus. */
    private show(): void {
        this.panel.reveal(undefined, true);
        this.makeActive();
    };

    /**
     * Shows the record's own tab, if it has one.
     * @returns Whether it has
     */
    static showOwnTab(recordName: string): boolean {
        const ownTab = RecordPreviewPanel.ownTabOf(recordName);
        ownTab?.show();
        return ownTab !== undefined;
    };

    /**
     * Opens a tab of its own for the record, leaving the other previews as they are.
     * @param recordName - Name of the record to preview
     * @param treeProvider - The tree provider, used to force a re-parse right after a drag/resize edit
     */
    static createOwnTab(recordName: string, treeProvider: DdsTreeProvider): RecordPreviewPanel {
        const created = new RecordPreviewPanel(recordName, true);
        created.treeProvider = treeProvider;
        return created;
    };

    /** Whether a tree selection comes from a click in a preview, which no preview has to follow. */
    static isTreeSync(lineIndex: number): boolean {
        return RecordPreviewPanel.treeSyncLine === lineIndex;
    };

    /**
     * Whether the main preview panel is currently open (used to decide whether tree selection changes
     * should retarget it to a different record).
     */
    static isOpen(): boolean {
        return RecordPreviewPanel.main !== undefined;
    };

    /**
     * Name of the record currently shown in the open preview panel, if any. Used to tell whether
     * a tree selection needs to retarget the panel or just highlight an item already shown in it.
     * None while the panel belongs to another document, where the same name is another record.
     */
    static getCurrentRecordName(): string | undefined {
        const main = RecordPreviewPanel.main;
        return main?.isForCurrentDocument() ? main.recordName : undefined;
    };

    /**
     * Whether the previews' "focus mode" is on (source editor's group
     * maximized away). Commands that jump the source editor to a line after an edit — normally
     * triggered from the tree view — need this to avoid undoing the maximize.
     */
    static isFocusModeActive(): boolean {
        return RecordPreviewPanel.focusColumn !== undefined || RecordPreviewPanel.hiddenGroups !== undefined;
    };

    /**
     * Moves the source editor's cursor/selection to `position` and reveals it — the "jump to what
     * was just edited" step used after tree-driven commands (move field/constant, delete, add...).
     * When the preview's focus mode is on, this deliberately skips vscode.window.showTextDocument
     * (which would surface the source editor's hidden group and undo the maximize) and just updates
     * the editor object directly instead, so the source is at the right spot whenever focus mode
     * gets turned off. Otherwise behaves as a normal "reveal and focus" jump.
     * @param editor - The source editor to reveal the position in
     * @param position - The position to move the cursor to and reveal
     */
    static async revealInSourceEditor(editor: vscode.TextEditor, position: vscode.Position): Promise<void> {
        if (RecordPreviewPanel.isFocusModeActive()) {
            editor.selection = new vscode.Selection(position, position);
            editor.revealRange(
                new vscode.Range(position, position),
                vscode.TextEditorRevealType.InCenterIfOutsideViewport
            );
            return;
        };

        await vscode.window.showTextDocument(editor.document, {
            viewColumn: editor.viewColumn,
            preserveFocus: false
        });
        editor.selection = new vscode.Selection(position, position);
        editor.revealRange(
            new vscode.Range(position, position),
            vscode.TextEditorRevealType.InCenterIfOutsideViewport
        );
        await vscode.commands.executeCommand('cursorRight');
        await vscode.commands.executeCommand('cursorLeft');
    };

    /**
     * Highlights the given source line in the record's own tab, or in the main preview panel (the persistent selection box
     * shown when clicking a field/constant), without navigating the editor or changing the
     * previewed record. Used to mirror a tree selection into the preview. No-op if no panel is open.
     * @param recordName - Record the line belongs to
     * @param lineIndex - Zero-based source line index to highlight
     */
    static selectLineIfOpen(recordName: string, lineIndex: number): void {
        (RecordPreviewPanel.ownTabOf(recordName) ?? RecordPreviewPanel.main)?.panel.webview.postMessage({ type: 'selectLine', lineIndex });
    };

    /**
     * Rebuilds and re-renders the HTML of every open preview panel — used after a preview color
     * changes (see dspf-edit.utils/dspf-edit.preview-colors.ts), since `getHtml()` only runs
     * once at construction otherwise. No-op if no panel is open.
     */
    static refreshTheme(): void {
        for (const panel of RecordPreviewPanel.panels) {
            panel.panel.webview.html = panel.getHtml();
            panel.postFocusMode();
            panel.render();
        };
    };

    /**
     * Re-renders every open preview panel after an overlay setting or the display type changes (see
     * dspf-edit.utils/dspf-edit.overlay-settings.ts and dspf-edit.display-type-settings.ts). No-op
     * if no panel is open.
     */
    static refreshOverlays(): void {
        for (const panel of RecordPreviewPanel.panels) {
            panel.render();
        };
    };

    /**
     * Gets the main preview panel, retargeting it to the given record if it already exists,
     * or creates a new one.
     * @param recordName - Name of the record to preview
     * @param treeProvider - The tree provider, used to force a re-parse right after a drag/resize edit
     */
    static getOrCreate(recordName: string, treeProvider: DdsTreeProvider): RecordPreviewPanel {
        const existing = RecordPreviewPanel.main;
        if (existing) {
            existing.recordName = recordName;
            existing.treeProvider = treeProvider;
            const fileUri = ExtensionState.lastDdsDocument?.uri.toString();
            if (fileUri !== existing.documentUri || !getOverlayKeepOnSwitch()) {
                existing.overlayRecordNames = new Set();
                existing.documentUri = fileUri;
            };
            // indicatorsEnabled (the "Indicators" toggle checkbox) and activeDisplayFormat (the
            // selected DSPSIZ format, e.g. *DS3) are deliberately NOT reset here — they're panel-wide
            // view preferences (formats are file-level, not per-record) that should stay as the user
            // left them when switching which record is previewed.
            // Each record keeps its own indicators (see activeIndicatorsFor): another record
            // usually has different ones, and coming back shows it as it was left.
            existing.activeIndicators = activeIndicatorsFor(recordName);
            existing.panel.title = RecordPreviewPanel.titleFor(recordName, false);
            // Reveal without forcing a column: the user may have moved the panel elsewhere
            // (e.g. to a bottom group), and switching records shouldn't snap it back to "Beside".
            existing.show();
            return existing;
        };

        const created = new RecordPreviewPanel(recordName, false);
        created.treeProvider = treeProvider;
        RecordPreviewPanel.main = created;
        return created;
    };

    /**
     * Registers the listener that keeps this panel in sync with tree refreshes (i.e. re-parses of the DDS source).
     * Only one subscription is kept per panel; callers may call this again safely.
     * @param onRefresh - Callback invoked whenever the tree/model is refreshed
     */
    setRefreshSource(event: vscode.Event<unknown>, onRefresh: () => void): void {
        this.treeSubscription?.dispose();
        this.treeSubscription = event(onRefresh);
    };

    /**
     * Receives the current record's data and (re-)renders the preview.
     * @param recordInfo - The record's fields/constants, or undefined if the record no longer exists
     * @param size - The record's screen size (rows/cols; window origin when it's a WINDOW record)
     */
    update(recordInfo: FieldsPerRecord | undefined, size: DdsSize | undefined): void {
        this.lastRecordInfo = recordInfo;
        this.lastSize = size;
        this.postLineShift();
        this.render();
    };

    /** Whether the previewed record belongs to the DDS document being worked with. */
    private isForCurrentDocument(): boolean {
        return ExtensionState.lastDdsDocument?.uri.toString() === this.documentUri;
    };

    /**
     * Tells the webview where the source lines are after the edits made since its last refresh, so
     * what it has selected stays the same field/constant instead of whatever is on that line now.
     */
    private postLineShift(): void {
        const edits = this.pendingLineEdits;
        this.pendingLineEdits = [];
        if (edits.length === 0) {
            return;
        };

        const move = (line: number) => edits.reduce<number | undefined>(
            (current, changes) => current === undefined ? undefined : shiftLine(current, changes), line);

        // Every line there was before the edits (at most)
        const removed = edits.flat().reduce((total, change) => total + change.range.end.line - change.range.start.line, 0);
        const lineCount = (ExtensionState.lastDdsDocument?.lineCount ?? 0) + removed;
        this.panel.webview.postMessage({
            type: 'linesShifted',
            lines: Array.from({ length: lineCount }, (_, line) => move(line) ?? null)
        });
        if (this.pendingTreeSyncLine !== undefined) {
            this.pendingTreeSyncLine = move(this.pendingTreeSyncLine);
        };
    };

    /**
     * Resolves the previewed record's current geometry (size, whether it's a window, and the
     * row/col offset that places its record-local coordinates on the screen canvas), honoring the
     * active display format. Shared by `render()` and by anything that needs to convert a screen
     * click back to a record-local position (e.g. placing a new constant).
     */
    private resolveActiveGeometry(): {
        recordInfo: FieldsPerRecord;
        size: DdsSize;
        isWindow: boolean;
        rowOffset: number;
        colOffset: number;
        minDetailRow: number | null;
        limits: PlacementLimits;
    } | null {
        const recordInfo = this.lastRecordInfo;
        if (!recordInfo || !this.lastSize) {
            return null;
        };

        const availableFormats = getAvailableDisplayFormats();

        // A previously-selected format can stop being valid for what's being previewed now — the
        // panel is reused across documents (switching which record is shown doesn't recreate it), so
        // a format kept from a different file, or one a live edit just dropped from DSPSIZ, must be
        // let go too. Left in place, the format dropdown would try to select a value with no matching
        // <option>, which a <select> just renders blank instead of falling back to any real choice.
        if (this.activeDisplayFormat && !availableFormats.some(f => f.name === this.activeDisplayFormat)) {
            this.activeDisplayFormat = undefined;
        };

        // Default to the first declared format so a record's WINDOW()/attributes conditioned per
        // format resolve consistently from the very first render, instead of showing every
        // candidate at once. The selector itself stays locked to it when the file only declares one.
        if (availableFormats.length > 0 && !this.activeDisplayFormat) {
            this.activeDisplayFormat = availableFormats[0].name;
        };
        if (RecordPreviewPanel.active === this) {
            ExtensionState.previewDisplayFormat = this.activeDisplayFormat;
        };

        // With a format actively selected, re-resolve the record's size live (it may be
        // conditioned differently per format, e.g. a WINDOW() line per format); otherwise use the
        // cached, parse-time size exactly as before.
        const size = this.activeDisplayFormat
            ? resolveRecordSizeForFormat(this.recordName, this.activeDisplayFormat)
            : this.lastSize;

        const isWindow = size.source === 'window';

        // A window is drawn at its real screen position, on a canvas sized to the full display,
        // so its own fields/constants (which are stored record-local, 1-based) need shifting by
        // its origin plus the border inset (see WINDOW_BORDER_* above): local col 1 must land on
        // originCol + WINDOW_BORDER_LEFT, so the offset itself is one less than that.
        const rowOffset = isWindow ? size.originRow + (WINDOW_BORDER_TOP - 1) : 0;
        const colOffset = isWindow ? size.originCol + (WINDOW_BORDER_LEFT - 1) : 0;

        // A subfile detail (SFL) record's own rows shouldn't be draggable up into the area already
        // occupied by its SFLCTL header's static content (labels, titles...) — that's not a valid
        // screen layout, the repeating detail area has to start below wherever the header ends.
        // Kept in absolute canvas coordinates (item.row already includes rowOffset — see buildItems'
        // `row: trueRow + rowOffset`) since that's the frame the drag-clamp code (below, and in the
        // webview) compares it against; resolveClickPosition converts its own screen click back to
        // this same absolute frame for the comparison instead of the other way around.
        let minDetailRow: number | null = null;
        if (isSflRecordInfo(recordInfo)) {
            const pairName = findSubfilePairRecordName(this.recordName);
            const headerItems = pairName ? this.buildBackgroundItemsFor(pairName) : undefined;
            if (headerItems && headerItems.length > 0) {
                minDetailRow = Math.max(...headerItems.map(item => item.row)) + 1;
            };
        };

        // A window's last line is its message line, unless WINDOW has *NOMSGLIN
        const windowInfo = isWindow ? findWindowAttribute(this.resolveWindowRecordName(), this.activeDisplayFormat) : undefined;
        const lastElementRow = windowInfo?.hasOwnMessageLine ? rowOffset + size.rows - 1 : null;

        // A subfile control record's subfile, as drawn behind it
        let subfileRows: PlacementLimits['subfileRows'] = null;
        if (isSflCtlRecordInfo(recordInfo)) {
            const sflName = findSubfilePairRecordName(this.recordName);
            const subfileItems = sflName ? this.buildBackgroundItemsFor(sflName) : undefined;
            if (subfileItems && subfileItems.length > 0) {
                subfileRows = { first: Math.min(...subfileItems.map(item => item.row)), last: Math.max(...subfileItems.map(item => item.row)) };
            };
        };

        return { recordInfo, size, isWindow, rowOffset, colOffset, minDetailRow, limits: { lastElementRow, subfileRows, rowOffset } };
    };

    /**
     * Why the previewed record's elements can't start on these rows (canvas rows), or undefined:
     * a window's message line, or a control record's subfile lines and the other side of them.
     * @param newRows - Rows the elements would start on
     * @param movedLineIndexes - Source lines of elements being moved, left out of the ones staying
     */
    private placementRefusalFor(newRows: number[], movedLineIndexes: number[] = []): string | undefined {
        const geometry = this.resolveActiveGeometry();
        if (!geometry) {
            return undefined;
        };
        const moved = new Set(movedLineIndexes);
        const otherRows = [...this.lastItems, ...this.lastHiddenItems]
            .filter(item => !item.isBackground && (item.kind === 'field' || item.kind === 'constant') && !moved.has(item.lineIndex))
            .map(item => item.row);
        return placementRefusal(geometry.limits, newRows, otherRows);
    };

    /**
     * Renders the last received record data, honoring the current overlay selection.
     * Split out from `update()` so changing the overlay (a pure view change) can re-render
     * without needing a fresh parse.
     */
    private render(): void {
        if (!this.isForCurrentDocument()) {
            this.lastItems = [];
            this.lastHiddenItems = [];
            if (RecordPreviewPanel.active === this) {
                ExtensionState.previewDisplayFormat = undefined;
            };
            const source = this.documentUri ? vscode.Uri.parse(this.documentUri).path.split('/').pop() : undefined;
            this.panel.webview.postMessage({
                type: 'notFound',
                text: source ? `${this.recordName} belongs to ${source}: go back to that source to work with it.` : undefined
            });
            return;
        };

        const geometry = this.resolveActiveGeometry();
        if (!geometry) {
            this.lastItems = [];
            this.lastHiddenItems = [];
            this.panel.webview.postMessage({ type: 'notFound' });
            return;
        };
        const { recordInfo, size, isWindow, rowOffset, colOffset, minDetailRow } = geometry;

        const availableFormats = getAvailableDisplayFormats();
        const defaultSize = this.activeDisplayFormat
            ? (getSizeForFormat(this.activeDisplayFormat) ?? getDefaultSize())
            : getDefaultSize();

        const canvasSize = isWindow ? { rows: defaultSize.rows, cols: defaultSize.cols } : { rows: size.rows, cols: size.cols };

        let hiddenItems: PreviewItem[] = [];
        let items = this.buildItems(recordInfo, rowOffset, colOffset, false, size.cols, hiddenItems);
        if (isSflRecordInfo(recordInfo)) {
            const { visibleBase, repeats } = this.buildSubfileDisplayItems(items, this.recordName, colOffset + size.cols);
            // A truncated subfile only shows its template's first row, the rest of the screen being
            // taken by repeats — so a ghost from one of the template's other rows would land on top
            // of those. Ghosts are only ever drawn for the real (first) instance, never repeated.
            if (visibleBase !== items) {
                const visibleRows = new Set(visibleBase.map(item => item.row));
                hiddenItems = hiddenItems.filter(item => visibleRows.has(item.row));
            };
            items = [...visibleBase, ...repeats];
        };
        items.push(...this.buildMenuBottomItems(items));
        this.lastItems = items;
        this.lastHiddenItems = hiddenItems;

        // Overlaid (background) records can be previewed on their own, whether or not they're
        // themselves windows, no matter what the record being previewed is. Indicator simulation
        // doesn't apply to them, so their own indicators aren't offered in the toggle list either.
        // Drawn in source order: later records over earlier ones.
        const autoOverlays = this.computeAutoOverlays();
        const checkedOverlays = this.resolveCheckedOverlays(autoOverlays);
        const backgroundItems: PreviewItem[] = [];
        for (const name of records) {
            if (name === this.recordName || !checkedOverlays.has(name)) {
                continue;
            };
            backgroundItems.push(...(this.buildBackgroundItemsFor(name) ?? []));
        };

        const availableIndicators = this.collectIndicatorNumbers(recordInfo).sort((a, b) => a - b);
        const indicatorSets = this.currentIndicatorSets();
        // The saved set that matches what's on now (only the record's own indicators count), shown selected
        const sameOn = (on: number[]) => {
            const setOn = on.filter(number => availableIndicators.includes(number));
            const nowOn = availableIndicators.filter(number => this.activeIndicators.has(number));
            return setOn.length === nowOn.length && setOn.every(number => this.activeIndicators.has(number));
        };
        const matchingIndicatorSet = indicatorSets.find(set => sameOn(set.on))?.name ?? null;

        // Referenced fields still shown as a 1-character marker (previewed record and overlays):
        // until they're resolved their real size is unknown, and so is the position of anything
        // placed "+n" after them. Counted so the preview can flag it.
        const pendingReferencedCount = new Set(
            [...items, ...backgroundItems]
                .filter(item => item.isReferenced)
                .map(item => `${item.sourceRecord ?? this.recordName}/${item.name}`)
        ).size;

        // The content area (where fields/constants live); its top-left is 1 row/col inside the border.
        const windowFrame: WindowFrame | null = isWindow
            ? { row: size.originRow + WINDOW_BORDER_TOP, col: size.originCol + WINDOW_BORDER_LEFT, rows: size.rows, cols: size.cols }
            : null;

        // The visual border itself: the content area padded out by the border widths.
        const outerFrame: WindowFrame | null = (isWindow && windowFrame)
            ? {
                row: size.originRow,
                col: size.originCol,
                rows: windowFrame.rows + WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM,
                cols: windowFrame.cols + WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT
            }
            : null;

        // A window can't be resized past the edge of the physical screen it's positioned on
        // (accounting for the border that surrounds the content area on every side).
        const maxSize = isWindow
            ? {
                rows: defaultSize.rows - size.originRow - (WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM) + 1,
                cols: defaultSize.cols - size.originCol - (WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT) + 1
            }
            : null;

        const availableRecords = records.filter(name => name !== this.recordName);
        const windowBorder = isWindow ? this.resolveWindowBorder(this.resolveWindowRecordName()) : null;
        const windowTitles = windowBorder
            ? findWindowTitles(this.recordName, this.activeDisplayFormat).map(title => resolveTitleAppearance(title, windowBorder))
            : [];
        const errorMessage = this.resolveErrorMessage(recordInfo);

        // A window reserves its own last content line as a message line unless *NOMSGLIN is coded
        // on its WINDOW() keyword (DDS reference, WINDOW keyword's MSGLIN parameter) — when that's
        // the case, an active error shows there instead of at the bottom of the physical display.
        const windowInfoForMsgLine = isWindow ? findWindowAttribute(this.resolveWindowRecordName(), this.activeDisplayFormat) : undefined;
        const errorMessageFrame = (errorMessage && windowFrame && (windowInfoForMsgLine?.hasOwnMessageLine ?? true))
            ? { row: windowFrame.row + windowFrame.rows - 1, col: windowFrame.col, cols: windowFrame.cols }
            : null;

        const sflPagAttr = isSflCtlRecordInfo(recordInfo) ? findOwnSflPagAttribute(recordInfo, this.activeDisplayFormat) : undefined;
        const sflPagMatch = sflPagAttr?.value.match(/SFLPAG\(\s*(\d+)\s*\)/i);
        const sflPag = sflPagMatch ? parseInt(sflPagMatch[1], 10) : null;

        // Function-key legend (e.g. "F3=Exit  F12=Cancel"): file-level + record-level CAxx/CFxx.
        const functionKeys = this.getVisibleFunctionKeys(this.recordName);

        this.panel.webview.postMessage({
            type: 'render',
            recordName: this.recordName,
            size: canvasSize,
            isWindow,
            windowFrame,
            // For the info label: a window placed at run time says how, instead of its drawn position
            windowPlacement: windowInfoForMsgLine?.placement === 'cursor' ? 'relative to the cursor (*DFT)'
                : windowInfoForMsgLine?.placement === 'fields' ? `at ${windowInfoForMsgLine.positionText}`
                : undefined,
            outerFrame,
            windowTitles,
            windowBorder,
            errorMessage,
            errorMessageFrame,
            sflPag,
            maxSize,
            availableRecords,
            overlayRecordNames: availableRecords.filter(name => checkedOverlays.has(name)),
            overlayLockedRecords: availableRecords.filter(name => autoOverlays.pairs.has(name) || autoOverlays.windowOwners.has(name)),
            availableIndicators,
            pendingReferencedCount,
            indicatorsEnabled: this.indicatorsEnabled,
            activeIndicators: [...this.activeIndicators],
            matchingIndicatorSet,
            availableFormats,
            activeDisplayFormat: this.activeDisplayFormat ?? null,
            minDetailRow,
            placementLimits: geometry.limits,
            items,
            hiddenItems,
            backgroundItems,
            functionKeys,
            subfileExpanded: this.resolveSubfileExpanded(),
            subfileToggleEnabled: this.canToggleSubfileFold(),
            isMenu: this.isMenu(),
            canPaste: getCopiedElements() !== undefined,
            menuOptions: this.isMenu() && ExtensionState.lastDdsDocument ? getMenuCreateOptions(ExtensionState.lastDdsDocument.uri) : null,
            // Below this row (and on row 1, column 1) a menu's text can't go: drawn hatched
            menuTextLastRow: this.isMenu() && ExtensionState.lastDdsDocument ? menuLastTextRow(getMenuCreateOptions(ExtensionState.lastDdsDocument.uri)) : null
        });
    };

    /**
     * Finds the records the preview checks in the Overlay list on its own: for the record being
     * previewed and for every record the user checked as an overlay.
     * - pairs: a subfile's other half. The SFL detail record has no header/titles of its own (those
     *   live on the SFLCTL record), and the SFLCTL record has no rows of its own. Only added if the
     *   "overlay subfile pair" setting is on; then both halves always go together, so the user
     *   can't uncheck one on its own (unchecking the half they checked removes both).
     * - windowOwners: the record(s) named by WINDOW(record-name), following the chain (e.g. SFL ->
     *   its SFLCTL's WINDOW(record-name) -> that record). That's how the window is built — the owner
     *   carries its WDWTITLE, footer text... — so these are always shown and can't be unchecked.
     *   A subfile half that merely inherited its window from the other half is never one of these:
     *   that's still the pair, governed by the setting.
     */
    private computeAutoOverlays(): { pairs: Set<string>, windowOwners: Set<string> } {
        const roots = [this.recordName, ...records.filter(name => name !== this.recordName && this.overlayRecordNames.has(name))];
        const pairOf = (name: string): string | undefined => {
            const pairName = findSubfilePairRecordName(name);
            return pairName && pairName !== name && records.includes(pairName) ? pairName : undefined;
        };

        const pairs = new Set<string>();
        const anchors: string[] = [];
        for (const root of roots) {
            anchors.push(root);
            const pair = pairOf(root);
            if (pair) {
                anchors.push(pair);
                if (getOverlaySubfilePair() && !roots.includes(pair)) {
                    pairs.add(pair);
                };
            };
        };

        const windowOwners = new Set<string>();
        for (let i = 0; i < anchors.length; i++) {
            const anchor = anchors[i];
            const owner = findWindowOwnerRecordName(anchor, this.activeDisplayFormat);
            if (owner && owner !== this.recordName && owner !== pairOf(anchor) && !windowOwners.has(owner) && records.includes(owner)) {
                windowOwners.add(owner);
                anchors.push(owner);
            };
        };

        return { pairs, windowOwners };
    };

    /**
     * The records currently checked in the Overlay list: the ones the user checked, plus the ones
     * the preview adds on its own (see computeAutoOverlays).
     * @param autoOverlays - Result of computeAutoOverlays()
     */
    private resolveCheckedOverlays(autoOverlays: { pairs: Set<string>, windowOwners: Set<string> }): Set<string> {
        return new Set([...this.overlayRecordNames, ...autoOverlays.pairs, ...autoOverlays.windowOwners]);
    };

    /**
     * Builds background (dimmed, non-interactive) items for an arbitrary record by name: figures
     * out its own offset (in case it's itself a window) and expands subfile page-repeats if it's
     * an SFL record. Used for both the manual overlay and the automatic SFL/SFLCTL pairing.
     * @param recordName - Name of the record to render as background
     */
    private buildBackgroundItemsFor(recordName: string): PreviewItem[] | undefined {
        const record = findRecord(recordName);
        if (!record) {
            return undefined;
        };

        const size = getEffectiveSize(recordName, this.activeDisplayFormat);
        const isWin = size?.source === 'window';
        const rOffset = isWin && size ? size.originRow + (WINDOW_BORDER_TOP - 1) : 0;
        const cOffset = isWin && size ? size.originCol + (WINDOW_BORDER_LEFT - 1) : 0;

        let items = this.buildItems(record, rOffset, cOffset, true, size?.cols ?? getDefaultSize().cols);
        if (isSflRecordInfo(record)) {
            const { visibleBase, repeats } = this.buildSubfileDisplayItems(items, recordName, cOffset + (size?.cols ?? getDefaultSize().cols));
            items = [...visibleBase, ...repeats];
        };

        // A same-window item (an auto-paired SFL/SFLCTL half, or the window's owner) is part of
        // the window's own content and must show through its opaque frame, unlike a genuinely
        // different record merely positioned behind the window.
        const foregroundOwner = windowOwnerOf(this.recordName, this.activeDisplayFormat);
        const sameWindow = foregroundOwner !== undefined && windowOwnerOf(recordName, this.activeDisplayFormat) === foregroundOwner;
        for (const item of items) {
            item.sameWindow = sameWindow;
            item.sourceRecord = recordName;
        };

        return items;
    };

    /**
     * Builds the preview items for a record's fields/constants, shifted by the given offset.
     * @param recordInfo - The record's fields/constants
     * @param rowOffset - Added to each field/constant's own row (0 unless this is a window's own content)
     * @param colOffset - Added to each field/constant's own col (0 unless this is a window's own content)
     * @param isBackground - Whether these items belong to the record overlaid behind a window
     * @param rowWidth - The record's own display width (window content width, or full screen width otherwise),
     * used to auto-wrap a field too long to fit on one line when it carries no CNTFLD() of its own
     * @param hiddenItems - When given, the fields/constants whose own indicators aren't satisfied are
     * built anyway (marked with `hiddenReason`, non-interactive) and collected here instead of being
     * skipped, so the preview can show them as ghosts; they never reach the returned items
     */
    private buildItems(recordInfo: FieldsPerRecord, rowOffset: number, colOffset: number, isBackground: boolean, rowWidth: number, hiddenItems?: PreviewItem[]): PreviewItem[] {
        const items: PreviewItem[] = [];

        // Indicator toggling only applies to the record being actively previewed; an overlaid
        // background record always uses the resting state (every indicator OFF), regardless of
        // what's toggled for the foreground record.
        const useLiveIndicators = this.indicatorsEnabled && !isBackground;
        const documentUri = ExtensionState.lastDdsDocument?.uri.toString();

        for (const field of recordInfo.fields) {
            if (this.activeDisplayFormat && field.displayFormat && field.displayFormat !== this.activeDisplayFormat) {
                continue;
            };
            // A field hidden by its indicators is either skipped, or built into hiddenItems instead.
            const target = this.isItemDisplayed(field.indicators, useLiveIndicators) ? items : hiddenItems;
            if (!target) {
                continue;
            };
            const hiddenReason = target === items ? undefined : this.formatShownOnCondition(field.indicators);

            const trueRow = field.row;
            const trueCol = field.col;

            if (trueRow > 0 && trueCol > 0) {
                const activeAttrs = this.getActiveAttributes(field.attributes, useLiveIndicators);
                const usageCode = (field.usage || '').trim().toUpperCase();
                // A referenced field (REFFLD/position-29 `R`) has no type/length of its own in the
                // source — they live in the external database field, which dspf-edit can't read on
                // its own — so it's shown as a single marker character instead of a guessed-width
                // placeholder, or at the length coded in the source when it has one (a plain number
                // there replaces the referenced field's length), unless its real type/length has already been resolved (via the
                // "Resolve Referenced Field" tree command), in which case it renders like any other
                // field, in its normal color — as STRSDA shows it. The reference color is only kept
                // for unresolved fields, as a cue that they still need resolving.
                const resolvedRef = field.referenced && documentUri ? getResolvedRef(documentUri, recordInfo.record, field.name, field.refOverrides) : undefined;
                // Defined in the source (length, type and decimals of its own): there's nothing the
                // database field would change on the screen, so it's drawn as any other field
                const isReferenced = field.referenced === true && !resolvedRef && !isDefinedInSource(field.refOverrides);
                // The displayed text's own length drives the item's width/hit-box (below), not the
                // parsed field length: a system keyword field (DATE, USER...) always renders at a
                // fixed width of its own, regardless of whatever the source's length column holds
                // — and an edited numeric field (EDTWRD, or EDTCDE with a standard code) is wider
                // per insert character (its decimal point, thousands commas, sign...), which
                // text.length already reflects.
                const effectiveLength = resolvedRef?.length ?? field.length;
                const rawDecimals = resolvedRef?.decimals ?? field.decimals;
                const effectiveDecimals = rawDecimals ?? 0;
                const effectiveType = resolvedRef?.type ?? field.type;
                const editingMask = getEditingMask(activeAttrs, effectiveType, field.usage, effectiveLength, effectiveDecimals, rawDecimals);
                const defaultValueText = !isReferenced ? getDefaultValueText(activeAttrs) : null;
                const text = defaultValueText !== null
                    ? fitDefaultValueText(defaultValueText, effectiveLength)
                    // Unresolved: a 1-character marker, unless its length is coded in the source
                    : isReferenced && !hasCodedLength(field.refOverrides)
                        ? getFieldPlaceholderText(field.name, field.type, field.usage, 1)
                        : getFieldPlaceholderText(field.name, effectiveType, field.usage, effectiveLength, editingMask, rawDecimals);
                const color = isReferenced
                    ? getReferencedFieldColor()
                    : getDisplayColor(activeAttrs, hasDisplayAttribute(activeAttrs, 'HI'));
                // A drag handle to resize a field only makes sense when its displayed width maps
                // 1:1 back to its raw DDS length: not a referenced field (its length lives in the
                // external database field, not this source), not a system keyword like DATE/USER
                // (fixed width, no real length column), not carrying an editing mask (EDTCDE/EDTWRD
                // widen the display for the decimal point/commas/sign beyond the raw length, and an
                // unedited signed-numeric/decimal-point-bearing field reserves its own extra
                // sign/decimal position the same way — see getUneditedNumericMask), and not
                // PSHBTNFLD (DDS requires it to be exactly length 2 — resizing it would produce
                // uncompilable DDS).
                const isInputCapable = usageCode === 'I' || usageCode === 'B';
                const isSystemField = Boolean(SYSTEM_FIELD_PLACEHOLDER[field.name.trim().toUpperCase()]);
                const isPushButtonField = activeAttrs.some(attr => /^PSHBTNFLD\b/i.test(attr.value));
                const isResizable = !field.referenced && !isSystemField && !editingMask && !isPushButtonField;
                const minLength = effectiveDecimals > 0 ? effectiveDecimals + 1 : 1;
                const baseItem = {
                    kind: 'field' as const,
                    name: field.name,
                    col: trueCol + colOffset,
                    lineIndex: field.lineIndex,
                    color,
                    highIntensity: hasDisplayAttribute(activeAttrs, 'HI'),
                    reverseImage: hasDisplayAttribute(activeAttrs, 'RI') || this.hasActiveErrorMessage(field.attributes, useLiveIndicators),
                    blink: hasDisplayAttribute(activeAttrs, 'BL'),
                    underline: hasDisplayAttribute(activeAttrs, 'UL'),
                    columnSeparator: hasDisplayAttribute(activeAttrs, 'CS'),
                    nonDisplay: hasDisplayAttribute(activeAttrs, 'ND'),
                    rowOffset,
                    colOffset,
                    isBackground,
                    isInteractive: !isBackground,
                    hiddenReason,
                    isInputCapable,
                    hasDefaultUnderline: isInputCapable && !this.isDefaultUnderlineSuppressed(recordInfo, field),
                    isReferenced,
                    isResizable,
                    minLength,
                    dataLength: isReferenced ? undefined : effectiveLength,
                    decimals: isReferenced ? undefined : effectiveDecimals,
                    validityChecks: this.formatValidityChecksForField(field.attributes),
                    reference: !field.referenced ? undefined : resolvedRef ? 'resolved' as const : isReferenced ? 'pending' as const : 'defined' as const
                };

                // CNTFLD(n) wraps a field too long for one line across multiple rows, n characters
                // per row, all starting at the same column — matching how RDi previews it — instead
                // of a single run that overflows past the record's right edge. A wrapped line's own
                // width isn't the field's real length, so it's never individually resizable.
                const continuedWidth = getContinuedFieldWidth(activeAttrs);
                // Without CNTFLD, DDS still auto-wraps a field whose length runs past the display's
                // (or window's) right edge — confirmed against real STRSDA: unlike CNTFLD's fixed
                // per-line width kept at the field's own column, this fills out the rest of the
                // current line, then wraps to column 1 using the full line width for every following
                // line, until the field's whole length is placed.
                const remainingOnFirstLine = rowWidth - trueCol + 1;
                // A selection field on a graphical display has no input field: it's drawn below, with its choices.
                const choiceField = isChoiceField(activeAttrs);
                const graphicalChoice = choiceField && getDisplayType() === 'graphical';
                if (graphicalChoice) {
                    // Nothing here: see the selection field's choices below.
                } else if (continuedWidth && continuedWidth > 0 && text.length > continuedWidth) {
                    const chunkCount = Math.ceil(text.length / continuedWidth);
                    for (let chunk = 0; chunk < chunkCount; chunk++) {
                        const chunkText = text.substr(chunk * continuedWidth, continuedWidth);
                        target.push({ ...baseItem, text: chunkText, row: trueRow + rowOffset + chunk, length: chunkText.length, isResizable: false });
                    };
                } else if (remainingOnFirstLine > 0 && text.length > remainingOnFirstLine) {
                    const firstChunkText = text.substr(0, remainingOnFirstLine);
                    target.push({ ...baseItem, text: firstChunkText, row: trueRow + rowOffset, col: trueCol + colOffset, length: firstChunkText.length, isResizable: false });

                    let consumed = remainingOnFirstLine;
                    let chunk = 1;
                    while (consumed < text.length) {
                        const chunkText = text.substr(consumed, rowWidth);
                        target.push({ ...baseItem, text: chunkText, row: trueRow + rowOffset + chunk, col: 1 + colOffset, length: chunkText.length, isResizable: false });
                        consumed += chunkText.length;
                        chunk++;
                    };
                } else {
                    target.push({ ...baseItem, text, row: trueRow + rowOffset, length: text.length });
                };

                // SNGCHCFLD/MLTCHCFLD: confirmed against STRSDA — on a text-only display the field's
                // own input box (already pushed above) sits to the left of the choice list, each
                // CHOICE() rendered as "<number>. <text>" (MLTCHCFLD lets the user type several
                // numbers into that same box; the choice list itself looks identical). On a
                // graphical display (the Configuration panel's Display Type, graphical by default)
                // there's no input box and no numbers: per the DDS reference, the field's position
                // is that of the uppermost radio button (SNGCHCFLD) or check box (MLTCHCFLD), each
                // choice's text after its own; with *NOSLTIND there are none, the text starting at
                // the field's position. The first choice then stands for the field itself — same
                // name, line, click and drag — since there's no box left to grab. The mnemonic
                // (the character after '>') is underlined there, and never shown as '>' anywhere.
                // With neither *NUMCOL nor *NUMROW coded, that's a single vertical column starting
                // on the field's own row (fillSize 1 below degenerates the row-major layout to
                // exactly that), where *SPACEB, or a choice number that doesn't follow the previous
                // one, leaves a blank line before the choice. *NUMCOL(n) fills n choices per row
                // before wrapping to the next row; *NUMROW(n) fills n choices per column before
                // starting the next column — same options, different reading order. Every column
                // uses one uniform width (the longest choice label, plus the gutter), matching how
                // SDA/RDi lay these out. Purely informational (isInteractive false) except for that
                // first graphical choice: CHOICE lines have no row/col of their own in DDS to
                // drag/reposition.
                //
                // PSHBTNFLD/PSHBTNCHC(), unlike SNGCHCFLD/MLTCHCFLD, was confirmed against STRSDA to
                // have *no* text fallback at all on a plain 5250 — the field just shows as an
                // ordinary input box, with no special handling here.
                if (choiceField) {
                    const options = getChoiceOptions(activeAttrs);
                    const layout = getChoiceLayout(activeAttrs);
                    const selectionIndicator = graphicalChoice && layout.selectionIndicators ? (layout.multiple ? '☐' : '○') : undefined;
                    const prefixOf = (option: ChoiceOption): string => graphicalChoice
                        ? (selectionIndicator ? `${selectionIndicator} ` : '')
                        : `${option.number}. `;
                    const maxLabelLength = Math.max(0, ...options.map(o => (prefixOf(o) + o.text).length));
                    const columnWidth = maxLabelLength + layout.gutter;
                    const columnMajor = layout.numRows !== undefined;
                    const fillSize = (columnMajor ? layout.numRows : layout.numCols) ?? 1;
                    const singleColumn = layout.numRows === undefined && (layout.numCols ?? 1) === 1;
                    const blankLines = singleColumn
                        ? choiceBlankLinesBefore(options.map(o => ({ number: parseInt(o.number, 10), spaceBefore: o.spaceBefore })))
                        : options.map(() => 0);
                    const choiceCol = graphicalChoice ? trueCol + colOffset : trueCol + colOffset + effectiveLength + 1;

                    let blankRows = 0;
                    options.forEach((option, index) => {
                        blankRows += blankLines[index];
                        const rowIndex = (columnMajor ? index % fillSize : Math.floor(index / fillSize)) + blankRows;
                        const colIndex = columnMajor ? Math.floor(index / fillSize) : index % fillSize;
                        const standsForField = graphicalChoice && index === 0;
                        const choiceItem = {
                            ...baseItem,
                            name: standsForField ? field.name : `${field.name}_CHOICE_${option.number}`,
                            row: trueRow + rowOffset + rowIndex,
                            lineIndex: standsForField ? field.lineIndex : option.lineIndex,
                            reverseImage: false,
                            underline: false,
                            isInteractive: standsForField ? baseItem.isInteractive : false,
                            isInputCapable: false,
                            hasDefaultUnderline: false,
                            isReferenced: false,
                            isResizable: false
                        };

                        // The mnemonic gets a piece of its own, to underline it.
                        const prefix = prefixOf(option);
                        const mnemonic = graphicalChoice ? option.mnemonicIndex : undefined;
                        const pieces = mnemonic === undefined
                            ? [{ text: prefix + option.text, underline: false }]
                            : [
                                { text: prefix + option.text.substring(0, mnemonic), underline: false },
                                { text: option.text.charAt(mnemonic), underline: true },
                                { text: option.text.substring(mnemonic + 1), underline: false }
                            ];
                        let col = choiceCol + colIndex * columnWidth;
                        for (const piece of pieces) {
                            if (piece.text.length > 0) {
                                target.push({ ...choiceItem, text: piece.text, col, length: piece.text.length, underline: piece.underline });
                            };
                            col += piece.text.length;
                        };
                    });
                };
            };
        };

        for (const constant of recordInfo.constants) {
            if (this.activeDisplayFormat && constant.displayFormat && constant.displayFormat !== this.activeDisplayFormat) {
                continue;
            };
            const target = this.isItemDisplayed(constant.indicators, useLiveIndicators) ? items : hiddenItems;
            if (!target) {
                continue;
            };
            const hiddenReason = target === items ? undefined : this.formatShownOnCondition(constant.indicators);

            const trueRow = constant.row;
            const trueCol = constant.col;

            if (trueRow > 0 && trueCol > 0) {
                const activeAttrs = this.getActiveAttributes(constant.attributes, useLiveIndicators);
                // Same reasoning as the field loop above: a bare system keyword (DATE, USER...)
                // renders at its own fixed width, not the raw constant text's length.
                const systemConstantText = getSystemConstantText(constant.name, activeAttrs);
                const isSystemConstant = systemConstantText !== undefined;
                // A quote coded twice inside the literal ('') shows once.
                const text = systemConstantText ?? unescapeDdsQuotes(constant.name);
                target.push({
                    kind: 'constant',
                    name: constant.name,
                    text,
                    row: trueRow + rowOffset,
                    col: trueCol + colOffset,
                    length: text.length,
                    lineIndex: constant.lineIndex,
                    color: getDisplayColor(activeAttrs, hasDisplayAttribute(activeAttrs, 'HI')),
                    highIntensity: hasDisplayAttribute(activeAttrs, 'HI'),
                    reverseImage: hasDisplayAttribute(activeAttrs, 'RI'),
                    blink: hasDisplayAttribute(activeAttrs, 'BL'),
                    underline: hasDisplayAttribute(activeAttrs, 'UL'),
                    columnSeparator: hasDisplayAttribute(activeAttrs, 'CS'),
                    nonDisplay: hasDisplayAttribute(activeAttrs, 'ND'),
                    rowOffset,
                    colOffset,
                    isBackground,
                    isInteractive: !isBackground,
                    hiddenReason,
                    isInputCapable: false,
                    hasDefaultUnderline: false,
                    // A constant has no LENGTH keyword of its own in DDS — its width *is* its quoted
                    // literal's character count — so it's only resizable when it's a genuine literal
                    // (not a bare system keyword like DATE/USER, whose real display text isn't its
                    // stored name at all). Shrinking below its own trimmed (non-blank) text is never
                    // offered — only trailing blank padding can be added/removed.
                    isResizable: !isSystemConstant,
                    minLength: Math.max(text.replace(/\s+$/, '').length, 1),
                    isResizableLeft: !isSystemConstant,
                    minLengthLeft: Math.max(text.replace(/^\s+/, '').length, 1),
                    menuCommand: isBackground ? undefined : this.menuCommandForConstant(constant.name)
                });
            };
        };

        // Even with indicators resolved (live or resting-state), two genuinely unconditioned
        // items (or ones whose conditions aren't perfectly complementary) could still land on the
        // exact same spot — keep only the first-defined one so they don't render stacked.
        return this.dedupByPosition(items);
    };

    /**
     * Describes the indicator condition a hidden field/constant would show on, as it reads in DDS
     * ("61 N62"; ORed groups joined by "or"), for the preview's tooltip on its ghost.
     * @param indicators - The item's own indicators
     */
    private formatShownOnCondition(indicators: DdsIndicator[] | undefined): string {
        const groups = groupIndicatorsByCondition(indicators).map(group =>
            group.map(ind => (ind.active ? '' : 'N') + String(ind.number).padStart(2, '0')).join(' ')
        );
        return 'shown on ' + groups.join(' or ');
    };

    /**
     * Checks whether a field/constant's own line-level indicators (columns 7-15, e.g. "61"/"N61")
     * are satisfied. Indicators sharing the same `group` (all those coded on one line, plus any
     * ANDed onto it via 'A'-continuation lines) are ANDed together; different groups (started by an
     * 'O'-continuation line) are ORed — matching real DDS conditioning. Indicators with no `group`
     * (the common case: a single, non-continued line) are all treated as one group. With live
     * indicators, checks them against the currently toggled-on set. Otherwise, uses the resting
     * state — every indicator assumed OFF — so only unconditioned items and negated ("N")
     * conditions show; this is what makes mutually-exclusive alternates (e.g. one shown on "61",
     * another on "N61") resolve to a single, deterministic one even when they don't happen to share
     * the same screen position. No indicators at all means "always shown".
     * @param indicators - The item's own indicators
     * @param useLiveIndicators - Whether to check against the toggled-on indicator set, or assume all OFF
     */
    private isItemDisplayed(indicators: DdsIndicator[] | undefined, useLiveIndicators: boolean): boolean {
        if (!indicators || indicators.length === 0) {
            return true;
        };

        const satisfies = (ind: DdsIndicator) =>
            useLiveIndicators ? this.activeIndicators.has(ind.number) === ind.active : !ind.active;

        return groupIndicatorsByCondition(indicators).some(group => group.every(satisfies));
    };

    /**
     * Filters a field/constant's own COLOR()/DSPATR() attributes the same way visibility is
     * filtered: attributes conditioned on a display format other than the active one are dropped
     * first; then, ones whose own indicators aren't satisfied (checked live or against the resting
     * state — see isItemDisplayed) are dropped too. If more than one candidate for the same
     * keyword still remains (e.g. two unconditioned COLOR() lines), keeps just the first-defined one.
     * @param attributes - The field/constant's own attributes
     * @param useLiveIndicators - Whether to check against the toggled-on indicator set, or assume all OFF
     */
    private getActiveAttributes(attributes: AttributeWithIndicators[], useLiveIndicators: boolean): AttributeWithIndicators[] {
        const forFormat = filterForActiveFormat(attributes, this.activeDisplayFormat);
        const displayed = forFormat.filter(attr => this.isItemDisplayed(attr.indicators, useLiveIndicators));

        const seen = new Set<string>();
        const result: AttributeWithIndicators[] = [];
        for (const attr of displayed) {
            const key = attributeGroupKey(attr.value);
            if (seen.has(key)) {
                continue;
            };
            seen.add(key);
            result.push(attr);
        };
        return result;
    };

    /**
     * Resolves whether an input-capable field's automatic default underline is currently suppressed
     * by CHGINPDFT. Per the DDS reference, a bare CHGINPDFT (no parameters) removes the underline
     * that input-capable fields otherwise get by default; CHGINPDFT with parameters only adds the
     * listed attributes and leaves the default underline untouched — so only the bare form is
     * treated as suppressing it here. Indicators are never valid on CHGINPDFT, so — unlike
     * DSPATR()/COLOR() — there's no live/resting-state distinction: whichever level is nearest
     * (field, then record, then file — a lower level always overrides a higher one, same as real
     * DDS) decides unconditionally. A field that codes its own DSPATR() naming UL is exempt: the
     * manual is explicit that CHGINPDFT can't control underlining for such a field, so its own
     * (possibly indicator-conditioned) DSPATR(UL) is the sole authority there — already reflected in
     * the `underline` field, independent of this default.
     * @param recordInfo - The field's own record
     * @param field - The field to check
     */
    private isDefaultUnderlineSuppressed(recordInfo: FieldsPerRecord, field: FieldInfo): boolean {
        const ownsUnderlineAttr = field.attributes?.some(attr => /^DSPATR\(.*\bUL\b.*\)$/i.test(attr.value.trim()));
        if (ownsUnderlineAttr) {
            return false;
        };

        const findChginpdft = (attributes: { value: string; displayFormat?: string }[] | undefined) =>
            filterForActiveFormat(attributes ?? [], this.activeDisplayFormat)
                .find(attr => /^CHGINPDFT(\(|$)/i.test(attr.value.trim()));

        const nearest = findChginpdft(field.attributes) ?? findChginpdft(recordInfo.attributes) ?? findChginpdft(attributesFileLevel);
        return nearest !== undefined && nearest.value.trim().toUpperCase() === 'CHGINPDFT';
    };

    /**
     * Resolves the function keys to show in the preview's legend for a record: every distinct key
     * number among its candidate CAxx/CFxx commands (see `getEffectiveFunctionKeyCommands` — record
     * overriding file), narrowed to the active display format. Unlike a field/constant, a key stays
     * in the legend even when its own indicator condition currently isn't satisfied — it's still
     * *defined*, just not presently enabled — so the caller can render it dimmed; `active` says
     * whether at least one of that key's candidates (there can be more than one — indicator-ANDed,
     * OR'd alternates, or just unconditioned) is currently satisfied (live simulation, same check
     * used everywhere else conditionable in the preview). When more than one candidate exists for a
     * number, the active one's description is shown (falling back to the first candidate's when
     * none currently apply).
     * @param recordName - Name of the record being previewed
     */
    private getVisibleFunctionKeys(recordName: string): { key: string; description: string; active: boolean; isSflDrop: boolean; responseIndicator?: string }[] {
        const forFormat = filterForActiveFormat(getEffectiveFunctionKeyCommands(recordName, this.activeDisplayFormat), this.activeDisplayFormat);
        const sflDropKeyNumber = findSflFoldToggleKeyNumber(recordName, this.activeDisplayFormat);

        const byKeyNumber = new Map<string, FunctionKeyCommand[]>();
        for (const cmd of forFormat) {
            const candidates = byKeyNumber.get(cmd.keyNumber);
            if (candidates) {
                candidates.push(cmd);
            } else {
                byKeyNumber.set(cmd.keyNumber, [cmd]);
            };
        };

        // HELP/PAGEDOWN/PAGEUP map to a dedicated keyboard key, not an Fnn slot, so they get their
        // own label instead of the `F${n}` numbered ones — sorted after all numbered keys, in the
        // order a 5250 keyboard lays them out (Help, then the two Page/Roll keys).
        const NAMED_KEY_LABELS: Record<string, string> = { HELP: 'Help', PAGEUP: 'Page Up', PAGEDOWN: 'Page Down' };
        const NAMED_KEY_ORDER: Record<string, number> = { HELP: 1000, PAGEUP: 1001, PAGEDOWN: 1002 };
        const sortValue = (keyNumber: string): number => NAMED_KEY_ORDER[keyNumber] ?? parseInt(keyNumber, 10);

        const entries = [...byKeyNumber.entries()].sort((a, b) => sortValue(a[0]) - sortValue(b[0]));

        return entries.map(([keyNumber, candidates]) => {
            const activeCandidate = candidates.find(cmd => this.isItemDisplayed(cmd.indicators, this.indicatorsEnabled));
            const chosen = activeCandidate ?? candidates[0];
            return {
                key: NAMED_KEY_LABELS[keyNumber] ?? `F${parseInt(keyNumber, 10)}`,
                description: chosen.description,
                active: Boolean(activeCandidate),
                isSflDrop: keyNumber === sflDropKeyNumber,
                responseIndicator: chosen.responseIndicator
            };
        });
    };

    /**
     * Formats a field's RANGE()/COMP()/VALUES() validity checks for the preview's selection bar,
     * exactly as they read in DDS source (e.g. "VALUES(0 2 4 5 7 8)"), joined with ", " when more
     * than one is coded. Shown unconditionally (not gated by indicators, unlike DSPATR/COLOR/ERRMSG
     * elsewhere in this file) since a validity check's own indicator only controls whether the check
     * is *enforced*, not something the 5250 ever visibly toggles — the point here is just letting the
     * user see what values the field accepts.
     */
    private formatValidityChecksForField(attributes: AttributeWithIndicators[]): string | undefined {
        const checks = filterForActiveFormat(attributes, this.activeDisplayFormat)
            .map(attr => attr.value)
            .filter(value => /^(RANGE|COMP|VALUES)\([^)]+\)$/.test(value));

        return checks.length > 0 ? checks.join(', ') : undefined;
    };

    /**
     * Whether a field's own ERRMSG()/ERRMSGID() is currently active (its conditioning indicator
     * satisfied) — the field it's attached to is shown in reverse image while its error is in
     * effect, same as a real 5250 highlights the field an error message refers to. ERRMSGID behaves
     * identically to ERRMSG here: the manual gives them equal standing as "the" error-message
     * keywords for a field, differing only in where the message text comes from (inline literal vs.
     * a message file this extension can't read).
     */
    private hasActiveErrorMessage(attributes: AttributeWithIndicators[], useLiveIndicators: boolean): boolean {
        const forFormat = filterForActiveFormat(attributes, this.activeDisplayFormat);
        return forFormat.some(attr => /^ERRMSG(ID)?\(/i.test(attr.value) && this.isItemDisplayed(attr.indicators, useLiveIndicators));
    };

    /**
     * Finds the record's currently-active ERRMSG()/ERRMSGID() message, if any: an ERRMSG/ERRMSGID
     * keyword (record-level, or on one of the record's own fields/constants) whose own conditioning
     * indicator is satisfied by the indicator simulation — same gating already used for
     * COLOR()/DSPATR() via isItemDisplayed. ERRMSGID's own real message text lives in an external
     * message file this extension has no access to, so it's shown as a placeholder naming the
     * message ID and file instead of fabricating text. Falls back to the SFLCTL record's own
     * SFLMSG() (a subfile message) when neither is active, matching the DDS manual's stated priority
     * (ERRMSG, then ERRMSGID, then SFLMSG) and its requirement that SFLDSP be in effect for SFLMSG to
     * be processed. Shown on the display's message line (the bottom row) like a real 5250
     * error/subfile message, in white.
     */
    private resolveErrorMessage(recordInfo: FieldsPerRecord): { text: string } | null {
        const candidates: { value: string; indicators?: DdsIndicator[]; displayFormat?: string }[] = [
            ...(recordInfo.attributes ?? []),
            ...recordInfo.fields.flatMap(field => field.attributes),
            ...recordInfo.constants.flatMap(constant => constant.attributes)
        ];

        const displayed = filterForActiveFormat(candidates, this.activeDisplayFormat)
            .filter(attr => this.isItemDisplayed(attr.indicators, this.indicatorsEnabled));

        for (const attr of displayed) {
            const errmsgMatch = attr.value.match(/^ERRMSG\('([^']+)'\s*(\d{2})?\)$/);
            if (errmsgMatch) {
                return { text: errmsgMatch[1] };
            };
        };

        for (const attr of displayed) {
            const errmsgidMatch = attr.value.match(/^ERRMSGID\(\s*(\S+)\s+(\S+)/i);
            if (errmsgidMatch) {
                return { text: `Message ${errmsgidMatch[1]} in ${errmsgidMatch[2]} (text not available in preview)` };
            };
        };

        const recordAttrs = filterForActiveFormat(recordInfo.attributes ?? [], this.activeDisplayFormat);
        const sflDsp = recordAttrs.find(attr => attr.value === 'SFLDSP');
        const sflDspActive = sflDsp ? this.isItemDisplayed(sflDsp.indicators, this.indicatorsEnabled) : false;
        if (sflDspActive) {
            for (const attr of displayed) {
                const sflmsgMatch = attr.value.match(/^SFLMSG\('([^']+)'\s*(\d{2})?\)$/);
                if (sflmsgMatch) {
                    return { text: sflmsgMatch[1] };
                };
            };
        };
        return null;
    };

    /**
     * Keeps only the first (lowest lineIndex) item at each exact (row, col), so alternate
     * constants/fields that occupy the same spot don't render stacked on top of each other.
     */
    private dedupByPosition(items: PreviewItem[]): PreviewItem[] {
        const bestByPosition = new Map<string, PreviewItem>();

        for (const item of items) {
            const key = item.row + ',' + item.col;
            const existing = bestByPosition.get(key);
            if (!existing || item.lineIndex < existing.lineIndex) {
                bestByPosition.set(key, item);
            };
        };

        const kept = new Set(bestByPosition.values());
        return items.filter(item => kept.has(item));
    };

    /**
     * Collects the distinct indicator numbers referenced by a record's own fields/constants, and
     * its own record-level attributes (e.g. a record-level ERRMSG()) — used to populate the
     * indicator toggle list in the toolbar.
     */
    /** The indicator sets saved for the previewed record of the current source. */
    private currentIndicatorSets() {
        const source = ExtensionState.lastDdsDocument?.uri;
        return source ? getIndicatorSets(source, this.recordName) : [];
    };

    /**
     * Turns on the given indicators (a saved set's, or all of them), and off every other one.
     * Indicators the record no longer has are left out.
     */
    private setActiveIndicators(on: number[]): void {
        const available = this.lastRecordInfo ? this.collectIndicatorNumbers(this.lastRecordInfo) : [];
        // Changed in place: it's the Set remembered for this record (see activeIndicatorsFor)
        this.activeIndicators.clear();
        for (const number of on) {
            if (available.includes(number)) {
                this.activeIndicators.add(number);
            };
        };
        this.renderRecord();
    };

    /** Re-renders every panel showing this record: they share the indicators that are on. */
    private renderRecord(): void {
        for (const panel of RecordPreviewPanel.panels) {
            if (panel.recordName === this.recordName && panel.documentUri === this.documentUri) {
                panel.render();
            };
        };
    };

    /**
     * The ⋮ menu next to the Indicators toggle: the record's saved sets first (picking one turns
     * its indicators on and the rest off; its trash button deletes it, and the menu stays open),
     * then turning every indicator on or off, and saving the indicators on now as a set.
     */
    private async showIndicatorMenu(): Promise<void> {
        const source = ExtensionState.lastDdsDocument?.uri;
        if (!this.lastRecordInfo || !source) {
            return;
        };
        const recordName = this.recordName;
        const available = this.collectIndicatorNumbers(this.lastRecordInfo).sort((a, b) => a - b);
        const describeOn = (on: number[]) => on.length > 0 ? `on: ${on.map(number => String(number).padStart(2, '0')).join(', ')}` : 'all off';
        const deleteButton: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Delete this set' };

        type MenuItem = vscode.QuickPickItem & { setName?: string; run?: () => void | Promise<void> };
        const buildItems = (): MenuItem[] => {
            const sets = getIndicatorSets(source, recordName);
            const nowOn = available.filter(number => this.activeIndicators.has(number));
            const isOnNow = (on: number[]) => {
                const setOn = on.filter(number => available.includes(number));
                return setOn.length === nowOn.length && setOn.every(number => this.activeIndicators.has(number));
            };
            const items: MenuItem[] = [];
            if (sets.length > 0) {
                items.push({ label: 'Saved sets', kind: vscode.QuickPickItemKind.Separator });
                for (const set of sets) {
                    items.push({
                        label: `${isOnNow(set.on) ? '$(check)' : '$(blank)'} ${set.name}`,
                        description: describeOn(set.on.filter(number => available.includes(number))),
                        buttons: [deleteButton],
                        setName: set.name,
                        run: () => this.setActiveIndicators(set.on)
                    });
                };
            };
            items.push({ label: 'Indicators', kind: vscode.QuickPickItemKind.Separator });
            if (nowOn.length < available.length) {
                items.push({ label: 'All Indicators On', description: 'turn on every indicator of this record', run: () => this.setActiveIndicators(available) });
            };
            if (nowOn.length > 0) {
                items.push({ label: 'All Indicators Off', description: 'turn off every indicator of this record', run: () => this.setActiveIndicators([]) });
            };
            items.push({ label: 'Save Indicator Set...', description: `save the indicators as they are now (${describeOn(nowOn)})`, run: () => this.saveCurrentIndicatorSet() });
            return items;
        };

        const quickPick = vscode.window.createQuickPick<MenuItem>();
        quickPick.title = `Indicators (${recordName})`;
        quickPick.placeholder = 'Pick a saved set, or what to do';
        quickPick.items = buildItems();

        quickPick.onDidTriggerItemButton(async event => {
            if (event.button === deleteButton && event.item.setName !== undefined) {
                await deleteIndicatorSet(source, recordName, event.item.setName);
                quickPick.items = buildItems();
                this.render();
            };
        });
        quickPick.onDidAccept(() => {
            const picked = quickPick.selectedItems[0];
            quickPick.hide();
            void picked?.run?.();
        });
        quickPick.onDidHide(() => quickPick.dispose());
        quickPick.show();
    };

    /** Asks for a name and saves the indicators on now as a set of the previewed record. */
    private async saveCurrentIndicatorSet(): Promise<void> {
        const source = ExtensionState.lastDdsDocument?.uri;
        if (!source || !this.lastRecordInfo) {
            return;
        };
        const recordName = this.recordName;
        const available = this.collectIndicatorNumbers(this.lastRecordInfo);
        const on = available.filter(number => this.activeIndicators.has(number)).sort((a, b) => a - b);
        const existing = getIndicatorSets(source, recordName);
        const describeOn = (numbers: number[]) => numbers.length > 0
            ? `on: ${numbers.map(number => String(number).padStart(2, '0')).join(', ')}, the rest off`
            : 'all off';

        const name = (await vscode.window.showInputBox({
            title: `Save Indicator Set (${recordName})`,
            prompt: `A name for the indicators as they are now (${describeOn(on)})`,
            placeHolder: 'e.g. New customer, Change mode, Error',
            value: existing.find(set => set.on.join() === on.join())?.name ?? '',
            validateInput: value => value.trim() ? undefined : 'Type a name for the set.'
        }))?.trim();
        if (!name) {
            return;
        };

        const replaced = existing.find(set => set.name === name);
        if (replaced && replaced.on.join() !== on.join()) {
            const answer = await vscode.window.showWarningMessage(
                `Record ${recordName} already has a set named "${name}" (${describeOn(replaced.on)}). Replace it?`,
                { modal: true },
                'Replace'
            );
            if (answer !== 'Replace') {
                return;
            };
        };

        await saveIndicatorSet(source, recordName, name, on);
        this.render();
    };

    private collectIndicatorNumbers(recordInfo: FieldsPerRecord): number[] {
        const numbers = new Set<number>();
        for (const attr of recordInfo.attributes ?? []) {
            for (const ind of attr.indicators ?? []) {
                numbers.add(ind.number);
            };
        };
        for (const field of recordInfo.fields) {
            for (const ind of field.indicators ?? []) {
                numbers.add(ind.number);
            };
            for (const attr of field.attributes) {
                for (const ind of attr.indicators ?? []) {
                    numbers.add(ind.number);
                };
            };
        };
        for (const constant of recordInfo.constants) {
            for (const ind of constant.indicators ?? []) {
                numbers.add(ind.number);
            };
            for (const attr of constant.attributes) {
                for (const ind of attr.indicators ?? []) {
                    numbers.add(ind.number);
                };
            };
        };
        return [...numbers];
    };

    /**
     * Whether the fold/truncate toggle is offered at all: only while previewing the SFLCTL (header)
     * record, never while previewing the SFL detail record itself — the detail's own preview always
     * shows every row instead (see resolveSubfileExpanded), so every field/constant stays visible and
     * editable, and there's never a "was it hidden or did I really drag it there" question when
     * moving one. Previewing the header shows the detail as a (non-interactive) background pairing,
     * where toggling between truncated and folded is purely visual and doesn't touch draggability.
     */
    private canToggleSubfileFold(): boolean {
        const record = findRecord(this.recordName);
        return !record || !isSflRecordInfo(record);
    };

    /** The panel's tab title: "Preview: RECORD", or "Preview: MENU (menu)" for a menu image. A
     * record's own tab only has the name, to tell it from the main one. */
    private static titleFor(recordName: string, ownTab: boolean): string {
        const document = ExtensionState.lastDdsDocument;
        const name = document && isMenuImageDocument(document) ? `${recordName} (menu)` : recordName;
        return ownTab ? name : `Preview: ${name}`;
    };

    /**
     * True when the previewed source is a menu image (MNUDDS). As in SDA, a menu only takes
     * constants (with colors and attributes): no new fields, no indicators, one fixed 24x80 size.
     */
    private isMenu(): boolean {
        const document = ExtensionState.lastDdsDocument;
        return !!document && isMenuImageDocument(document);
    };

    /**
     * On a menu image, the command line the created menu adds at the bottom of the display
     * ("===>"), as the CRTMNU options chosen in the preview's toolbar would show it — see
     * menuBottomLayout. Its place is fixed: moving the prompt constant doesn't move it. It isn't
     * in the source, so it can't be selected or moved.
     * @param items - The record's items, to check the prompt constant is in this record
     */
    private buildMenuBottomItems(items: PreviewItem[]): PreviewItem[] {
        const document = ExtensionState.lastDdsDocument;
        // Only on a menu image with its "Selection or command" prompt (the record of the menu)
        if (!document || !isMenuImageDocument(document)) {
            return [];
        };
        const promptLine = findCmdPromptConstantLine(document.getText().split(/\r?\n/));
        if (!items.some(item => item.isInteractive && item.lineIndex === promptLine)) {
            return [];
        };

        const colors = getDdsColorMap();
        return menuBottomLayout(getMenuCreateOptions(document.uri)).map(part => ({
            kind: 'constant',
            name: part.kind === 'keys' ? 'Function keys' : 'Command line',
            text: part.text,
            row: part.row,
            col: part.col,
            length: part.length,
            lineIndex: -1,
            color: part.kind === 'keys' ? colors.BLU : colors.GRN,
            highIntensity: false,
            reverseImage: false,
            blink: false,
            underline: part.kind === 'entry',
            columnSeparator: false,
            nonDisplay: false,
            rowOffset: 0,
            colOffset: 0,
            isBackground: false,
            isInteractive: false,
            isInputCapable: false,
            hasDefaultUnderline: false
        }));
    };

    /**
     * On a menu image, why any of these placements can't be done (the rows the created menu keeps
     * for itself, see menuPlacementRefusal); undefined if they all can, or if it isn't a menu.
     * @param placements - Where each element would go; lineIndex for one that already exists
     */
    private menuPlacementRefusalFor(placements: Array<{ lineIndex?: number; row: number; col: number }>): string | undefined {
        const document = ExtensionState.lastDdsDocument;
        if (!document || !this.isMenu()) {
            return undefined;
        };
        for (const placement of placements) {
            const refusal = menuPlacementRefusal(document, placement.lineIndex, placement.row, placement.col);
            if (refusal) {
                return refusal;
            };
        };
        return undefined;
    };

    /**
     * On a menu image, the tooltip line for a constant that shows an option number ("1.", "10.",
     * "90. Sign Off"): that option's command from the menu's commands member (MENUQQ).
     * Undefined for any other constant, or while the commands member is still being read.
     */
    private menuCommandForConstant(constantName: string): string | undefined {
        const document = ExtensionState.lastDdsDocument;
        if (!document || !isMenuImageDocument(document)) {
            return undefined;
        };
        const option = menuOptionOfConstant(constantName.replace(/^'([\s\S]*)'$/, '$1'));
        if (option === undefined) {
            return undefined;
        };
        const menuCommands = getMenuCommandsFor(document);
        if (!menuCommands) {
            return undefined;
        };
        const command = menuCommands.commands.find(c => c.option === option);
        return command ? `Option ${option}: ${command.command}` : `Option ${option}: no command`;
    };

    /**
     * Resolves whether a subfile's fold/truncate simulation is currently "folded": always folded
     * while previewing the SFL detail record directly, so every field/constant stays visible and
     * editable at a glance (see `canToggleSubfileFold` — folding is never offered there in the first
     * place, precisely so it can never be anything else). While previewing the SFLCTL (header)
     * record, it's whatever the user last explicitly toggled to (`subfileExpandedOverride`),
     * persisting across which record is being previewed — same as the Indicators toggle — or, before
     * the user has touched it at all, the DDS-declared initial state (see sflInitiallyFolded:
     * SFLFOLD starts folded, SFLDROP alone starts truncated).
     */
    private resolveSubfileExpanded(): boolean {
        if (!this.canToggleSubfileFold()) {
            return true;
        };
        return this.subfileExpandedOverride ?? sflInitiallyFolded(this.recordName);
    };

    /**
     * Builds a subfile's actually-displayed base row(s) plus its repeating page rows (SFLPAG),
     * stacked downward. The repeats are display-only: dragging/clicking always targets the single
     * real source line, so only the base instance stays interactive.
     *
     * Accounts for the simulated truncated/folded state (see `resolveSubfileExpanded`): folded shows
     * `baseItems` as-is, `SFLPAG` times, each instance the record's full (multi-row) height — per
     * the DDS reference, that's exactly what SFLPAG counts. Truncated instead shows only each
     * instance's first template row, one screen row apart instead of the full row span — since that
     * uses the same total screen space one row at a time rather than several, proportionally more
     * instances fit in it (`SFLPAG` times however many rows a folded instance spans), matching "more
     * records are displayed [truncated] than are specified on SFLPAG" in the reference.
     *
     * A horizontal subfile (SFLLIN on the control record) places the instances in columns instead
     * of a single stack — see `layoutSubfileInstances`.
     * @param baseItems - The subfile's own items, as built for its first (real) row, at full height
     * @param recordName - Name of the subfile (SFL) record
     * @param maxCol - Last usable screen column (absolute, canvas coordinates): the screen's width, or the window's right edge
     */
    private buildSubfileDisplayItems(baseItems: PreviewItem[], recordName: string, maxCol: number): { visibleBase: PreviewItem[]; repeats: PreviewItem[] } {
        if (baseItems.length === 0) {
            return { visibleBase: baseItems, repeats: [] };
        };

        const rows = baseItems.map(item => item.row);
        const minRow = Math.min(...rows);
        const foldedRowSpan = Math.max(...rows) - minRow + 1;

        const truncated = !this.resolveSubfileExpanded() && findSflFoldToggleKeyNumber(recordName, this.activeDisplayFormat) !== undefined;
        const visibleBase = truncated ? baseItems.filter(item => item.row === minRow) : baseItems;
        const rowSpan = truncated ? 1 : foldedRowSpan;

        const sflPag = findSubfilePageSize(recordName, this.activeDisplayFormat);
        if (!sflPag || sflPag <= 1) {
            return { visibleBase, repeats: [] };
        };

        const pageCount = truncated ? sflPag * foldedRowSpan : sflPag;

        const spacing = findSubfileLineSpacing(recordName, this.activeDisplayFormat);
        const horizontal = spacing === undefined ? undefined : {
            minCol: Math.min(...visibleBase.map(item => item.col)),
            maxEnd: Math.max(...visibleBase.map(item => item.col + item.length - 1)),
            spacing,
            maxCol
        };

        const repeats: PreviewItem[] = [];
        for (const { rowOffset, colOffset } of layoutSubfileInstances(pageCount, rowSpan, horizontal).slice(1)) {
            for (const item of visibleBase) {
                repeats.push({ ...item, row: item.row + rowOffset, col: item.col + colOffset, isInteractive: false });
            };
        };

        return { visibleBase, repeats };
    };

    /**
     * Handles a message posted from the webview (see PreviewMessage): each one goes to the method
     * that does it.
     */
    private async onDidReceiveMessage(message: PreviewMessage): Promise<void> {
        // The panel of another document: only what doesn't depend on the source
        if (!this.isForCurrentDocument() && !SOURCE_INDEPENDENT_MESSAGES.includes(message?.type)) {
            this.render();
            return;
        };

        switch (message?.type) {
            // MENUS
            case 'openMenuCommands':
                if (ExtensionState.lastDdsDocument && this.isMenu() && !RecordPreviewPanel.isFocusModeActive()) {
                    await vscode.commands.executeCommand('dspf-edit.menu-commands', ExtensionState.lastDdsDocument.uri);
                };
                return;
            case 'compileMenu':
                if (ExtensionState.lastDdsDocument && this.isMenu()) {
                    await vscode.commands.executeCommand('dspf-edit.compile-menu', ExtensionState.lastDdsDocument.uri);
                };
                return;
            case 'setMenuOptions':
                if (ExtensionState.lastDdsDocument && this.isMenu()) {
                    await this.setMenuOptions(ExtensionState.lastDdsDocument.uri, message.commandLine, message.functionKeys);
                };
                return;

            // SOURCE NAVIGATION AND UNDO
            case 'navigate':
                if (isNumber(message.lineIndex)) {
                    await this.navigateToLine(message.lineIndex);
                };
                return;
            case 'undo':
            case 'redo':
                await this.undoInSource(message.type);
                return;

            // MOVING AND RESIZING ELEMENTS
            case 'move':
                if (Array.isArray(message.moves)) {
                    await this.moveElementsIfAllowed(message.moves);
                };
                return;
            case 'resizeField':
                if (isNumber(message.lineIndex) && isNumber(message.newLength)) {
                    await this.resizeField(message.lineIndex, message.newLength);
                };
                return;
            case 'resizeConstant':
                if (isNumber(message.lineIndex) && isNumber(message.newLength)) {
                    await this.resizeConstant(message.lineIndex, message.newLength);
                };
                return;
            case 'resizeConstantLeft':
                if (isNumber(message.lineIndex) && isNumber(message.newLength)) {
                    await this.resizeConstantLeft(message.lineIndex, message.newLength);
                };
                return;
            case 'centerElement':
                if (isNumber(message.lineIndex)) {
                    await this.centerElement(message.lineIndex);
                };
                return;

            // WINDOWS
            case 'resize':
                if (isNumber(message.newRows) && isNumber(message.newCols)) {
                    await this.resizeWindow(message.newRows, message.newCols);
                };
                return;
            case 'moveWindow':
                if (isNumber(message.newRow) && isNumber(message.newCol)) {
                    await this.moveWindowPosition(message.newRow, message.newCol);
                };
                return;
            case 'editWindowTitle':
                await this.editWindowTitle();
                return;
            case 'windowMenu':
                await this.showWindowMenu();
                return;
            case 'alignWindow': {
                const target = WINDOW_ALIGNMENTS.find(a => a.axis === message.axis && a.alignment === message.alignment);
                if (target) {
                    await this.alignWindow(target);
                };
                return;
            };

            // SELECTED ELEMENTS
            case 'elementMenu':
                if (Array.isArray(message.lineIndices)) {
                    await this.showElementMenu(message.lineIndices);
                };
                return;
            case 'recordMenu':
                await this.showRecordMenu();
                return;
            case 'deleteSelection':
                if (Array.isArray(message.lineIndices)) {
                    await this.deleteSelection(message.lineIndices);
                };
                return;

            // PLACING NEW ELEMENTS WITH A CLICK
            case 'addConstantAt':
                if (isNumber(message.row) && isNumber(message.col) && !this.refusePlacementAt(message.row, message.col)) {
                    await this.addConstantAt(message.row, message.col);
                };
                return;
            case 'addFieldAt':
                if (isNumber(message.row) && isNumber(message.col)) {
                    await this.addFieldAt(message.row, message.col);
                };
                return;
            case 'pasteElementsAt':
                if (isNumber(message.row) && isNumber(message.col)) {
                    await this.pasteElementsAt(message.row, message.col);
                };
                return;

            // COPY AND PASTE SHORTCUTS (Ctrl/Cmd+C, Ctrl/Cmd+V): the Actions menu's Copy and Paste
            case 'copySelection':
                if (Array.isArray(message.lineIndices) && this.isForCurrentDocument()) {
                    this.copySelection(message.lineIndices);
                };
                return;
            case 'pasteShortcut':
                if (!this.isForCurrentDocument()) {
                    return;
                };
                if (!getCopiedElements()) {
                    vscode.window.showInformationMessage(`Nothing copied yet: select fields or constants in a preview and press ${shortcutKey('C')}.`);
                    return;
                };
                this.startPastePlacement();
                return;

            // WHAT IS SHOWN
            case 'switchToRecord':
                if (typeof message.recordName === 'string') {
                    // Reuses the tree's retargeting path (dspf-edit.preview-record.ts's
                    // "dspf-edit.preview-record-by-name"): the record's own tab if it has one, else this panel,
                    // which keeps following the newly-targeted record's own refresh source afterwards.
                    await vscode.commands.executeCommand('dspf-edit.preview-record-by-name', message.recordName);
                };
                return;
            case 'setOverlay':
                if (typeof message.recordName === 'string') {
                    this.setOverlay(message.recordName, Boolean(message.checked));
                };
                return;
            case 'setDisplayFormat':
                if (typeof message.name === 'string') {
                    this.activeDisplayFormat = message.name || undefined;
                    this.render();
                };
                return;
            case 'setIndicatorsEnabled':
                this.indicatorsEnabled = Boolean(message.enabled);
                this.render();
                return;
            case 'toggleIndicator':
                if (isNumber(message.number)) {
                    this.toggleIndicator(message.number);
                };
                return;
            case 'indicatorMenu':
                void this.showIndicatorMenu();
                return;

            // SUBFILES
            case 'toggleSubfileDrop':
                this.toggleSubfileDrop();
                return;
            case 'sflpagIncrement':
                await this.adjustSubfilePageSize(1);
                return;
            case 'sflpagDecrement':
                await this.adjustSubfilePageSize(-1);
                return;

            // TOOLBAR
            case 'toggleFocusMode':
                await this.toggleFocusMode();
                return;
            case 'openManual':
                await this.showManualMenu();
                return;
            case 'openConfiguration':
                // Guards the same rule the button's own disabled state already enforces: opening the
                // Configuration panel "beside" this one would silently drop focus mode (see
                // 'focusModeChanged' in the injected script) instead of respecting it.
                if (!RecordPreviewPanel.isFocusModeActive()) {
                    await vscode.commands.executeCommand('dspf-edit.configure-preview-colors', 'configuration');
                };
                return;
        };
    };

    // MESSAGE HANDLERS

    /** The menu toolbar's command line and function keys options, saved for Create Menu. */
    private async setMenuOptions(uri: vscode.Uri, commandLine: string, functionKeys: boolean): Promise<void> {
        const commandLines: MenuCommandLine[] = ['*LONG', '*SHORT', '*NONE'];
        const checkedCommandLine = commandLines.find(value => value === commandLine) ?? '*LONG';
        await setMenuCreateOptions(uri, { commandLine: checkedCommandLine, functionKeys: functionKeys === true });
        this.render();
    };

    /** Moves dragged elements, unless one would land where a menu keeps rows for itself. */
    private async moveElementsIfAllowed(moves: PreviewMove[]): Promise<void> {
        // On a menu, nothing goes on the rows the created menu keeps for itself
        const refusal = this.menuPlacementRefusalFor(moves.map(move =>
            ({ lineIndex: move.lineIndex, row: move.newRow - move.rowOffset, col: move.newCol - move.colOffset })))
            ?? this.placementRefusalFor(moves.map(move => move.newRow), moves.map(move => move.lineIndex));
        if (refusal) {
            vscode.window.showWarningMessage(refusal);
            this.render();
            return;
        };
        await this.moveElements(moves);
    };

    /** On a menu, refuses (with a message) a new element on the rows the menu keeps for itself. */
    private refusePlacementAt(row: number, col: number): boolean {
        const refusal = this.menuPlacementRefusalFor([{ row, col }]);
        if (refusal) {
            vscode.window.showWarningMessage(refusal);
            return true;
        };
        return false;
    };

    /**
     * Shows or hides another record over the previewed one. One record at a time rather than the
     * whole list: the list never offers the record being previewed, so replacing the set would drop
     * it — and it should still be checked when the user switches back to another record.
     */
    private setOverlay(recordName: string, checked: boolean): void {
        if (checked) {
            this.overlayRecordNames.add(recordName);
        } else {
            this.overlayRecordNames.delete(recordName);
        };
        this.render();
    };

    /** Turns one indicator on or off in the indicator simulation. */
    private toggleIndicator(number: number): void {
        if (this.activeIndicators.has(number)) {
            this.activeIndicators.delete(number);
        } else {
            this.activeIndicators.add(number);
        };
        this.renderRecord();
    };

    /**
     * Folds or unfolds the subfile (SFLDROP/SFLFOLD). Defense in depth: the webview already
     * disables the badge's click handler while previewing the detail record directly (see
     * canToggleSubfileFold), but a stray/stale message shouldn't be able to fold it open there regardless.
     */
    private toggleSubfileDrop(): void {
        if (this.canToggleSubfileFold()) {
            this.subfileExpandedOverride = !this.resolveSubfileExpanded();
            this.render();
        };
    };

    /**
     * The "? Manual" button: a short list of manual pages to open in the browser, the one about
     * what's being previewed first (Menus for a menu image, Windows for a window record, Subfiles for a subfile record),
     * then the Screen Preview guide, the Quick Start and the whole manual.
     */
    private async showManualMenu(): Promise<void> {
        const record = findRecord(this.recordName);
        const isWindow = getEffectiveSize(this.recordName, this.activeDisplayFormat)?.source === 'window';
        const isSubfile = record ? (isSflRecordInfo(record) || isSflCtlRecordInfo(record)) : false;

        type ManualPage = vscode.QuickPickItem & { path: string };
        const pages: ManualPage[] = [
            ...(this.isMenu() ? [{ label: '$(list-ordered) Menus', description: `about menu ${this.recordName}`, path: 'guides/menus/' }] : []),
            ...(isSubfile ? [{ label: '$(list-ordered) Subfiles', description: `about ${this.recordName}`, path: 'guides/subfiles/' }] : []),
            ...(isWindow ? [{ label: '$(window) Windows', description: `about ${this.recordName}`, path: 'guides/windows/' }] : []),
            { label: '$(preview) Screen Preview', description: 'this panel: toolbar, dragging, overlays, indicators', path: 'guides/screen-preview/' },
            { label: '$(rocket) Quick Start', description: 'the first steps', path: 'quickstart/' },
            { label: '$(book) The whole manual', description: 'every guide', path: '' }
        ];
        const picked = await vscode.window.showQuickPick(pages, {
            title: 'DSPF-edit manual',
            placeHolder: 'Select a page to open in the browser'
        });
        if (picked) {
            await vscode.env.openExternal(vscode.Uri.parse(`${MANUAL_URL}${picked.path}`));
        };
    };

    /**
     * Toggles "focus mode": maximizes the preview's editor group so it fills the editing area,
     * hiding the DDS source editor beside it. The Side Bar (tree view) isn't part of the editor
     * grid, so it stays visible throughout. VS Code doesn't tell whether a group is maximized, so
     * it only reflects toggles made through this button, and what is known to undo them (see
     * setFocusColumn).
     */
    private async toggleFocusMode(): Promise<void> {
        if (RecordPreviewPanel.changingFocus) {
            return;
        };
        if (RecordPreviewPanel.hiddenGroups) {
            await RecordPreviewPanel.showHiddenGroups(this);
            return;
        };
        if (!RecordPreviewPanel.isFocusModeActive() && previewsInSeveralGroups() && await canHideGroups()) {
            await this.hideGroups();
            return;
        };

        const turnOn = !RecordPreviewPanel.isFocusModeActive();
        if (turnOn && vscode.window.tabGroups.all.length < 2) {
            vscode.window.showInformationMessage('Focus hides the code beside the preview: there is nothing beside it now.');
            return;
        };

        this.panel.reveal(undefined, false);
        await vscode.commands.executeCommand('workbench.action.toggleMaximizeEditorGroup');
        RecordPreviewPanel.setFocusColumn(turnOn ? this.panel.viewColumn : undefined);
    };

    /**
     * Records which editor group focus mode has maximized (undefined: none, it's off) and shows it on
     * every panel's button. While on, it goes off by itself when VS Code restores the groups: on
     * switching to another group, and on opening or closing one.
     */
    private static setFocusColumn(column: vscode.ViewColumn | undefined): void {
        RecordPreviewPanel.focusColumn = column;
        RecordPreviewPanel.focusSubscription?.dispose();
        RecordPreviewPanel.focusSubscription = column === undefined ? undefined
            : vscode.window.tabGroups.onDidChangeTabGroups(event => {
                if (event.opened.length > 0 || event.closed.length > 0
                    || vscode.window.tabGroups.activeTabGroup.viewColumn !== column) {
                    RecordPreviewPanel.setFocusColumn(undefined);
                };
            });

        for (const panel of RecordPreviewPanel.panels) {
            panel.postFocusMode();
        };
    };

    /**
     * Turns focus mode on with previews in several groups: hides the groups without one, leaving every
     * preview in sight. It goes off by itself when something hidden is brought to the front.
     */
    private async hideGroups(): Promise<void> {
        const { lastDdsDocument, lastDdsEditor } = ExtensionState;
        const shown = [...RecordPreviewPanel.panels].filter(panel => panel.panel.visible && panel !== this);

        RecordPreviewPanel.changingFocus = true;
        try {
            const hidden = await hideOtherGroups();
            if (!hidden) {
                vscode.window.showInformationMessage('Focus hides the code beside the previews: there is nothing beside them now.');
                return;
            };
            RecordPreviewPanel.hiddenGroups = hidden;

            // The merged tabs come to the front of the group they go to
            for (const panel of shown.filter(p => RecordPreviewPanel.panels.has(p))) {
                panel.panel.reveal(undefined, true);
            };
            this.panel.reveal(undefined, false);
            await new Promise(resolve => setTimeout(resolve, 200));
            await this.keepWorkingWith(lastDdsDocument, lastDdsEditor);

            RecordPreviewPanel.focusSubscription?.dispose();
            const showIfUncovered = () => {
                if (vscode.window.tabGroups.all.some(group => group.activeTab && isHiddenTab(hidden, group.activeTab))) {
                    void RecordPreviewPanel.showHiddenGroups();
                };
            };
            RecordPreviewPanel.focusSubscription = vscode.Disposable.from(
                vscode.window.tabGroups.onDidChangeTabs(showIfUncovered),
                vscode.window.tabGroups.onDidChangeTabGroups(showIfUncovered)
            );
        } finally {
            RecordPreviewPanel.changingFocus = false;
            for (const panel of RecordPreviewPanel.panels) {
                panel.postFocusMode();
            };
        };
    };

    /**
     * Turns focus mode off after hideGroups: puts back what it hid.
     * @param from - The preview it's turned off from, which keeps the focus. Without one, the source gets it
     */
    private static async showHiddenGroups(from?: RecordPreviewPanel): Promise<void> {
        const hidden = RecordPreviewPanel.hiddenGroups;
        if (!hidden || RecordPreviewPanel.changingFocus) {
            return;
        };

        const { lastDdsDocument, lastDdsEditor } = ExtensionState;
        const shown = [...RecordPreviewPanel.panels].filter(panel => panel.panel.visible);
        RecordPreviewPanel.changingFocus = true;
        RecordPreviewPanel.focusSubscription?.dispose();
        RecordPreviewPanel.focusSubscription = undefined;
        try {
            await restoreGroups(hidden);
            RecordPreviewPanel.hiddenGroups = undefined;

            for (const panel of shown.filter(p => RecordPreviewPanel.panels.has(p))) {
                panel.panel.reveal(undefined, true);
            };
            // The source goes where the cursor was taken to while it was hidden
            const column = lastDdsDocument && vscode.window.tabGroups.all.find(group => group.tabs.some(tab =>
                tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === lastDdsDocument.uri.toString()))?.viewColumn;
            if (lastDdsDocument && column) {
                await vscode.window.showTextDocument(lastDdsDocument, { viewColumn: column, selection: lastDdsEditor?.selection });
            };
            if (from && RecordPreviewPanel.panels.has(from)) {
                from.panel.reveal(undefined, false);
            };
        } finally {
            RecordPreviewPanel.hiddenGroups = undefined;
            RecordPreviewPanel.changingFocus = false;
            for (const panel of RecordPreviewPanel.panels) {
                panel.postFocusMode();
            };
        };
    };

    /**
     * Goes back to working with a source after hiding the groups, which brings any other source among
     * them to the front for a moment. The source's own editor is hidden: edits don't need it, and it
     * keeps the cursor for when it's shown again.
     */
    private async keepWorkingWith(document: vscode.TextDocument | undefined, editor: vscode.TextEditor | undefined): Promise<void> {
        const changed = ExtensionState.lastDdsDocument !== document;
        ExtensionState.lastDdsDocument = document;
        ExtensionState.lastDdsEditor = editor;
        if (changed && document) {
            ExtensionState.clearTimeout();
            this.forceReparse(document);
        };
    };

    /** Shows on this panel's own button whether focus mode is on. */
    private postFocusMode(): void {
        this.panel.webview.postMessage({ type: 'focusModeChanged', active: RecordPreviewPanel.isFocusModeActive() });
    };

    /**
     * Navigates the DDS editor to the given line (used when clicking a field/constant in the preview),
     * and also selects the matching node in the tree view, if one is found.
     * @param lineIndex - Zero-based line index to jump to
     */
    private async navigateToLine(lineIndex: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const position = new vscode.Position(lineIndex, 0);
        // Without giving the focus to the source while it's in sight: VS Code enlarges a group at its
        // minimum size when it becomes the active one, so every click would resize the editors.
        const visible = vscode.window.visibleTextEditors;
        const inSight = visible.includes(editor) ? editor : visible.find(other => other.document === editor.document);
        if (inSight) {
            inSight.selection = new vscode.Selection(position, position);
            inSight.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
        } else {
            await RecordPreviewPanel.revealInSourceEditor(editor, position);
        };

        await this.syncTreeSelection(lineIndex);
    };

    /**
     * Undoes or redoes the last change of the source, from the preview: VS Code only does it on the
     * focused editor, so the source gets the focus. Does nothing in focus mode, which that would undo.
     */
    private async undoInSource(command: 'undo' | 'redo'): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };
        // Undo needs the source in front, which would end focus mode: say so instead of doing nothing
        if (RecordPreviewPanel.isFocusModeActive()) {
            const what = command === 'undo' ? 'Undo' : 'Redo';
            vscode.window.showInformationMessage(`${what} isn't available in Focus mode: click "Show code" and ${command} in the source.`);
            return;
        };

        await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn });
        await vscode.commands.executeCommand(command);
    };

    /**
     * Selects the given field/constant's node in the tree view — but only while the tree is
     * actually visible. TreeView.reveal() opens its containing view when it's hidden, so someone who
     * hid the Side Bar (Ctrl/Cmd+B) to work in the preview alone would get it back on every click.
     * Instead, the line is remembered and synced as soon as the tree is shown again, by whatever
     * means the user chooses to show it.
     * When the element belongs to a different record than the last one revealed this way, the
     * tree is collapsed first, so jumping between records in the preview leaves only the record
     * being worked on expanded (instead of every record visited along the way). Clicks within the
     * same record leave the tree as it is, groups the user opened in it included.
     * @param lineIndex - Zero-based source line index of the field/constant to select
     */
    private async syncTreeSelection(lineIndex: number): Promise<void> {
        const treeView = this.treeProvider?.getTreeView();
        if (!this.treeProvider || !treeView) {
            return;
        };

        // Only the last element clicked in any of the previews is selected
        for (const panel of RecordPreviewPanel.panels) {
            panel.pendingTreeSyncLine = undefined;
        };

        if (!treeView.visible) {
            this.pendingTreeSyncLine = lineIndex;
            this.treeVisibilitySubscription ??= treeView.onDidChangeVisibility(event => {
                if (event.visible && this.pendingTreeSyncLine !== undefined) {
                    const pending = this.pendingTreeSyncLine;
                    this.pendingTreeSyncLine = undefined;
                    void this.syncTreeSelection(pending);
                };
            });
            return;
        };

        const node = await this.treeProvider.findFieldOrConstantNode(lineIndex);
        if (node) {
            RecordPreviewPanel.treeSyncLine = lineIndex;
            clearTimeout(RecordPreviewPanel.treeSyncTimeout);
            RecordPreviewPanel.treeSyncTimeout = setTimeout(() => {
                RecordPreviewPanel.treeSyncLine = undefined;
            }, 1000);
            const element = node.ddsElement;
            const recordName = element.kind === 'field' || element.kind === 'constant' ? element.recordname : '';
            const recordKey = `${ExtensionState.lastDdsDocument?.uri.toString() ?? ''}|${recordName}`;
            if (recordKey !== RecordPreviewPanel.treeSyncRecord) {
                RecordPreviewPanel.treeSyncRecord = recordKey;
                await this.treeProvider.collapseToRecords();
            };
            try {
                await treeView.reveal(node, { select: true, focus: false, expand: true });
            } catch {
                // Ignore reveal errors (e.g. the item is currently filtered out of the tree).
            };
        };
    };

    /** Says why a move wasn't made. */
    private showMoveRefusal(message: string): void {
        vscode.window.showWarningMessage(message);
    };

    /** Asks before a move that moves other elements too. */
    private async confirmMove(message: string): Promise<boolean> {
        return await vscode.window.showWarningMessage(message, { modal: true }, 'Move') === 'Move';
    };

    /**
     * Applies a drag-and-drop move from the preview (one item, or several dragged together as a
     * multi-selection): writes each one's new row/column back into its own DDS source line, at the
     * fixed raw columns 38-41 (row/line spec) and 41-44 (column/position spec). All moves land in a single
     * WorkspaceEdit, so a group move is also a single undo step.
     * Each screen position is converted back to record-local coordinates using the offset that was
     * applied when its item was built (non-zero only for a window's own fields/constants).
     * An element positioned relative to the one before it ("+n", blank Line) gets a fixed position,
     * unless the "Moving Elements" setting keeps it relative (see planMoves): then it gets a new "+n",
     * a move it can't make that way is refused with a message, and moving others along with it, being
     * positioned after it, is asked about first. One message for the whole selection.
     * @param moves - One entry per moved field/constant: its line index, new screen row/col, and
     * the row/col offset to subtract to get back to record-local coordinates
     */
    private async moveElements(moves: Array<{ lineIndex: number; newRow: number; newCol: number; rowOffset: number; colOffset: number }>): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const keepRelative = !getMoveRelativeToFixed();
        const recordInfo = this.lastRecordInfo;
        const elements: PositionedElement[] = recordInfo
            ? [...recordInfo.fields, ...recordInfo.constants]
                .filter(element => element.row > 0 && element.col > 0)
                .map(element => ({ lineIndex: element.lineIndex, name: element.name, row: element.row, col: element.col, relative: element.relative }))
            : [];
        const plan = planMoves(elements, moves.map(move => ({
            lineIndex: move.lineIndex, row: move.newRow - move.rowOffset, col: move.newCol - move.colOffset
        })), keepRelative);

        if ('refused' in plan) {
            const names = plan.refused.join(', ');
            const one = plan.refused.length === 1;
            this.showMoveRefusal(plan.reason === 'row'
                ? `${names} ${one ? 'is' : 'are'} positioned relative to the element before ${one ? 'it' : 'them'}, so ${one ? 'it' : 'they'} can only move along ${one ? 'its' : 'their'} row. Nothing was moved.`
                : `${names} must stay between +${MIN_PLUS} and +${MAX_PLUS} positions after the end of the element before ${one ? 'it' : 'them'}. Nothing was moved.`);
            this.render();
            return;
        };

        if (keepRelative && plan.followers.length > 0) {
            const count = plan.followers.length;
            const confirmed = await this.confirmMove(
                `This also moves ${count === 1 ? 'an element' : `${count} elements`} positioned after the moved ${moves.length === 1 ? 'one' : 'ones'}: ${plan.followers.join(', ')}.`
            );
            if (!confirmed) {
                this.render();
                return;
            };
        };

        // The raw source columns are always "Line spec" (38-41) / "Position spec" (41-44) — i.e.
        // row/col in that fixed order — for every record type, subfile detail (SFL) records included.
        const workspaceEdit = new vscode.WorkspaceEdit();
        const uri = editor.document.uri;

        for (const edit of plan.edits) {
            if (edit.lineIndex >= editor.document.lineCount) {
                continue;
            };

            if (edit.row !== undefined) {
                const currentRowField = getRowArea(editor.document.lineAt(edit.lineIndex).text);
                workspaceEdit.replace(uri, new vscode.Range(edit.lineIndex, DDS_COL.ROW_START, edit.lineIndex, DDS_COL.ROW_END), formatRowField(edit.row, currentRowField));
            };
            const col = typeof edit.col === 'number' ? String(edit.col) : `+${edit.col.plus}`;
            workspaceEdit.replace(uri, new vscode.Range(edit.lineIndex, DDS_COL.COL_START, edit.lineIndex, DDS_COL.COL_END), col.padStart(3, ' '));
        };

        if (!(await applyWorkspaceEdit(workspaceEdit, moves.length > 1 ? 'move the elements' : 'move the element'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Applies a drag-to-resize from the preview (dragging a field's own right-edge handle): writes
     * its new length into the raw "Length" column (29-34, the same 5-character zone the tree's
     * "Edit field" command writes), leaving decimals and everything else on the line untouched.
     * Only ever triggered for a field whose displayed width already equals its raw length one-to-one
     * (see PreviewItem.isResizable) — the webview itself won't offer the handle otherwise.
     * @param lineIndex - The field's own source line
     * @param newLength - The new length to write (already clamped in the webview against the
     * field's own minimum and the record/window's own width)
     */
    private async resizeField(lineIndex: number, newLength: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || lineIndex >= editor.document.lineCount) {
            return;
        };

        const workspaceEdit = new vscode.WorkspaceEdit();
        workspaceEdit.replace(editor.document.uri, new vscode.Range(lineIndex, 29, lineIndex, 34), String(newLength).padStart(5, ' '));

        if (!(await applyWorkspaceEdit(workspaceEdit, 'resize the field'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Applies a drag-to-resize from the preview (dragging a constant's own right-edge handle): a
     * constant has no LENGTH keyword of its own — its width *is* its quoted literal's character
     * count — so "resizing" it means growing/shrinking its trailing blank padding, never its actual
     * visible text (the webview only ever offers this drag down to the constant's own trimmed
     * length — see PreviewItem.minLength). Reuses the tree's "Edit constant" rewrite logic, which
     * already handles a constant growing past the single-line threshold into multiple lines (or
     * collapsing back).
     * @param lineIndex - The constant's own source line
     * @param newLength - The new total character count to write (already clamped in the webview)
     */
    private async resizeConstant(lineIndex: number, newLength: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || lineIndex >= editor.document.lineCount) {
            return;
        };

        const constant = fieldsPerRecords.flatMap(r => r.constants).find(c => c.lineIndex === lineIndex);
        if (!constant) {
            return;
        };

        // newLength counts columns on screen, so pad or cut the shown text, not the coded one.
        const shown = unescapeDdsQuotes(constant.name);
        const newText = newLength >= shown.length
            ? shown + ' '.repeat(newLength - shown.length)
            : shown.slice(0, newLength);

        if (!(await updateExistingConstant(editor, { lineIndex }, newText))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Applies a drag-to-resize from the preview (dragging a constant's own LEFT-edge handle): the
     * mirror image of `resizeConstant` — grows/shrinks the constant's *leading* blank padding
     * instead of its trailing one. Unlike the right handle, this also has to move the constant's own
     * start column (position spec, source columns 41-44) by the same amount its text gains/loses at
     * the front, so its visible (non-blank) characters land on the exact same screen position as
     * before — only the box's left edge actually moves. Applied as two separate edits — the column
     * first, then `updateExistingConstant` for the text (same call `resizeConstant` makes, already
     * correctly handling the constant growing past the single-line threshold into multiple lines or
     * collapsing back) — rather than one combined atomic edit, so the (tricky, easy to get subtly
     * wrong) multi-line continuation rewrite stays fully delegated to that already-tested logic
     * instead of being duplicated here. Costs an extra undo step compared to the right handle; worth
     * it for correctness on the rarer multi-line case.
     * @param lineIndex - The constant's own source line
     * @param newLength - The new total character count to write (already clamped in the webview)
     */
    private async resizeConstantLeft(lineIndex: number, newLength: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor || lineIndex >= editor.document.lineCount) {
            return;
        };

        const constant = fieldsPerRecords.flatMap(r => r.constants).find(c => c.lineIndex === lineIndex);
        if (!constant) {
            return;
        };

        const shown = unescapeDdsQuotes(constant.name);
        const delta = newLength - shown.length;
        const newText = delta >= 0
            ? ' '.repeat(delta) + shown
            : shown.slice(-newLength);
        const newColumn = constant.col - delta;
        if (newColumn < 1) {
            return;
        };

        const columnEdit = new vscode.WorkspaceEdit();
        columnEdit.replace(editor.document.uri, new vscode.Range(lineIndex, DDS_COL.COL_START, lineIndex, DDS_COL.COL_END), formatPositionNumber(newColumn));
        if (!(await applyWorkspaceEdit(columnEdit, 'resize the constant'))) {
            return;
        };

        if (!(await updateExistingConstant(editor, { lineIndex }, newText))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Places a brand-new constant at a screen position picked directly in the preview (the
     * "+ Constant" button's placement mode): converts the click back to a record-local row/col,
     * validates it's actually within the previewed record's own area, then reuses the same
     * text-prompt and insertion logic as the tree's "Add constant" command.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     */
    private async addConstantAt(screenRow: number, screenCol: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const position = this.resolveClickPosition(screenRow, screenCol, 'constant');
        if (!position) {
            return;
        };
        const { row, col } = position;

        const text = await getConstantTextFromUser("Enter constant text (without quotes)", "", col);
        if (!text) {
            return;
        };

        if (!(await insertNewConstant(editor, { text, row, column: col, recordName: this.recordName }))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Places a brand-new field at a screen position picked directly in the preview (the
     * "+ Field" button's placement mode): converts the click back to a record-local row/col,
     * validates it, then reuses the same name/usage/type prompts and insertion logic as the
     * tree's "Add field" command.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     */
    private async addFieldAt(screenRow: number, screenCol: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const position = this.resolveClickPosition(screenRow, screenCol, 'field');
        if (!position) {
            return;
        };

        await addFieldAtPosition(this.recordName, { row: position.row, column: position.col });
        this.forceReparse(editor.document);
    };

    /**
     * Converts a screen click to a record-local row/col for the currently previewed record,
     * validating it falls within the record's own area (its window's content frame, if it's a
     * window; the record's own screen size otherwise) and, for an SFL detail record, below its
     * SFLCTL header's occupied rows. Shows a warning and returns null on an invalid click.
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     * @param kind - What's being placed, only used to word the warning message
     */
    private resolveClickPosition(screenRow: number, screenCol: number, kind: 'constant' | 'field'): { row: number; col: number } | null {
        const geometry = this.resolveActiveGeometry();
        if (!geometry) {
            return null;
        };
        const { size, rowOffset, colOffset, minDetailRow } = geometry;

        const row = screenRow - rowOffset;
        const col = screenCol - colOffset;

        if (row < 1 || row > size.rows || col < 1 || col > size.cols) {
            vscode.window.showWarningMessage(
                `Cannot place a ${kind} there — click inside record '${this.recordName}' (rows 1-${size.rows}, columns 1-${size.cols}).`
            );
            return null;
        };
        // minDetailRow is in absolute canvas coordinates (see resolveActiveGeometry) — compare
        // against screenRow, not the record-local row, so this agrees with the drag-clamp's own
        // frame instead of allowing a drag to sneak a row further up than a fresh placement would.
        if (minDetailRow !== null && screenRow < minDetailRow) {
            vscode.window.showWarningMessage(
                `Cannot place a ${kind} on row ${row} — it's occupied by the subfile header (rows below ${minDetailRow - rowOffset} only).`
            );
            return null;
        };
        const refusal = this.placementRefusalFor([screenRow]);
        if (refusal) {
            vscode.window.showWarningMessage(refusal);
            return null;
        };

        return { row, col };
    };

    /**
     * Name of the record whose WINDOW() keyword should actually be edited for the current record:
     * itself, unless its window was inherited (WINDOW(other-record-name), or an SFL/SFLCTL pair
     * sharing one side's window) — in which case the real geometry lives on the owner record.
     */
    private resolveWindowRecordName(): string {
        return getEffectiveSize(this.recordName, this.activeDisplayFormat)?.sharedFromRecord ?? this.recordName;
    };

    /**
     * The WDWBORDER() candidates from one attribute list (a record's own, or the file's) currently
     * in effect: matching the active display format, and whose own option indicator (if any) is
     * satisfied — same gating as everywhere else conditionable in the preview.
     * @param attributes - Attribute lines to scan (a record's own, or `attributesFileLevel`)
     */
    private activeWdwBorderValues(attributes: DdsAttribute[] | undefined): string[] {
        const forFormat = filterForActiveFormat(attributes ?? [], this.activeDisplayFormat);
        return forFormat
            .filter(attr => /^WDWBORDER\(/i.test(attr.value))
            .filter(attr => this.isItemDisplayed(attr.indicators, this.indicatorsEnabled))
            .map(attr => attr.value);
    };

    /**
     * Resolves a window's border — color, display attributes (RI/HI/UL/BL), and its 8 border
     * characters — from its own WDWBORDER() keyword(s), combined with the file-level one(s) per the
     * DDS reference: a record-level value wins over a file-level one for the same parameter (see
     * `combineWdwBorderLevel` for same-level combining). Falls back to DDS's own defaults (blue, no
     * display attributes, "." for the top/corners and ":" for the sides) when nothing is coded.
     * @param recordName - Name of the window/pull-down record (its own, or the one it shares a window with)
     */
    private resolveWindowBorder(recordName: string): WindowBorder {
        const record = findRecord(recordName);
        const recordLevel = combineWdwBorderLevel(this.activeWdwBorderValues(record?.attributes));
        const fileLevel = combineWdwBorderLevel(this.activeWdwBorderValues(attributesFileLevel));

        const color = recordLevel.color ?? fileLevel.color ?? DEFAULT_WDWBORDER_COLOR;
        const dspatr = recordLevel.dspatr ?? fileLevel.dspatr ?? [];
        const chars = recordLevel.chars ?? fileLevel.chars ?? DEFAULT_WDWBORDER_CHARS;
        const ddsColorMap = getDdsColorMap();

        return {
            color: ddsColorMap[color] ?? ddsColorMap[DEFAULT_WDWBORDER_COLOR],
            reverseImage: dspatr.includes('RI'),
            highIntensity: dspatr.includes('HI'),
            underline: dspatr.includes('UL'),
            blink: dspatr.includes('BL'),
            chars
        };
    };

    /**
     * Applies a resize (from dragging the window's corner handle), keeping its screen position unchanged.
     * @param newRows - New window height
     * @param newCols - New window width
     */
    private async resizeWindow(newRows: number, newCols: number): Promise<void> {
        const windowRecordName = this.resolveWindowRecordName();
        const windowInfo = findWindowAttribute(windowRecordName, this.activeDisplayFormat);
        if (!windowInfo) {
            return;
        };

        await this.rewriteWindowKeyword(windowRecordName, { numRows: newRows, numCols: newCols });
    };

    /**
     * Applies a move (from dragging the window's frame), keeping its size unchanged.
     * @param newRow - New window screen row
     * @param newCol - New window screen column
     */
    private async moveWindowPosition(newRow: number, newCol: number): Promise<void> {
        const windowRecordName = this.resolveWindowRecordName();
        const windowInfo = findWindowAttribute(windowRecordName, this.activeDisplayFormat);
        if (!windowInfo) {
            return;
        };

        if (!(await this.confirmFixingWindowPosition(windowRecordName, windowInfo))) {
            return;
        };
        await this.rewriteWindowKeyword(windowRecordName, { start: { row: newRow, col: newCol } });
        await this.offerDeletingWindowPositionFields(windowRecordName, windowInfo);
    };

    /**
     * After a window placed by P fields (WINDOW(&LIN &POS ...)) got a fixed position: offers to
     * delete those fields, which it no longer uses.
     */
    private async offerDeletingWindowPositionFields(windowRecordName: string, previous: WindowDefinition): Promise<void> {
        const { row, col } = windowPositionFieldNames(previous);
        const names = [row, col].filter((name): name is string => !!name);
        const { editor } = checkForEditorAndDocument();
        if (names.length === 0 || !editor) {
            return;
        };
        const deleted = await deleteUnusedWindowPositionFields(editor, windowRecordName, names);
        if (deleted && deleted.length > 0) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Moving or aligning a window placed at run time (WINDOW(*DFT ...), or P fields) gives it a
     * fixed line and position, so it asks first. A fixed window needs no asking.
     * @returns True to go ahead; when not, the preview is redrawn to put the window back
     */
    private async confirmFixingWindowPosition(windowRecordName: string, windowInfo: WindowDefinition): Promise<boolean> {
        const placement = describeRuntimeWindowPlacement(windowInfo);
        if (!placement) {
            return true;
        };
        const choice = await vscode.window.showWarningMessage(
            `${windowRecordName} is a window placed at run time, ${placement}. Moving it gives it a fixed position.`,
            { modal: true },
            'Give it a fixed position'
        );
        if (choice) {
            return true;
        };
        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
        return false;
    };

    /**
     * Opens the same "Change Window Title" prompt used from the tree's context menu, triggered by
     * clicking the title directly on the preview. Edits the window-owner record when the title
     * belongs to a shared window (WINDOW(other-record-name), or an inherited SFL/SFLCTL pair).
     */
    private async editWindowTitle(): Promise<void> {
        await editWindowTitleForRecord(this.resolveWindowRecordName(), this.activeDisplayFormat);

        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Shows the window's action menu, opened from the "⋮" button drawn in the frame's corner:
     * "Change Title...", "Align..." (every alignment; centering horizontally also has its own
     * one-click icon next to the menu button) and "Change Position..." (the tree's Change Window
     * Position: fixed, relative to the cursor, or in P fields).
     */
    private async showWindowMenu(): Promise<void> {
        const options: (vscode.QuickPickItem & { action: string })[] = [
            { label: '$(edit) Change Title...', action: 'editTitle' },
            { label: '$(arrow-both) Align...', action: 'align' },
            { label: '$(move) Change Position...', action: 'position' }
        ];

        const selection = await vscode.window.showQuickPick(options, {
            title: `Window '${this.recordName}' — Actions`,
            placeHolder: 'Select an action',
            ignoreFocusOut: true
        });
        if (!selection) {
            return;
        };

        if (selection.action === 'editTitle') {
            await this.editWindowTitle();
        } else if (selection.action === 'align') {
            await this.showWindowAlignMenu();
        } else if (selection.action === 'position') {
            await changeWindowPositionForRecord(this.resolveWindowRecordName());
            const { editor } = checkForEditorAndDocument();
            if (editor) {
                this.forceReparse(editor.document);
            };
        };
    };

    /**
     * The window menu's "Align...": asks for the axis first, then where on it — marking the
     * alignment the window already has, if any, as "current".
     */
    private async showWindowAlignMenu(): Promise<void> {
        const axisChoice = await vscode.window.showQuickPick([
            { label: '$(arrow-both) Horizontally', axis: 'horizontal' as const },
            { label: '$(arrow-swap) Vertically', axis: 'vertical' as const }
        ], {
            title: `Window '${this.recordName}' — Align`,
            placeHolder: 'Select how to align the window',
            ignoreFocusOut: true
        });
        if (!axisChoice) {
            return;
        };

        const currentAlignments = this.resolveCurrentWindowAlignments();
        const icons: Record<string, string> = { left: '$(arrow-left)', right: '$(arrow-right)', top: '$(arrow-up)', bottom: '$(arrow-down)' };
        const options = WINDOW_ALIGNMENTS
            .filter(target => target.axis === axisChoice.axis)
            .map(target => ({
                label: `${icons[target.alignment] ?? (target.axis === 'horizontal' ? '$(arrow-both)' : '$(arrow-swap)')} ${target.alignment[0].toUpperCase()}${target.alignment.slice(1)}`,
                description: currentAlignments.some(a => a.axis === target.axis && a.alignment === target.alignment) ? 'current' : undefined,
                target
            }));

        const choice = await vscode.window.showQuickPick(options, {
            title: `Window '${this.recordName}' — Align ${axisChoice.axis === 'horizontal' ? 'Horizontally' : 'Vertically'}`,
            placeHolder: 'Select where to align the window',
            ignoreFocusOut: true
        });
        if (choice) {
            await this.alignWindow(choice.target);
        };
    };

    /**
     * Where the window's border corner would go for each of the six alignments (see
     * `computeWindowAlignedPosition`), on the screen size of the display format being previewed.
     * Undefined when the record being previewed isn't a window.
     */
    private resolveWindowAlignmentTargets(): { windowRecordName: string; windowInfo: NonNullable<ReturnType<typeof findWindowAttribute>>; targets: Array<{ target: WindowAlignment; row: number; col: number }> } | undefined {
        const windowRecordName = this.resolveWindowRecordName();
        const windowInfo = findWindowAttribute(windowRecordName, this.activeDisplayFormat);
        if (!windowInfo) {
            return undefined;
        };

        const screen = this.activeDisplayFormat
            ? (getSizeForFormat(this.activeDisplayFormat) ?? getDefaultSize())
            : getDefaultSize();
        const frame = {
            rows: windowInfo.numRows + WINDOW_BORDER_TOP + WINDOW_BORDER_BOTTOM,
            cols: windowInfo.numCols + WINDOW_BORDER_LEFT + WINDOW_BORDER_RIGHT
        };
        const current = { row: windowInfo.startRow, col: windowInfo.startCol };

        return {
            windowRecordName,
            windowInfo,
            targets: WINDOW_ALIGNMENTS.map(target => ({ target, ...computeWindowAlignedPosition(screen, frame, current, target) }))
        };
    };

    /**
     * The alignments the window already has: those whose target is exactly where it is now
     * (several on the same axis when the window is as wide/tall as the screen). Drives the
     * "current" mark in the Align menu.
     */
    private resolveCurrentWindowAlignments(): WindowAlignment[] {
        const resolved = this.resolveWindowAlignmentTargets();
        if (!resolved) {
            return [];
        };
        return resolved.targets
            .filter(t => t.row === resolved.windowInfo.startRow && t.col === resolved.windowInfo.startCol)
            .map(t => t.target);
    };

    /**
     * Aligns the window on the screen along one axis — left/center/right or top/center/bottom —
     * keeping its size and its position on the other axis (see `computeWindowAlignedPosition`).
     * Triggered from the window menu's "Align...", or from the frame's one-click "center
     * horizontally" icon.
     * @param target - Which axis to align on, and where
     */
    private async alignWindow(target: WindowAlignment): Promise<void> {
        const resolved = this.resolveWindowAlignmentTargets();
        if (!resolved) {
            return;
        };
        const { windowRecordName, windowInfo, targets } = resolved;
        const position = targets.find(t => t.target.axis === target.axis && t.target.alignment === target.alignment);
        if (!position || (position.row === windowInfo.startRow && position.col === windowInfo.startCol)) {
            return;
        };

        if (!(await this.confirmFixingWindowPosition(windowRecordName, windowInfo))) {
            return;
        };
        await this.rewriteWindowKeyword(windowRecordName, { start: { row: position.row, col: position.col } });
        await this.offerDeletingWindowPositionFields(windowRecordName, windowInfo);
    };

    /**
     * Centers the selected field/constant horizontally, triggered from the preview's "Selection
     * actions" bar (shown in the toolbar strip once something is selected — see the webview's
     * `updateSelectionBar`). Runs the tree's own "Center" command (dspf-edit.center) against the
     * matching tree node, so the exact same logic/validation is used regardless of which UI
     * triggered it.
     * @param lineIndex - Zero-based source line index of the selected field/constant
     */
    private async centerElement(lineIndex: number): Promise<void> {
        const node = await this.treeProvider?.findFieldOrConstantNode(lineIndex);
        if (!node) {
            return;
        };
        await vscode.commands.executeCommand('dspf-edit.center', node, this.activeDisplayFormat);

        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Shows the record's actions menu: the "⋮ Actions" button with nothing selected.
     */
    private async showRecordMenu(): Promise<void> {
        const options: (vscode.QuickPickItem & { action: 'hidden-fields' | 'subfile-settings' | 'paste' })[] = [];
        const pasteOption = this.pasteOption();
        if (pasteOption) {
            options.push({ ...pasteOption, action: 'paste' });
        };
        // A menu has no hidden fields
        if (!this.isMenu()) {
            options.push({ label: '$(eye-closed) Hidden Fields...', description: 'The fields of the record that are not displayed', action: 'hidden-fields' });
        };
        // Opening it beside the preview would end Focus mode, as with the Configuration panel
        const isSubfileControl = findRecord(this.recordName)?.attributes?.some(attribute => /^SFLCTL\(/i.test(attribute.value.trim()));
        if (isSubfileControl && !RecordPreviewPanel.isFocusModeActive()) {
            options.push({ label: '$(settings) Subfile Settings...', description: 'Its keywords, indicators and hidden fields', action: 'subfile-settings' });
        };
        if (options.length === 0) {
            return;
        };
        const selection = await vscode.window.showQuickPick(options, {
            title: `Record '${this.recordName}' — Actions`,
            placeHolder: 'Select an action',
            ignoreFocusOut: true
        });
        if (!selection || !this.isForCurrentDocument()) {
            return;
        };

        if (selection.action === 'paste') {
            this.startPastePlacement();
            return;
        };
        if (selection.action === 'subfile-settings') {
            const { document } = checkForEditorAndDocument();
            if (document) {
                SubfileSettingsPanel.show(document, this.recordName);
            };
            return;
        };

        await showHiddenFieldsWindow(this.recordName);

        const { editor } = checkForEditorAndDocument();
        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Shows a compact actions menu for the selected field(s)/constant(s) (the "⋮ Actions" button in
     * the "Selection actions" bar), offering the same color/attribute/delete commands as the tree's
     * context menu — kept short on purpose so the preview doesn't grow a second full context menu;
     * anything not offered here is still reachable from the tree. With a single element selected,
     * this runs the exact same per-element commands the tree uses (full indicator prompting,
     * existing-value replace/remove, per-element delete confirmation). With more than one selected,
     * it instead applies the same color/attribute/delete to all of them at once — no indicator
     * prompting there, since indicators aren't a value that makes sense shared across a group of
     * differently-conditioned elements (see `addColorToMultipleElements`/`addAttributeToMultipleElements`/`removeElements`).
     * Copy keeps the selected elements, one or several, to be pasted with Paste in any preview
     * (see `copySelection` and `pasteElementsAt`).
     * Edit Field (fields)/Edit Text (constants), Indicators, and the field-only Validity Checks/
     * Editing Keywords/Error Messages are also single-selection only — like Copy, they just
     * delegate straight to the tree's own `dspf-edit.edit-field`/`dspf-edit.edit-constant`/
     * `dspf-edit.add-indicators`/`dspf-edit.add-validity-check`/`dspf-edit.add-editing-keywords`/
     * `dspf-edit.add-error-message` commands (same prompt/validation/confirmation as right-clicking
     * the element in the tree), and indicators specifically aren't a value that makes sense shared
     * across a group of differently-conditioned elements (same reason the multi-element branch
     * below has no indicator prompting either).
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private async showElementMenu(lineIndices: number[]): Promise<void> {
        const nodes = await this.resolveElementNodes(lineIndices);
        if (nodes.length === 0) {
            return;
        };
        const isMulti = nodes.length > 1;

        const options: (vscode.QuickPickItem & { command: string })[] = [
            { label: '$(paintcan) Add Color...', command: 'add-color' },
            { label: '$(symbol-color) Add Attribute...', command: 'add-attribute' }
        ];
        if (!isMulti) {
            const kind = nodes[0].ddsElement.kind;
            if (kind === 'field') {
                const isSelectionField = (nodes[0].ddsElement.attributes ?? []).some((attr: { value: string }) => /^(SNGCHCFLD|MLTCHCFLD)\b/i.test(attr.value));
                if (isSelectionField) {
                    options.push({ label: '$(list-selection) Choices...', command: 'selection-field-choices' });
                };
                options.push(
                    { label: '$(check) Validity Checks...', command: 'add-validity-check' },
                    { label: '$(keyboard) Keying Options...', command: 'keying-options' },
                    { label: '$(list-flat) Split Into Lines...', command: 'split-field-lines' },
                    { label: '$(symbol-numeric) Editing Keywords...', command: 'add-editing-keywords' },
                    { label: '$(warning) Error Messages...', command: 'add-error-message' }
                );
            };
            const editOption = kind === 'field'
                ? { label: '$(edit) Edit Field...', command: 'edit-field' }
                : { label: '$(edit) Edit Text...', command: 'edit-constant' };
            options.push(editOption);
            // A menu has no program to set indicators, so SDA offers none on a menu image
            if (!this.isMenu()) {
                options.push({ label: '$(symbol-boolean) Indicators...', command: 'add-indicators' });
            };
            options.push(
                { label: '$(copy) Copy', command: 'copy' },
                { label: '$(wand) Copy Format...', command: 'copy-format' }
            );
        } else {
            options.push(
                { label: '$(arrow-both) Align...', command: 'align' },
                { label: '$(copy) Copy', command: 'copy' }
            );
        };
        const pasteOption = this.pasteOption();
        if (pasteOption) {
            options.push({ ...pasteOption, command: 'paste' });
        };
        const copiedFormat = getCopiedFormat();
        if (copiedFormat) {
            options.push({ label: `$(wand) Paste Format of ${copiedFormat.sourceName}`, command: 'paste-format' });
        };
        options.push({ label: '$(trash) Delete...', command: 'delete' });

        const singleElementName = (nodes[0].ddsElement as { name: string }).name;
        const selection = await vscode.window.showQuickPick(options, {
            title: isMulti ? `${nodes.length} elements — Actions` : `${singleElementName} — Actions`,
            placeHolder: 'Select an action',
            ignoreFocusOut: true
        });
        if (!selection) {
            return;
        };

        // The menu stays open while switching to another source
        if (!this.isForCurrentDocument()) {
            return;
        };

        if (selection.command === 'copy') {
            this.copySelection(nodes.map(n => n.ddsElement.lineIndex));
            return;
        };

        if (selection.command === 'paste') {
            this.startPastePlacement();
            return;
        };

        if (selection.command === 'copy-format') {
            // resolveElementNodes only returns fields and constants
            await copyFormat(nodes[0].ddsElement as DdsField | DdsConstant);
            return;
        };

        if (selection.command === 'paste-format') {
            await this.pasteFormatOn(nodes.map(n => n.ddsElement.lineIndex));
            return;
        };

        if (selection.command === 'align') {
            const alignmentOptions: (vscode.QuickPickItem & { alignment: HorizontalAlignment })[] = [
                { label: '$(arrow-left) Left', alignment: 'left' },
                { label: '$(arrow-both) Center', alignment: 'center' },
                { label: '$(arrow-right) Right', alignment: 'right' }
            ];
            const alignmentChoice = await vscode.window.showQuickPick(alignmentOptions, {
                title: `${nodes.length} elements — Align`,
                placeHolder: 'Select how to align them',
                ignoreFocusOut: true
            });
            if (alignmentChoice) {
                await this.alignElements(nodes.map(n => n.ddsElement.lineIndex), alignmentChoice.alignment);
            };
            return;
        };

        const { editor } = checkForEditorAndDocument();

        if (!isMulti) {
            if (selection.command === 'delete') {
                await vscode.commands.executeCommand('dspf-edit.remove-element', nodes[0]);
            } else {
                await vscode.commands.executeCommand(`dspf-edit.${selection.command}`, nodes[0]);
            };
        } else if (editor) {
            if (selection.command === 'add-color') {
                await addColorToMultipleElements(editor, nodes);
            } else if (selection.command === 'add-attribute') {
                await addAttributeToMultipleElements(editor, nodes);
            } else {
                await removeElements(editor, nodes);
            };
        };

        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Aligns the selected fields/constants horizontally (the "⋮ Actions" menu's Align..., offered
     * for a multi-selection only, then Left/Center/Right), within the span they already cover between them —
     * see `computeAlignedColumns`. Only columns change; every element keeps its own row. Works from
     * the positions and widths last shown in the preview (`lastItems`), so the result lines up
     * exactly as it looks there, and writes them back through `moveElements`, the same path (and
     * single undo step) as dragging the group.
     * Refused, with a message, when two of the elements share a row (aligning them would put one
     * on top of the other), or, for center/right, when one is a referenced field whose real width
     * isn't known yet (it's shown as a 1-character marker, so lining up its end would be a guess).
     * @param lineIndices - Zero-based source line indices of the fields/constants to align
     * @param alignment - Which edge (or the middle) to line them up on
     */
    private async alignElements(lineIndices: number[], alignment: HorizontalAlignment): Promise<void> {
        // A CNTFLD-wrapped field (or a selection field with its choices) is drawn as several items
        // sharing one source line; its position is that of its first (topmost, then leftmost) one.
        const anchors = new Map<number, PreviewItem>();
        // Hidden-by-indicator elements can be selected too while the preview's "Hidden" toggle is on
        for (const item of [...this.lastItems, ...this.lastHiddenItems]) {
            if (!item.isInteractive || !lineIndices.includes(item.lineIndex)) {
                continue;
            };
            const existing = anchors.get(item.lineIndex);
            if (!existing || item.row < existing.row || (item.row === existing.row && item.col < existing.col)) {
                anchors.set(item.lineIndex, item);
            };
        };
        const elements = [...anchors.values()];
        if (elements.length < 2) {
            return;
        };

        const rows = new Set(elements.map(e => e.row));
        if (rows.size < elements.length) {
            vscode.window.showWarningMessage('Cannot align the elements: some of them are on the same row, and aligning them would put one on top of the other.');
            return;
        };

        if (alignment !== 'left' && elements.some(e => e.isReferenced)) {
            vscode.window.showWarningMessage(`Cannot align the elements to the ${alignment}: the real length of a referenced field is not known yet. Resolve the referenced fields first, or align them to the left.`);
            return;
        };

        const newCols = computeAlignedColumns(
            elements.map(e => ({ col: e.col, width: Math.max(e.length, e.text.length, 1) })),
            alignment
        );
        const moves = elements
            .map((e, i) => ({ lineIndex: e.lineIndex, newRow: e.row, newCol: newCols[i], rowOffset: e.rowOffset, colOffset: e.colOffset }))
            .filter((move, i) => move.newCol !== elements[i].col);
        if (moves.length === 0) {
            return;
        };

        await this.moveElements(moves);
    };

    /**
     * Resolves the preview's selected canvas line indices back to their tree nodes, keeping only
     * fields/constants (the only kinds selectable in the preview). Shared by `showElementMenu` and
     * `deleteSelection` so both agree on exactly what a selection resolves to.
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private async resolveElementNodes(lineIndices: number[]): Promise<DdsNode[]> {
        const resolved = await Promise.all(lineIndices.map(li => this.treeProvider?.findFieldOrConstantNode(li)));
        return resolved.filter((n): n is DdsNode =>
            !!n && (n.ddsElement.kind === 'field' || n.ddsElement.kind === 'constant'));
    };

    /**
     * Deletes the currently selected fields/constants directly — the preview's Delete/Backspace
     * keyboard shortcut. Reuses the exact same delete path as "Actions... > Delete" in
     * `showElementMenu` (dspf-edit.remove-element for a single element, removeElements for more than
     * one), so the same confirmation dialog is shown before anything is actually removed.
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private async deleteSelection(lineIndices: number[]): Promise<void> {
        const nodes = await this.resolveElementNodes(lineIndices);
        if (nodes.length === 0) {
            return;
        };

        const { editor } = checkForEditorAndDocument();

        if (nodes.length === 1) {
            await vscode.commands.executeCommand('dspf-edit.remove-element', nodes[0]);
        } else if (editor) {
            await removeElements(editor, nodes);
        };

        if (editor) {
            this.forceReparse(editor.document);
        };
    };

    /**
     * Pastes the format copied with "Copy Format..." onto the selected fields/constants — the
     * Actions menu's "Paste Format".
     * @param lineIndices - Zero-based source line indices of the fields/constants
     */
    private async pasteFormatOn(lineIndices: number[]): Promise<void> {
        const nodes = await this.resolveElementNodes(lineIndices);
        const { editor } = checkForEditorAndDocument();
        if (nodes.length === 0 || !editor) {
            return;
        };

        // resolveElementNodes only returns fields and constants
        await pasteFormat(editor, nodes.map(n => n.ddsElement as DdsField | DdsConstant));
        this.forceReparse(editor.document);
    };

    /**
     * Tells every open preview whether there is something copied to paste, so its Actions button
     * is usable for Paste on a menu image too, where it has nothing else to offer with no selection.
     */
    static notifyCopiedElementsChanged(): void {
        const canPaste = getCopiedElements() !== undefined;
        for (const panel of RecordPreviewPanel.panels) {
            panel.panel.webview.postMessage({ type: 'copiedElementsChanged', canPaste });
        };
    };

    /**
     * The Actions menu's "Paste" item, when something was copied: what it pastes, and from where.
     */
    private pasteOption(): vscode.QuickPickItem | undefined {
        const copiedElements = getCopiedElements();
        if (!copiedElements) {
            return undefined;
        };
        const elements = copiedElements.elements;
        const what = elements.length > 1 ? `${elements.length} elements`
            : elements[0].kind === 'field' ? `field ${elements[0].name}`
            : `constant ${elements[0].name}`;
        return { label: '$(clippy) Paste', description: `${what}, copied from ${copiedElements.sourceRecord}` };
    };

    /**
     * Puts the webview in its "click where the copied elements go" mode, with what they take on
     * the screen from the group's top-left corner, so it can show them under the cursor.
     */
    private startPastePlacement(): void {
        const elements = getCopiedElements()?.elements ?? [];
        if (elements.length === 0) {
            return;
        };
        const placed = placeElements(elements, 0, 0);
        this.panel.webview.postMessage({
            type: 'startPastePlacement',
            count: elements.length,
            spans: placed.flatMap(p => p.spans)
        });
    };

    /**
     * Keeps the selected fields/constants as the ones to paste (the Actions menu's "Copy"): their
     * source lines as they are now, and the place they take on the screen as the preview shows it.
     * @param lineIndices - Zero-based source line indices of the selected fields/constants
     */
    private copySelection(lineIndices: number[]): void {
        const { editor } = checkForEditorAndDocument();
        const recordInfo = this.lastRecordInfo;
        if (!editor || !recordInfo) {
            return;
        };

        // A field shown on several lines (CNTFLD) or with its choices is drawn as several items.
        // Hidden-by-indicator elements can be selected too while the preview's "Hidden" toggle is on.
        const itemsByLine = new Map<number, PreviewItem[]>();
        for (const item of [...this.lastItems, ...this.lastHiddenItems]) {
            if (!item.isInteractive || item.isBackground || !lineIndices.includes(item.lineIndex)) {
                continue;
            };
            itemsByLine.set(item.lineIndex, [...(itemsByLine.get(item.lineIndex) ?? []), item]);
        };

        const elements: CopiedElement[] = [];
        for (const [lineIndex, items] of itemsByLine) {
            const source = readElementLines(editor.document, recordInfo, lineIndex);
            if (!source) {
                continue;
            };
            const spans = items.map(item => ({
                row: item.row - item.rowOffset,
                col: item.col - item.colOffset,
                width: Math.max(item.length, item.text.length, 1)
            }));
            const anchor = spans.reduce((first, span) =>
                span.row < first.row || (span.row === first.row && span.col < first.col) ? span : first);
            const kind = items[0].kind;
            elements.push({
                kind,
                name: kind === 'field' ? items[0].name : `'${items[0].text}'`,
                lines: source.lines,
                elementLine: source.elementLine,
                row: anchor.row,
                col: anchor.col,
                spans
            });
        };
        if (elements.length === 0) {
            return;
        };

        setCopiedElements({ sourceRecord: this.recordName, elements });
        RecordPreviewPanel.notifyCopiedElementsChanged();
        const what = elements.length > 1 ? `${elements.length} elements copied`
            : `${elements[0].kind === 'field' ? 'Field' : 'Constant'} ${elements[0].name} copied`;
        vscode.window.showInformationMessage(`${what}. To place them, use "Paste" in the Actions of any preview, or press ${shortcutKey('V')} in it, then click where they go.`);
    };

    /**
     * Pastes the copied fields/constants into this preview's record, with the group's top-left
     * corner where the preview was clicked. Every element keeps its place in the group. Nothing is
     * pasted when one of them would be out of the record's screen area or over an element already
     * there (also one hidden by its indicators). A field keeps its name when the record doesn't have
     * it, and is named FIELD, FIELD2... otherwise. All the elements go in at the end of the record,
     * in one edit (one undo).
     * @param screenRow - Row clicked, in screen/canvas coordinates
     * @param screenCol - Column clicked, in screen/canvas coordinates
     */
    private async pasteElementsAt(screenRow: number, screenCol: number): Promise<void> {
        const copiedElements = getCopiedElements();
        const geometry = this.resolveActiveGeometry();
        const { editor } = checkForEditorAndDocument();
        if (!copiedElements || !geometry || !editor || !this.isForCurrentDocument()) {
            return;
        };
        const { recordInfo, size, rowOffset, colOffset, minDetailRow } = geometry;
        const placed = placeElements(copiedElements.elements, screenRow - rowOffset, screenCol - colOffset);
        const what = placed.length > 1 ? 'the copied elements' : `the copied ${placed[0].element.kind}`;

        const spans = placed.flatMap(p => p.spans);
        if (spans.some(s => s.row < 1 || s.row > size.rows || s.col < 1 || s.col + s.width - 1 > size.cols)) {
            vscode.window.showWarningMessage(
                `Cannot paste ${what} there: they don't fit in record '${this.recordName}' (rows 1-${size.rows}, columns 1-${size.cols}).`
            );
            return;
        };
        if (minDetailRow !== null && spans.some(s => s.row + rowOffset < minDetailRow)) {
            vscode.window.showWarningMessage(
                `Cannot paste ${what} there: the rows above ${minDetailRow - rowOffset} are taken by the subfile header.`
            );
            return;
        };
        const refusal = this.menuPlacementRefusalFor(placed.map(p => ({ row: p.row, col: p.col })))
            ?? this.placementRefusalFor(spans.map(s => s.row + rowOffset));
        if (refusal) {
            vscode.window.showWarningMessage(refusal);
            return;
        };

        const existing = [...this.lastItems, ...this.lastHiddenItems].filter(item => !item.isBackground);
        for (const item of existing) {
            const itemSpan = { row: item.row - item.rowOffset, col: item.col - item.colOffset, width: Math.max(item.length, item.text.length, 1) };
            if (spans.some(s => spansOverlap(s, itemSpan))) {
                const name = item.kind === 'field' ? `field ${item.name}` : `constant '${item.text}'`;
                vscode.window.showWarningMessage(`Cannot paste ${what} there: the place is not free (${name} is there).`);
                return;
            };
        };

        // A field keeps its name when the record doesn't have it
        const takenNames = new Set(recordInfo.fields.map(f => f.name.toUpperCase()));
        const renamed: string[] = [];
        const blocks = [...placed]
            .sort((a, b) => a.row - b.row || a.col - b.col)
            .map(p => {
                if (p.element.kind !== 'field') {
                    return pastedLines(p.element, p.row, p.col);
                };
                const name = pastedFieldName(p.element.name.toUpperCase(), n => takenNames.has(n));
                takenNames.add(name);
                if (name !== p.element.name.toUpperCase()) {
                    renamed.push(`${p.element.name} as ${name}`);
                };
                return pastedLines(p.element, p.row, p.col, name);
            });

        if (!(await insertPastedElements(editor, this.recordName, blocks))) {
            vscode.window.showErrorMessage(`Could not paste ${what}.`);
            return;
        };
        this.forceReparse(editor.document);

        if (renamed.length > 0) {
            vscode.window.showInformationMessage(
                `Record '${this.recordName}' already has ${renamed.length > 1 ? 'some of these fields' : 'that field'}: pasted ${renamed.join(', ')}.`
            );
        };
    };

    /**
     * Rewrites the record's WINDOW(startRow startCol numRows numCols) keyword with the given values,
     * keeping what isn't given as coded (a *DFT or P-field start, when only resizing).
     * When the file declares more than one display format and the currently-effective WINDOW() line
     * is the shared unconditioned one, this splits it first (see `applyDisplayFormatSplitEdit`) so
     * the edit only affects the format currently being previewed, instead of silently changing every
     * format's window at once.
     * @param recordName - Name of the record whose WINDOW() line(s) to rewrite
     */
    private async rewriteWindowKeyword(recordName: string, change: Parameters<typeof rewriteWindowDefinition>[1]): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const record = findRecord(recordName);
        const candidates = record?.attributes?.filter(a => a.value.toUpperCase().startsWith('WINDOW(')) ?? [];
        if (candidates.length === 0) {
            return;
        };

        const declaredFormats = getAvailableDisplayFormats().map(f => f.name);
        const workspaceEdit = new vscode.WorkspaceEdit();

        applyDisplayFormatSplitEdit(
            workspaceEdit,
            editor.document,
            candidates,
            this.activeDisplayFormat,
            declaredFormats,
            (existingLineText) => rewriteWindowDefinition(existingLineText, change)
        );

        if (!(await applyWorkspaceEdit(workspaceEdit, 'resize/move the window'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * Increments or decrements an SFLCTL record's SFLPAG() (number of subfile rows shown at once),
     * always keeping SFLSIZ() one more than SFLPAG — the common convention that gives the subfile
     * one row of headroom past what's visible. Both are 4-digit zero-padded numeric literals. When
     * the file declares more than one display format and either keyword's currently-effective line
     * is still the shared unconditioned one, splits it first (see `applyDisplayFormatSplitEdit`) so
     * the change only affects the format currently being previewed.
     */
    private async adjustSubfilePageSize(delta: number): Promise<void> {
        const { editor } = checkForEditorAndDocument();
        if (!editor) {
            return;
        };

        const recordInfo = findRecord(this.recordName);
        if (!recordInfo || !isSflCtlRecordInfo(recordInfo)) {
            return;
        };

        const pagCandidates = recordInfo.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLPAG(')) ?? [];
        const pagAttr = pickForActiveFormat(pagCandidates, this.activeDisplayFormat);
        const pagMatch = pagAttr?.value.match(/SFLPAG\(\s*(\d+)\s*\)/i);
        if (!pagAttr || !pagMatch) {
            return;
        };

        const currentPag = parseInt(pagMatch[1], 10);
        const newPag = Math.min(Math.max(currentPag + delta, 1), 9998);
        if (newPag === currentPag) {
            return;
        };
        const newSiz = newPag + 1;

        const declaredFormats = getAvailableDisplayFormats().map(f => f.name);
        const workspaceEdit = new vscode.WorkspaceEdit();

        applyDisplayFormatSplitEdit(
            workspaceEdit,
            editor.document,
            pagCandidates,
            this.activeDisplayFormat,
            declaredFormats,
            (existingLineText) => existingLineText.replace(/SFLPAG\(\s*\d+\s*\)/i, `SFLPAG(${String(newPag).padStart(4, '0')})`)
        );

        const sizCandidates = recordInfo.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLSIZ(')) ?? [];
        applyDisplayFormatSplitEdit(
            workspaceEdit,
            editor.document,
            sizCandidates,
            this.activeDisplayFormat,
            declaredFormats,
            (existingLineText) => existingLineText.replace(/SFLSIZ\(\s*\d+\s*\)/i, `SFLSIZ(${String(newSiz).padStart(4, '0')})`)
        );

        if (!(await applyWorkspaceEdit(workspaceEdit, 'change the subfile page size'))) {
            return;
        };
        this.forceReparse(editor.document);
    };

    /**
     * The webview holds focus during drag/resize, so the normal onDidChangeTextDocument listener
     * (which only reacts when the edited document is the active text editor) won't fire.
     * Force the re-parse immediately instead of waiting for the user to click back into the source.
     */
    private forceReparse(document: vscode.TextDocument): void {
        if (this.treeProvider) {
            updateTreeProvider(this.treeProvider, document);
        };
    };

    /**
     * Builds the webview HTML: a canvas that draws the field/constant grid and reports clicks,
     * drags, resizes and overlay selection back.
     */
    private getHtml(): string {
        const bg = getBackgroundColor();
        const fg = getDdsColorMap().GRN;
        const sflToggleColor = getDdsColorMap().BLU;
        // The page's CSS and JS live in media/preview.css and media/preview.js; only the theme colors
        // are filled in here (CSS variables, and PREVIEW_BG for the canvas drawing code).
        const mediaUri = (name: string) =>
            this.panel.webview.asWebviewUri(vscode.Uri.joinPath(ExtensionState.context.extensionUri, 'media', name));
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
    :root {
        --preview-bg: ${bg};
        --preview-fg: ${fg};
        --preview-referenced: ${getReferencedFieldColor()};
        --preview-sfl-toggle: ${sflToggleColor};
    }
</style>
<link rel="stylesheet" href="${mediaUri('preview.css')}">
</head>
<body>
<div id="notice"></div>
<div id="toolbarRow1" class="toolbar-row">
    <span id="pendingRefsIcon">⚠</span>
    <span id="info">Loading...</span>
    <button id="focusModeBtn" title="Hide the source code editor to focus on the preview (tree view stays visible)">🗖 Focus</button>
    <button id="configBtn" title="Configure the preview (colors)">⚙ Configuration</button>
    <button id="manualBtn" title="Open the DSPF-edit manual">? Manual</button>
</div>
<div id="toolbarRow2" class="toolbar-row">
    <span id="formatBar">
        <label for="formatSelect">Format: </label>
        <select id="formatSelect"></select>
    </span>
    <span id="toolbar">
        <label for="overlayBtn">Overlay: </label>
        <button id="overlayBtn" title="Choose records to show dimmed behind this one">(none) ▾</button>
        <div id="overlayPopup">
            <input id="overlaySearch" type="text" placeholder="Filter records..." spellcheck="false">
            <div id="overlayList"></div>
        </div>
    </span>
    <span id="menuBar" title="Command line of the Create Menu (CRTMNU) command: it isn't in the source, so choose the one the menu is created with">
        <label for="menuCmdLinSelect">Command line: </label>
        <select id="menuCmdLinSelect">
            <option value="*LONG">Long</option>
            <option value="*SHORT">Short</option>
            <option value="*NONE">None</option>
        </select>
        <label title="Display function keys (DSPKEY): the legend at the bottom, with the command line above it"><input type="checkbox" id="menuKeysToggle"> Function keys</label>
    </span>
    <span id="sflpagBar">
        <label>Page rows: </label>
        <button id="sflpagMinusBtn" title="Decrease SFLPAG (SFLSIZ stays SFLPAG + 1)">-</button>
        <span id="sflpagValue"></span>
        <button id="sflpagPlusBtn" title="Increase SFLPAG (SFLSIZ stays SFLPAG + 1)">+</button>
    </span>
</div>
<div id="toolbarRow3" class="toolbar-row">
    <span id="actionBar">
        <button id="addFieldBtn" title="Click, then click a point in the screen to place a new field there">+ Field</button>
        <button id="addConstantBtn" title="Click, then click a point in the screen to place a new constant there">+ Constant</button>
        <button id="menuCommandsBtn" title="The command each option of the menu runs (its MENUQQ member)">☰ Commands</button>
        <button id="compileMenuBtn" title="Create the menu on the IBM i: its display file, message file and menu object">▶ Compile</button>
        <button id="gridDotsBtn" title="Show a dot in every empty character cell, to see spacing between fields/constants">⋅ Grid</button>
        <button id="hiddenBtn" title="Show the elements that aren't visible right now (conditioned on indicators that are off, or DSPATR(ND)) as dotted outlines. They can't be selected">◌ Hidden</button>
        <button id="areaSelectBtn" title="Drag a rectangle to select every field/constant it touches (Ctrl/Cmd adds to the current selection). While on, clicking an element doesn't select or move it, and a window is moved by dragging its border">⬚ Area</button>
        <button id="selectionCenterBtn" title="Center horizontally" disabled>↔ Center</button>
        <button id="selectionMenuBtn" title="Actions for the selected elements (color, attributes, copy, delete...) or, with nothing selected, for the record (hidden fields)">⋮ Actions</button>
    </span>
</div>
<div id="toolbarRow4" class="toolbar-row">
    <label id="indicatorBar"><input type="checkbox" id="indicatorsToggle"> Indicators</label>
    <button id="indicatorMenuBtn" title="Saved indicator sets, and turning every indicator on or off">⋮</button>
    <span id="selectionLabel"></span>
</div>
<div id="indicatorList"></div>
<div id="functionKeyList"></div>
<canvas id="screen"></canvas>
<script>const PREVIEW_BG = ${JSON.stringify(bg)};</script>
<script src="${mediaUri('preview.js')}"></script>
</body>
</html>`;
    };
};
