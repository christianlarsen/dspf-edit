/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.describe.ts
*/

// Texts that describe DDS elements in the tree view and its tooltips: field size and type,
// referenced fields, indicator conditions.

import { getResolvedRef, RefKeywordTarget, parseRefKeyword } from '../dspf-edit.ibmi/dspf-edit.ibmi-integration';
import { DdsElement, DdsAttribute, attributesFileLevel, DdsIndicator, groupIndicatorsByCondition } from '../dspf-edit.model/dspf-edit.model';
import { ExtensionState } from '../dspf-edit.states/state';

/**
 * Describes a DDS field element, returning its size, type, and position information.
 * @param field - The DDS element to describe
 * @returns A formatted string describing the field's properties
 */
function formatFieldSize(length?: number, decimals?: number): string {
    return decimals && decimals > 0 ? `(${length}:${decimals})` : `(${length})`;
};

export function describeDdsField(field: DdsElement): string {
    if (field.kind !== 'field') {
        return 'Not a field.';
    };

    const row = field.row?.toString().padStart(2, '0') ?? '--';
    const col = field.column?.toString().padStart(2, '0') ?? '--';

    if (field.hidden) {
        return `${formatFieldSize(field.length, field.decimals)}${field.type} (Hidden)`;
    };

    if (field.referenced) {
        const documentUri = ExtensionState.lastDdsDocument?.uri.toString();
        const resolved = documentUri ? getResolvedRef(documentUri, field.recordname, field.name, field.refOverrides) : undefined;

        if (resolved) {
            return `${formatFieldSize(resolved.length, resolved.decimals)}${resolved.type} [${col},${row}] (Ref)`;
        };
        return `⏳ Referenced, pending [${col},${row}]`;
    };

    return `${formatFieldSize(field.length, field.decimals)}${field.type} [${col},${row}]`;
};

/**
 * Describes a DDS constant element, returning its position information.
 * @param field - The DDS element to describe (should be a constant)
 * @returns A formatted string with the constant's row and column position
 */
export function describeDdsConstant(field: DdsElement): string {
    if (field.kind !== 'constant') {
        return 'Not a constant.';
    };

    const row = field.row?.toString().padStart(2, '0') ?? '--';
    const col = field.column?.toString().padStart(2, '0') ?? '--';
    return `[${row},${col}]`;
};

/**
 * Describes a DDS record element.
 * @param field - The DDS element to describe (should be a record)
 * @returns Currently returns an empty string (placeholder for future implementation)
 */
export function describeDdsRecord(field: DdsElement): string {
    if (field.kind !== 'record') {
        return 'Not a record.';
    };
    return '';
};

/**
 * Describes a DDS file element.
 * @param field - The DDS element to describe (should be a file)
 * @returns Currently returns an empty string (placeholder for future implementation)
 */
export function describeDdsFile(field: DdsElement): string {
    if (field.kind !== 'file') {
        return 'Not a file.';
    };
    return '';
};

/** The REF() keyword's target among the given attributes, if any. */
function findRefTarget(attributes: DdsAttribute[] | undefined): RefKeywordTarget | undefined {
    const attr = attributes?.find(a => /^REF\(/i.test(a.value.trim()));
    return attr ? parseRefKeyword(attr.value) : undefined;
};

/** Formats a REF() target as [library/]file [record-format]. */
function formatRefTarget(ref: RefKeywordTarget): string {
    const qualifiedFile = ref.library ? `${ref.library}/${ref.file}` : ref.file;
    return ref.recordFormat ? `${qualifiedFile} ${ref.recordFormat}` : qualifiedFile;
};

/**
 * Describes where a referenced field takes its definition from, in the same order the resolver
 * (resolveReferencedField) looks it up: the file named in its own REFFLD() (or *SRC, this same
 * source), otherwise the REF() file. With neither, DDS itself defaults to *SRC.
 * @param field - The DDS element to describe (should be a referenced field)
 * @returns e.g. "UPDUSR in *LIBL/HTPFREF (file-level REF)", or an empty string if not referenced
 */
export function describeReferenceSource(field: DdsElement): string {
    if (field.kind !== 'field' || !field.referenced) {
        return '';
    };

    const target = field.refTarget ?? { fieldName: field.name };
    const qualifiedField = target.recordFormat ? `${target.recordFormat}/${target.fieldName}` : target.fieldName;
    if (target.file?.toUpperCase() === '*SRC') {
        return `${qualifiedField} earlier in this source (REFFLD *SRC)`;
    };
    if (target.file) {
        const qualifiedFile = target.library ? `${target.library}/${target.file}` : target.file;
        return `${qualifiedField} in ${qualifiedFile} (REFFLD)`;
    };

    const fileRef = findRefTarget(attributesFileLevel);
    if (fileRef) {
        return `${qualifiedField} in ${formatRefTarget(fileRef)} (file-level REF)`;
    };
    return `${qualifiedField} earlier in this source (no file in REFFLD and no REF keyword: *SRC)`;
};

/**
 * Formats DDS indicators into a readable string representation. Indicators sharing the same
 * `group` (ANDed together, e.g. via an 'A'-continuation line) are shown side by side; different
 * groups (ORed, started by an 'O'-continuation line) are separated by " OR ". Indicators with no
 * `group` (the common case) are all treated as a single group, so this is identical to before for
 * every non-continued element.
 * @param indicators - Array of DDS indicators to format
 * @returns A formatted string showing indicators with their active/inactive status
 */
export function formatDdsIndicators(indicators?: DdsIndicator[]): string {
    if (!indicators || indicators.length === 0) {
        return '';
    };

    const formatGroup = (group: DdsIndicator[]) => group.map(ind => {
        const status = ind.active ? ' ' : 'N';
        const number = ind.number.toString().padStart(2, '0');
        return `${status}${number}`;
    }).join('');

    const indicatorStr = `[${groupIndicatorsByCondition(indicators).map(formatGroup).join(' OR ')}]`;

    return indicatorStr;
};

/**
 * Spells out a full indicator condition as a human-readable boolean expression, e.g.
 * "51 AND NOT 61 AND 53  OR  52  OR  81 AND 82" — the same AND/OR structure formatDdsIndicators
 * encodes compactly, for use in tooltips.
 * @param indicators - Array of DDS indicators to describe
 * @returns A human-readable condition string, or '' when unconditioned
 */
export function formatIndicatorCondition(indicators?: DdsIndicator[]): string {
    if (!indicators || indicators.length === 0) {
        return '';
    };

    const describeIndicator = (ind: DdsIndicator) => `${ind.active ? '' : 'NOT '}${ind.number.toString().padStart(2, '0')}`;
    const describeGroup = (group: DdsIndicator[]) => group.map(describeIndicator).join(' AND ');

    return groupIndicatorsByCondition(indicators).map(describeGroup).join('  OR  ');
};
