/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.input-validation.ts
*/

// Checks for what the user types in input boxes (validateInput callbacks).

/**
 * Validates numeric input within range
 * 
 * Ensures that user input is a valid number within the specified range.
 * Used for validating row and column positions.
 * 
 * @param value - The input value to validate
 * @param min - Minimum allowed value (inclusive)
 * @param max - Maximum allowed value (inclusive)  
 * @param fieldName - Name of the field being validated (for error messages)
 * @returns Validation error message or null if valid
 */
export function validateNumericRange(value: string, min: number, max: number, fieldName: string): string | null {
    if (!value || value.trim() === '') {
        return `${fieldName} cannot be empty.`;
    };

    const num = Number(value.trim());
    if (isNaN(num)) {
        return `${fieldName} must be a valid number.`;
    };

    if (num < min || num > max) {
        return `${fieldName} must be between ${min} and ${max}.`;
    };

    return null;
};
