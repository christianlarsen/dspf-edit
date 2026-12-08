/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.webview/dspf-edit.preview-record-info.ts
*/

// Record lookups for the preview: function keys in effect, subfile settings (SFLPAG,
// SFLLIN, SFLDROP/SFLFOLD), the SFL/SFLCTL pair and a record's size in the active format.

import { DdsIndicator, DdsAttribute, findRecord, attributesFileLevel, FieldsPerRecord, fieldsPerRecords, DdsSize } from '../dspf-edit.model/dspf-edit.model';
import { pickForActiveFormat, resolveRecordSizeForFormat } from '../dspf-edit.parser/dspf-edit.parser';

/** A single function-key command: CAxx/CFxx (numbered), or HELP/PAGEDOWN/PAGEUP (a dedicated
 * keyboard key rather than an Fnn slot — PAGEDOWN/PAGEUP are DDS's own names for ROLLUP/ROLLDOWN,
 * which the manual says "function like CF keys"), as relevant to the preview's legend. */
export interface FunctionKeyCommand {
    type: 'CA' | 'CF' | 'HELP' | 'PAGEDOWN' | 'PAGEUP';
    /** For CA/CF, the 2-digit key number; for HELP/PAGEDOWN/PAGEUP, the type name itself, since
     * there's at most one of each per record and it needs no numeric slot to stay unique. */
    keyNumber: string;
    description: string;
    /** The response indicator IBM i turns on when the key is pressed at runtime (the first `nn` in
     * `HELP(nn 'text')`/`PAGEDOWN(nn 'text')`/`PAGEUP(nn 'text')`) — only captured for these three,
     * whose Fnn-less label has nowhere else to show it (see getVisibleFunctionKeys). */
    responseIndicator?: string;
    indicators?: DdsIndicator[];
    displayFormat?: string;
};

/**
 * Parses CAxx()/CFxx() key command lines out of an arbitrary attribute list (a record's own, or the
 * file's) — same format `dspf-edit.add-keys.ts` generates/reads, kept independent since this also
 * needs each command's own indicators/display-format condition, which that command's own model
 * doesn't carry (it's only used there for a flat "current commands" summary). Also picks up
 * HELP()/PAGEDOWN()/PAGEUP(), which the manual documents with the identical `(nn 'text')` form (e.g.
 * "HELP(01 'HELP KEY PRESSED')") but no dedicated key-command tooling generates/reads elsewhere in
 * this extension, so they're matched here directly instead of reusing the CA/CF regex.
 * @param attributes - Attribute lines to scan
 */
export function extractFunctionKeyCommands(attributes: DdsAttribute[] | undefined): FunctionKeyCommand[] {
    const commands: FunctionKeyCommand[] = [];

    (attributes ?? []).forEach(attr => {
        // No length cap on the description here: DDS allows text longer than fits on one source
        // line (spilling onto a continuation line, already reassembled into `attr.value` by the
        // parser) — capping the match would silently drop keys with a longer description, e.g. one
        // that had to wrap (see dspf-edit.add-keys.ts's extractKeyCommandsFromAttributes for the
        // matching read-side fix, and validateKeyCommandDescription for where 25 legitimately still
        // applies: only when this tool itself creates a new one).
        //
        // The response indicator and the text are both optional in DDS: `CF03`, `CF03(03)` and
        // `CF03(03 'Exit')` are all valid, and the key is just as available in each.
        const caCfMatch = attr.value.trim().match(/^(CA|CF)(\d{2})(?:\(\s*(?:\d{2})?\s*(?:'([^']*)')?\s*\))?$/i);
        if (caCfMatch) {
            commands.push({
                type: caCfMatch[1].toUpperCase() as 'CA' | 'CF',
                keyNumber: caCfMatch[2],
                description: caCfMatch[3] ?? '',
                indicators: attr.indicators,
                displayFormat: attr.displayFormat
            });
            return;
        };

        // Captures the response indicator (the first `nn`) too: unlike CA/CF, whose Fnn label
        // already names their key number, HELP/PAGEDOWN/PAGEUP have no numbered slot to show it —
        // it only surfaces in the preview's legend tooltip (see getVisibleFunctionKeys).
        // Same optional forms as CA/CF: `HELP`, `HELP(83)` and `HELP(83 'text')`. ROLLUP/ROLLDOWN are
        // the older names of PAGEDOWN/PAGEUP (same keys), still common in existing source.
        const namedMatch = attr.value.trim().match(/^(HELP|PAGEDOWN|PAGEUP|ROLLUP|ROLLDOWN)(?:\(\s*(\d{2})?\s*(?:'([^']*)')?\s*\))?$/i);
        if (namedMatch) {
            const keyword = namedMatch[1].toUpperCase();
            const type = (keyword === 'ROLLUP' ? 'PAGEDOWN' : keyword === 'ROLLDOWN' ? 'PAGEUP' : keyword) as 'HELP' | 'PAGEDOWN' | 'PAGEUP';
            commands.push({
                type,
                keyNumber: type,
                description: namedMatch[3] ?? '',
                responseIndicator: namedMatch[2],
                indicators: attr.indicators,
                displayFormat: attr.displayFormat
            });
        };
    });

    return commands;
};

/**
 * Parses a subfile-control record's own SFLDROP(CAnn|CFnn) or SFLFOLD(CAnn|CFnn) keyword, if any,
 * into a synthetic function-key legend entry — DDS itself doesn't require (or generate) any
 * on-screen text for this key, since the fold/truncate toggle is handled entirely by the system,
 * not the program; a programmer who wants the end user to know the key exists has to separately
 * code a plain CAnn/CFnn(nn 'text') for it. When they don't, this fills that gap in the preview's
 * own legend so the key isn't invisible. Only synthesized when `existingKeyNumbers` doesn't already
 * have a real, described definition for the same key number — that one wins, matching DDS's own key
 * resolution. When both keywords are coded (legitimately, on the same key), whichever is found first
 * is enough; the description doesn't depend on which.
 * @param attributes - The record's own attributes (both keywords are only valid on the SFLCTL record)
 * @param existingKeyNumbers - Key numbers already carrying a real CAxx/CFxx(nn 'text') description
 */
export function extractSflFoldToggleCommand(attributes: DdsAttribute[] | undefined, existingKeyNumbers: Set<string>): FunctionKeyCommand | undefined {
    for (const attr of attributes ?? []) {
        const match = attr.value.match(/^SFL(?:DROP|FOLD)\(\s*(CA|CF)(\d{2})\s*\)$/i);
        if (match && !existingKeyNumbers.has(match[2])) {
            return {
                type: match[1].toUpperCase() as 'CA' | 'CF',
                keyNumber: match[2],
                description: 'Expand/Collapse Subfile',
                indicators: attr.indicators,
                displayFormat: attr.displayFormat
            };
        };
    };
    return undefined;
};

/**
 * Resolves the candidate function-key commands (CAxx/CFxx) for a record, for the preview's
 * function-key legend: the record's own, its subfile pair's (an SFL detail record has none of its
 * own — its SFLCTL header carries them all, e.g. SFLDROP and most CAxx/CFxx keys — and the two
 * always preview together as one screen, see findSubfilePairRecordName), plus the file-level ones
 * (which apply to every record format) — except for any key number a more specific level already
 * defines, which entirely overrides a less specific one for that number (own record, then its pair,
 * then file-level), matching how DDS actually resolves it at runtime. A key number can still yield
 * more than one candidate here (e.g. two indicator-conditioned alternates, "CA03 cond. on 50" /
 * "CA03 cond. on N50") — narrowing that down to the one that currently applies (by display format,
 * then by indicator state) is the caller's job, the same way it's already done for every other
 * conditionable item in the preview (see `isItemDisplayed`/`filterForActiveFormat`).
 * The SFLDROP/SFLFOLD key is left out when SFLPAG equals SFLSIZ, since the system ignores it then.
 * @param recordName - Name of the record being previewed
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function getEffectiveFunctionKeyCommands(recordName: string, activeFormat?: string): FunctionKeyCommand[] {
    const record = findRecord(recordName);
    const recordCommands = extractFunctionKeyCommands(record?.attributes);

    const pairName = findSubfilePairRecordName(recordName);
    const pairRecord = pairName ? findRecord(pairName) : undefined;
    const recordKeyNumbers = new Set(recordCommands.map(cmd => cmd.keyNumber));
    const pairCommands = extractFunctionKeyCommands(pairRecord?.attributes)
        .filter(cmd => !recordKeyNumbers.has(cmd.keyNumber));

    const overriddenNumbers = new Set([...recordKeyNumbers, ...pairCommands.map(cmd => cmd.keyNumber)]);
    const fileCommands = extractFunctionKeyCommands(attributesFileLevel)
        .filter(cmd => !overriddenNumbers.has(cmd.keyNumber));

    // SFLDROP/SFLFOLD are only ever valid on the SFLCTL record — whichever of `record`/`pairRecord` that is.
    const sflToggleExcluded = new Set([...overriddenNumbers, ...fileCommands.map(cmd => cmd.keyNumber)]);
    const sflToggleCommand = subfilePageEqualsSize(recordName, activeFormat)
        ? undefined
        : extractSflFoldToggleCommand(record?.attributes, sflToggleExcluded)
            ?? extractSflFoldToggleCommand(pairRecord?.attributes, sflToggleExcluded);

    return [...recordCommands, ...pairCommands, ...fileCommands, ...(sflToggleCommand ? [sflToggleCommand] : [])];
};

/** Whether a record's attributes include the SFL keyword (i.e. it's a subfile detail record). */
export function isSflRecordInfo(recordInfo: FieldsPerRecord): boolean {
    return recordInfo.attributes?.some(attr => attr.value === 'SFL') ?? false;
};

/** Whether a record's attributes include an SFLCTL() keyword (i.e. it's a subfile control record). */
export function isSflCtlRecordInfo(recordInfo: FieldsPerRecord): boolean {
    return recordInfo.attributes?.some(attr => attr.value.toUpperCase().startsWith('SFLCTL(')) ?? false;
};

/**
 * Finds the control record for a subfile (SFL) record, i.e. the one carrying SFLCTL(sflRecordName).
 * @param sflRecordName - Name of the subfile (SFL) record
 */
export function findSflControlRecord(sflRecordName: string): FieldsPerRecord | undefined {
    return fieldsPerRecords.find(r =>
        r.attributes?.some(attr => {
            const match = attr.value.match(/^SFLCTL\(\s*([A-Za-z0-9@#$]+)\s*\)$/i);
            return Boolean(match && match[1].toUpperCase() === sflRecordName.toUpperCase());
        })
    );
};

/**
 * The SFLCTL attributes relevant to a subfile's fold/truncate toggle, for a record name that could
 * be either the SFL detail record or its SFLCTL pair — both keywords are only ever valid on the
 * control record, so this always resolves to that one's own attributes regardless of which name
 * was passed.
 * @param recordName - Name of the record being previewed (SFL or SFLCTL)
 */
export function sflControlAttributesFor(recordName: string): DdsAttribute[] | undefined {
    const record = findRecord(recordName);
    if (!record) {
        return undefined;
    };
    return isSflRecordInfo(record) ? findSflControlRecord(recordName)?.attributes : record.attributes;
};

/**
 * Whether a subfile's SFLPAG equals its SFLSIZ for the active display format. The system then
 * doesn't page the subfile itself, and SFLDROP/SFLFOLD are ignored (DDS reference; CRTDSPF rejects
 * them with CPF7885 — see dspf-edit.subfile-keywords.ts).
 * @param recordName - Name of an SFL record or its SFLCTL record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function subfilePageEqualsSize(recordName: string, activeFormat?: string): boolean {
    const attributes = sflControlAttributesFor(recordName) ?? [];
    const read = (keyword: string): number | undefined => {
        const candidates = attributes.filter(a => a.value.toUpperCase().startsWith(`${keyword}(`));
        const match = pickForActiveFormat(candidates, activeFormat)?.value.match(/^\w+\(\s*(\d+)\s*\)$/);
        return match ? parseInt(match[1], 10) : undefined;
    };
    const pag = read('SFLPAG');
    return pag !== undefined && pag === read('SFLSIZ');
};

/**
 * The key number (e.g. "10") that toggles a subfile's fold/truncate state — from either SFLDROP or
 * SFLFOLD, whichever the SFLCTL record declares — if the given record (an SFL detail record or its
 * SFLCTL pair, either name works) has one. Used both to gate the truncation row filter (see
 * `subfileExpanded`/buildSubfileDisplayItems) and to identify which function-key legend entry should
 * behave as the toggle (see getVisibleFunctionKeys), whether its shown description came from an
 * explicit CAxx/CFxx(...) or was synthesized because there wasn't one (see
 * extractSflFoldToggleCommand). Per the DDS reference, both keywords are ignored entirely when the
 * whole record already fits on one display line — the row filter itself already handles that as a
 * no-op (there's nothing to truncate), so no extra check for it is needed here. They're also
 * ignored when SFLPAG equals SFLSIZ (see subfilePageEqualsSize): then there's no toggle at all.
 * @param recordName - Name of the record being previewed (SFL or SFLCTL)
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function findSflFoldToggleKeyNumber(recordName: string, activeFormat?: string): string | undefined {
    if (subfilePageEqualsSize(recordName, activeFormat)) {
        return undefined;
    };
    for (const attr of sflControlAttributesFor(recordName) ?? []) {
        const match = attr.value.match(/^SFL(?:DROP|FOLD)\(\s*(?:CA|CF)(\d{2})\s*\)$/i);
        if (match) {
            return match[1];
        };
    };
    return undefined;
};

/**
 * Whether a subfile's *initial* toggle state (before the user has touched it) should be folded
 * rather than truncated, per the DDS reference: SFLFOLD alone starts folded; SFLDROP alone starts
 * truncated; when both are coded (legitimately, on the same key), SFLFOLD's initial state wins. Only
 * consulted for the header (SFLCTL) record's own view — the detail record's own view always forces
 * folded regardless (see resolveSubfileExpanded), so this never applies there.
 * @param recordName - Name of the record being previewed (SFL or SFLCTL)
 */
export function sflInitiallyFolded(recordName: string): boolean {
    return sflControlAttributesFor(recordName)?.some(attr => /^SFLFOLD\(/i.test(attr.value)) ?? false;
};

/**
 * Finds an SFLCTL record's own SFLPAG() attribute (the candidate matching activeFormat, when
 * conditioned by more than one display format).
 * @param recordInfo - The SFLCTL record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function findOwnSflPagAttribute(recordInfo: FieldsPerRecord, activeFormat?: string): DdsAttribute | undefined {
    const candidates = recordInfo.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLPAG(')) ?? [];
    return pickForActiveFormat(candidates, activeFormat);
};

/**
 * Finds the SFLPAG (page size, i.e. number of subfile rows shown at once) for a subfile record,
 * by locating its control record (the one with SFLCTL(sflRecordName)) and reading SFLPAG() from it.
 * When conditioned by more than one display format (one SFLPAG() per format), picks the one
 * matching activeFormat.
 * @param sflRecordName - Name of the subfile (SFL) record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function findSubfilePageSize(sflRecordName: string, activeFormat?: string): number | undefined {
    const controlRecord = findSflControlRecord(sflRecordName);
    if (!controlRecord) {
        return undefined;
    };

    const pagAttr = findOwnSflPagAttribute(controlRecord, activeFormat);
    const match = pagAttr?.value.match(/SFLPAG\(\s*(\d+)\s*\)/i);
    return match ? parseInt(match[1], 10) : undefined;
};

/**
 * Finds the SFLLIN(spaces) value for a subfile record, read from its control record (SFLLIN is a
 * record-level keyword on the SFLCTL record). When present, the subfile is a horizontal subfile:
 * its records are laid out in several columns, `spaces` positions apart (attribute bytes
 * included). When conditioned by more than one display format, picks the one matching activeFormat.
 * @param sflRecordName - Name of the subfile (SFL) record
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function findSubfileLineSpacing(sflRecordName: string, activeFormat?: string): number | undefined {
    const candidates = findSflControlRecord(sflRecordName)?.attributes?.filter(a => a.value.toUpperCase().startsWith('SFLLIN(')) ?? [];
    const match = pickForActiveFormat(candidates, activeFormat)?.value.match(/SFLLIN\(\s*(\d+)\s*\)/i);
    return match ? parseInt(match[1], 10) : undefined;
};

/**
 * Finds the "other half" of a subfile pair: given the SFL detail record, its control record
 * (SFLCTL); given the control record, the SFL detail record it controls. Used to automatically
 * show the header (SFLCTL) alongside the detail rows (SFL), or vice versa, since neither preview
 * is complete on its own.
 * @param recordName - Name of an SFL or SFLCTL record
 */
export function findSubfilePairRecordName(recordName: string): string | undefined {
    const record = findRecord(recordName);
    if (!record) {
        return undefined;
    };

    if (isSflRecordInfo(record)) {
        return findSflControlRecord(recordName)?.record;
    };

    const sflctlAttr = record.attributes?.find(attr => attr.value.toUpperCase().startsWith('SFLCTL('));
    const match = sflctlAttr?.value.match(/^SFLCTL\(\s*([A-Za-z0-9@#$]+)\s*\)$/i);
    return match?.[1];
};

/**
 * Resolves a record's effective size: the live, display-format-aware resolution
 * (resolveRecordSizeForFormat) when a display format is actively selected in the preview, else the
 * cached parse-time size — unchanged behavior for files that don't declare multiple DSPSIZ formats.
 * @param recordName - Name of the record to resolve
 * @param activeFormat - Currently selected display format name (e.g. "*DS3"), or undefined
 */
export function getEffectiveSize(recordName: string, activeFormat?: string): DdsSize | undefined {
    if (activeFormat) {
        return resolveRecordSizeForFormat(recordName, activeFormat);
    };
    return findRecord(recordName)?.size;
};
