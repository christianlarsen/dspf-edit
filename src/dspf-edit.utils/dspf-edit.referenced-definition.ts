/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.referenced-definition.ts
*/

import { RefOverrides } from '../dspf-edit.model/dspf-edit.model';

/** Data types (position 35) of a field with no decimal positions. */
const TYPES_WITHOUT_DECIMALS = new Set(['A', 'X', 'W', 'M', 'O', 'J', 'E', 'L', 'T', 'Z']);

/**
 * Whether a referenced field is fully defined in the source, so the database field it refers to
 * changes nothing on the screen: its length (a plain number, not a +n/-n change), its data type and,
 * for a type with decimal positions, its decimal positions. With a length, data type or decimal
 * positions of its own, a referenced field doesn't take the database field's editing or validity
 * checking keywords either, as the DDS reference says.
 * @param overrides - The field's overrides of the referenced field
 */
export function isDefinedInSource(overrides: RefOverrides | undefined): boolean {
    const type = overrides?.type?.trim().toUpperCase();
    if (overrides?.length === undefined || !type) {
        return false;
    };
    return TYPES_WITHOUT_DECIMALS.has(type) || overrides.decimals !== undefined;
};
