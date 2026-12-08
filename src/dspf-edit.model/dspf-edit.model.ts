/*
  Christian Larsen, 2025
  "Display file DDS edit"
  dspf-edit.model.ts
*/

/**
 * Represents any possible DDS element type.
 */
export type DdsElement =
  | DdsFile
  | DdsRecord
  | DdsAttribute
  | DdsField
  | DdsFieldAttribute
  | DdsConstant
  | DdsConstantAttribute
  | DdsGroup
  | DdsIndicators;

/**
 * Represents a general DDS attribute.
 */
export interface DdsAttribute {
  kind: 'attribute';
  lineIndex: number;
  lastLineIndex?: number;
  value: string;
  attribute?: string;
  indicators?: DdsIndicator[];
  attributes?: DdsAttribute[];
  children?: DdsElement[];
  /** Set when this line is conditioned by a display format name (e.g. "*DS3") instead of/besides indicators. */
  displayFormat?: string;
};

/**
 * Represents an indicator (e.g., *IN01).
 */
export interface DdsIndicator {
  active: boolean;
  number: number;
  /**
   * Zero-based index of the AND-group this indicator belongs to, when the element/keyword is
   * conditioned by more than 3 ANDed indicators (continued across lines with 'A' in position 7)
   * and/or several OR'd conditions (each starting with 'O' in position 7) — see "Condition for
   * display files (positions 7 through 16)" in the DDS reference. All indicators sharing the same
   * `group` are ANDed together; different groups are ORed. Undefined (or 0) is the common case: a
   * single AND group, exactly as coded on the element's own line.
   */
  group?: number;
};

/**
 * Splits a flat, group-tagged indicator array (as produced by the parser — see `DdsIndicator.group`)
 * back into its OR'd AND-groups, in group order. Indicators with no `group` all fall into the same
 * (first) group, so a plain, non-continued element's indicators come back as a single group.
 * Shared by every consumer that needs to evaluate or display the AND/OR structure (indicator
 * simulation, tree labels, tooltips) so they all agree on the same grouping.
 * @param indicators - The element's indicators, possibly spanning several OR'd AND-groups
 */
export function groupIndicatorsByCondition(indicators?: DdsIndicator[]): DdsIndicator[][] {
  if (!indicators || indicators.length === 0) {
      return [];
  };

  const groups = new Map<number, DdsIndicator[]>();
  for (const ind of indicators) {
    const key = ind.group ?? 0;
    const group = groups.get(key);
    if (group) {
        group.push(ind);
    } else {
        groups.set(key, [ind]);
    };
  };

  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, group]) => group);
};

/**
 * Represents a size definition for a DDS display or window.
 */
export interface DdsSize {
  rows: number;
  cols: number;
  name?: string;
  source: 'default' | 'window';
  originRow : number;
  originCol : number;
  /**
   * Set when this size was inherited rather than defined locally: either because the record's own
   * WINDOW() keyword names another record (WINDOW(other-record)) instead of giving row/col/rows/cols
   * directly, or because it's an SFL/SFLCTL record that borrows its pair's window. Names the record
   * that actually owns/defines the window (e.g. its WDWTITLE), so previews can show that owner too.
   */
  sharedFromRecord?: string;
};

// ELEMENT-SPECIFIC INTERFACES

/** DDS File element */
export interface DdsFile {
  kind: 'file';
  lineIndex: number;
  attributes?: DdsAttribute[];
  indicators?: DdsIndicator[];
  attribute?: string;
  children?: DdsElement[];
};

/** DDS Record element */
export interface DdsRecord {
  kind: 'record';
  name: string;
  lineIndex: number;
  endIndex?: number;
  attribute?: string;
  children?: DdsElement[];
  attributes?: DdsAttribute[];
  indicators?: DdsIndicator[];
  size?: DdsSize;
};

/** DDS Field element */
/**
 * What a referenced field (position 29 `R`) overrides of the field it references, per the DDS
 * reference: a length or decimal positions given as a new value or as an increase/decrease (+n/-n),
 * and a data type/keyboard shift (position 35). Anything left blank is copied from the referenced field.
 */
export interface RefOverrides {
  length?: number;
  lengthDelta?: number;
  decimals?: number;
  decimalsDelta?: number;
  type?: string;
};

/**
 * How a field or constant is positioned relative to the one before it in its record (DDS relative
 * record format): with "+n" in its Position, and/or with its Line left blank.
 */
export interface RelativePosition {
  /** Its Position is "+n": n blank positions after the end of the element before it */
  colRelative: boolean;
  /** Its Line is blank: on the same row as the element before it */
  rowFromPrevious: boolean;
  /** The column the "+n" counts from: the end of the element before it (its column plus its width on the screen) */
  base: number;
  /** Source line of the element before it, if there is one */
  previousLine?: number;
};

export interface DdsField {
  kind: 'field';
  name: string;
  type?: string;
  length?: number;
  decimals?: number;
  usage: string;
  row?: number;
  column?: number;
  hidden?: boolean;
  referenced?: boolean;
  /** For a referenced field: the field/file/library its type/length/decimals are borrowed from,
   * parsed from its REFFLD() keyword (or, absent one, its own name in an R-flagged field).
   * `recordFormat` is set when the field name was qualified as record-format-name/field-name,
   * disambiguating a field name that exists in more than one format of the referenced file. */
  refTarget?: { fieldName: string; file?: string; library?: string; recordFormat?: string };
  /** For a referenced field: what it overrides of the referenced field's type/length/decimals. */
  refOverrides?: RefOverrides;
  lineIndex: number;
  recordname: string;
  attribute?: string;
  children?: DdsElement[];
  attributes?: DdsAttribute[];
  indicators?: DdsIndicator[];
  /** Set when this field's line is conditioned by a display format name (e.g. "*DS3"). */
  displayFormat?: string;
  /** Set when its position is relative to the element before it */
  relative?: RelativePosition;
};

/** Field attribute (e.g., EDTCDE, DSPATR) */
export interface DdsFieldAttribute {
  kind: 'fieldAttribute';
  lineIndex: number;
  lastLineIndex: number;
  value: string;
  attribute?: string;
  indicators?: DdsIndicator[];
  attributes?: DdsAttribute[];
  children?: DdsElement[];
};

/** DDS Constant element */
export interface DdsConstant {
  kind: 'constant';
  name: string;
  row: number;
  column: number;
  lineIndex: number;
  /** Last source line of its text, when it is continued on further lines */
  lastLineIndex?: number;
  recordname: string;
  attribute?: string;
  attributes?: DdsAttribute[];
  indicators?: DdsIndicator[];
  children?: DdsElement[];
  /** Set when this constant's line is conditioned by a display format name (e.g. "*DS3"). */
  displayFormat?: string;
  /** Set when its position is relative to the element before it */
  relative?: RelativePosition;
};

/** Constant attribute (similar to field attributes but for constants) */
export interface DdsConstantAttribute {
  kind: 'constantAttribute';
  lineIndex: number;
  lastLineIndex: number;
  value: string;
  attribute?: string;
  indicators?: DdsIndicator[];
  attributes?: DdsAttribute[];
  children?: DdsElement[];
};

/** Attribute group (e.g., "Attributes" node in a tree) */
export interface DdsAttributeGroup {
  kind: 'attributeGroup';
  lineIndex: number;
  attribute: 'Attributes';
  attributes: DdsAttribute[];
};

/** Indicators container */
export interface DdsIndicators {
  kind: 'indicatornode';
  indicator: DdsIndicator;
  lineIndex: number;
  attribute?: string;
  attributes?: DdsAttribute[];
  indicators?: DdsIndicator[];
  children?: DdsElement[];
};

/** DDS Group element (can contain multiple child elements) */
export interface DdsGroup {
  kind: 'group';
  children: DdsElement[];
  lineIndex: number;
  attribute: string;
  attributes?: DdsAttribute[];
  indicators?: DdsIndicator[];
};

// SIZE-RELATED INTERNAL STRUCTURES

/**
 * Raw size attributes extracted from DDS source.
 */
interface DdsSizeAttributes {
  numDsply: number;
  maxRow1: number;
  maxCol1: number;
  nameDsply1: string;
  maxRow2: number;
  maxCol2: number;
  nameDsply2: string;
};

/** Global storage for file size attributes */
export let fileSizeAttributes: DdsSizeAttributes = {
  numDsply: 0,
  maxRow1: 0,
  maxCol1: 0,
  nameDsply1: '',
  maxRow2: 0,
  maxCol2: 0,
  nameDsply2: ''
};

// FIELD & CONSTANT INFO STRUCTURES

/** Simplified field info (used for reporting/grouping) */
export interface FieldInfo {
  name: string;
  type?: string;
  usage?: string;
  row: number;
  col: number;
  length: number;
  decimals?: number;
  /** True for a referenced field (REFFLD/position-29 `R`): its type/length live in the external database field, not in this source. */
  referenced?: boolean;
  /** For a referenced field: what it overrides of the referenced field's type/length/decimals. */
  refOverrides?: RefOverrides;
  attributes: AttributeWithIndicators[];
  indicators?: DdsIndicator[];
  lineIndex: number;
  lastLineIndex: number;
  /** Set when this field's line is conditioned by a display format name (e.g. "*DS3"). */
  displayFormat?: string;
  /** Set when its position is relative to the element before it */
  relative?: RelativePosition;
};

/** Simplified constant info */
export interface ConstantInfo {
  name: string;
  type?: string;
  row: number;
  col: number;
  length: number;
  attributes: AttributeWithIndicators[];
  indicators?: DdsIndicator[];
  lineIndex: number;
  lastLineIndex: number;
  /** Set when this constant's line is conditioned by a display format name (e.g. "*DS3"). */
  displayFormat?: string;
  /** Set when its position is relative to the element before it */
  relative?: RelativePosition;
};

/*** Attribute with indicadors info */
export interface AttributeWithIndicators {
  value: string;
  indicators?: DdsIndicator[];
  lineIndex: number;
  lastLineIndex: number;
  /** Set when this attribute's line is conditioned by a display format name (e.g. "*DS3"). */
  displayFormat?: string;
};

/** Record container for fields & constants */
export interface FieldsPerRecord {
  record: string;
  attributes?: DdsAttribute[];
  fields: FieldInfo[];
  constants: ConstantInfo[];
  size?: DdsSize;
  startIndex: number;
  endIndex: number;
};

// GLOBAL DATA ARRAYS

export let records: string[] = [];
export let fieldsPerRecords: FieldsPerRecord[] = [];
export let attributesFileLevel: DdsAttribute[] = [];

/**
 * DDS system keywords whose on-screen text is fixed regardless of whatever else is parsed for the
 * element they're coded on. Usable either as a field's name (in place of a regular
 * type/length/usage definition — the system supplies the value) or coded bare, unquoted, in the
 * position a constant's literal text would occupy (the more common real-world form). Shared by the
 * preview (what text/width to draw) and the "Center" command (what width to center around) so both
 * agree on these fields' real screen footprint instead of the raw, misleadingly short source name.
 */
export const SYSTEM_FIELD_PLACEHOLDER: Record<string, string> = {
  DATE: 'DD-DD-DD',
  TIME: 'TT:TT:TT',
  USER: 'UUUUUUUUUU',
  SYSNAME: 'SSSSSSSS'
};

// UTILITY FUNCTIONS

/**
 * Get the default display size from the global file size attributes.
 */
export function getDefaultSize(): DdsSize {
  return {
    rows: fileSizeAttributes.maxRow1,
    cols: fileSizeAttributes.maxCol1,
    name: fileSizeAttributes.nameDsply1,
    source: 'default',
    originCol : 1,
    originRow : 1
  };
};

/**
 * The parsed record with this name, or undefined when there's none.
 * @param recordName - Name of the record to find.
 */
export function findRecord(recordName: string): FieldsPerRecord | undefined {
  return fieldsPerRecords.find(r => r.record === recordName);
};

/**
 * Checks if a record with the given name exists in the records array.
 * @param recordName - The name of the record to check
 * @returns True if the record exists (case-insensitive comparison)
 */
export function recordExists(recordName: string): boolean {
  return records.includes(recordName.toUpperCase());
};

/**
 * Get the size information for a specific record by name.
 * @param recordName - Name of the record to find.
 */
export function getRecordSize(recordName: string): DdsSize | undefined {
  const recordEntry = findRecord(recordName);
  return recordEntry?.size;
};

/**
 * For a subfile detail (SFL) record, the lowest row a new field/constant can validly occupy: one
 * past the last row occupied by its SFLCTL header's own fields/constants — DDS doesn't allow a
 * subfile-control record's static content to overlap the subfile record's own fields (see the SFL
 * keyword reference), and the repeating detail area always starts below wherever the header ends.
 * Returns undefined when the record isn't a subfile detail record, or its header has no
 * fields/constants of its own (nothing to avoid).
 * @param recordName - Name of the record being added to
 */
export function getSubfileMinDetailRow(recordName: string): number | undefined {
  const record = findRecord(recordName);
  if (!record || !record.attributes?.some(attr => attr.value === 'SFL')) {
    return undefined;
  };

  const control = fieldsPerRecords.find(r =>
    r.attributes?.some(attr => {
      const match = attr.value.match(/^SFLCTL\(\s*([A-Za-z0-9@#$]+)\s*\)$/i);
      return Boolean(match && match[1].toUpperCase() === recordName.toUpperCase());
    })
  );
  if (!control) {
    return undefined;
  };

  const headerRows = [
    ...control.fields.map(f => f.row),
    ...control.constants.map(c => c.row)
  ].filter((r): r is number => typeof r === 'number' && r > 0);

  return headerRows.length > 0 ? Math.max(...headerRows) + 1 : undefined;
};

/**
 * Get all records that have size information.
 */
export function getAllRecordSizes(): Array<{ record: string; size: DdsSize }> {
  return fieldsPerRecords
    .filter(r => r.size)
    .map(r => ({ record: r.record, size: r.size! }));
};

/**
 * Lists the display formats declared in DSPSIZ (e.g. *DS3/*DS4), if the file declares more than
 * one. Used to offer a format switcher in the preview; empty when the file has a single size.
 */
export function getAvailableDisplayFormats(): Array<{ name: string; rows: number; cols: number }> {
  const formats: Array<{ name: string; rows: number; cols: number }> = [];

  if (fileSizeAttributes.nameDsply1) {
    formats.push({ name: fileSizeAttributes.nameDsply1, rows: fileSizeAttributes.maxRow1, cols: fileSizeAttributes.maxCol1 });
  };
  if (fileSizeAttributes.nameDsply2) {
    formats.push({ name: fileSizeAttributes.nameDsply2, rows: fileSizeAttributes.maxRow2, cols: fileSizeAttributes.maxCol2 });
  };

  return formats;
};

/**
 * Gets the default (non-window) screen size for a specific named display format (e.g. "*DS3"),
 * as declared in DSPSIZ. Undefined if the name doesn't match either declared format.
 * @param formatName - The display format name to look up
 */
export function getSizeForFormat(formatName: string): DdsSize | undefined {
  const format = getAvailableDisplayFormats().find(f => f.name === formatName);
  if (!format) {
    return undefined;
  };

  return {
    rows: format.rows,
    cols: format.cols,
    name: format.name,
    source: 'default',
    originCol: 1,
    originRow: 1
  };
};

// POSITION BOUNDS AND ELEMENT LOOKUPS

/**
 * Gets the maximum rows value from fileSizeAttributes
 */
function getMaxRows(): number {
  const maxRow1 = fileSizeAttributes.maxRow1 || 0;
  const maxRow2 = fileSizeAttributes.maxRow2 || 0;
  const maxRow = Math.max(maxRow1, maxRow2);
  return maxRow > 0 ? maxRow : 27;
};

/**
 * Gets the maximum columns value from fileSizeAttributes
 */
function getMaxCols(): number {
  const maxCol1 = fileSizeAttributes.maxCol1 || 0;
  const maxCol2 = fileSizeAttributes.maxCol2 || 0;
  const maxCol = Math.max(maxCol1, maxCol2);
  return maxCol > 0 ? maxCol : 132;
};

/**
 * Bounds a new field's or constant's position can validly land in, for a given record. When the
 * record is a window, that's its own (typically smaller) content rectangle, not the whole file's
 * declared screen size; a non-window (base display) record uses the whole file's declared size. For a
 * subfile detail (SFL) record, `minRow` also excludes whatever rows its SFLCTL header's own
 * fields/constants occupy — DDS doesn't allow a subfile-control record's static content to overlap
 * the subfile record's own fields.
 * @param recordName - The record to resolve bounds for
 */
export function getPositionBounds(recordName: string): { minRow: number; maxRows: number; maxCols: number } {
  const size = getRecordSize(recordName);
  const minRow = getSubfileMinDetailRow(recordName) ?? 1;
  if (size?.source === 'window') {
    return { minRow, maxRows: size.rows, maxCols: size.cols };
  };
  return { minRow, maxRows: getMaxRows(), maxCols: getMaxCols() };
};

/**
 * Checks if a field already exists in the specified record using the parsed model data
 * 
 * @param fieldName - The field name to check (case-insensitive)
 * @param recordName - The record name to search in
 * @returns true if field exists, false otherwise
 */
export function fieldExistsInRecord(fieldName: string, recordName: string): boolean {
  // Find the record in the parsed data
  const record = fieldsPerRecords.find(r => 
    r.record.toUpperCase() === recordName.toUpperCase()
  );
  
  if (!record) {
    return false; // Record not found
  };
  
  // Check if field exists in this record's fields array
  return record.fields.some(field => 
    field.name.toUpperCase() === fieldName.toUpperCase()
  );
};

/**
 * Gets field information including type and length.
 * @param element - The DDS field element
 * @returns Field information or null if not found
 */
export function getFieldInfo(element: DdsField): FieldInfo | null | undefined {
  const recordInfo = findRecord(element.recordname);
  if (!recordInfo) {
    return null;
  };

  return recordInfo.fields.find(field => field.name === element.name);
};

/**
 * How many keywords (attributes) a field or constant has, from the parsed model.
 * @param element - The DDS field or constant element
 * @returns The number of attributes, or undefined when the element isn't found
 */
export function getNumberOfAttributesForElement(element: DdsField | DdsConstant): number | undefined {
  // If element doesn't have required properties, return undefined
  if (!element.name || !element.recordname) {
    return undefined;
  };

  // Find the record that contains this element
  const recordEntry = findRecord(element.recordname);
  if (!recordEntry) {
    return undefined;
  };

  // Determine if we're looking for a field or constant
  const isConstant = element.kind === 'constant';
  const targetArray = isConstant ? recordEntry.constants : recordEntry.fields;

  // Find the specific field/constant by name
  const targetElement = targetArray.find(item => item.name === element.name);
  if (!targetElement) {
    return undefined;
  };

  // Return the attributes directly from the structure
  return (targetElement.attributes.length) || 0;
};
