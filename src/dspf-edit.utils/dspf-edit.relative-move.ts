/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.relative-move.ts

    Moving elements positioned relative to the one before them ("+n" Position, blank Line), keeping
    them relative when the setting asks for it.
*/

import { RelativePosition } from '../dspf-edit.model/dspf-edit.model';

/** A positioned field or constant of the record, as parsed. */
export interface PositionedElement {
    lineIndex: number;
    name: string;
    row: number;
    col: number;
    relative?: RelativePosition;
};

/** Where an element is moved to, in record-local coordinates. */
export interface ElementMove {
    lineIndex: number;
    row: number;
    col: number;
};

/** What to write on an element's source line. */
export interface PositionEdit {
    lineIndex: number;
    /** The new Line, or undefined to leave it as it is (blank, for one on the row of the one before) */
    row?: number;
    /** The new Position: a column, or n for "+n" */
    col: number | { plus: number };
};

/** The outcome of moving some elements. */
export type MovePlan =
    | { refused: string[]; reason: 'row' | 'col' }
    | { edits: PositionEdit[]; followers: string[] };

/** The lowest and highest "+n", as the DDS reference allows them. */
export const MIN_PLUS = 1;
export const MAX_PLUS = 99;

/**
 * Works out what to write in the source to move some elements of a record.
 * @param elements - The record's positioned fields and constants
 * @param moves - Where each moved element goes
 * @param keepRelative - Keep "+n" positions relative (the setting off): an element moved along its row
 * gets a new "+n", and one that can't stay relative refuses the whole move. Otherwise each moved
 * element gets a fixed position, as it always did.
 * @returns The edits, and the elements that aren't moved but move with them, being positioned after
 * one that moves; or the elements that can't be moved and why: to another row, or before the end of
 * the element before them (or more than 99 positions after it)
 */
export function planMoves(elements: readonly PositionedElement[], moves: readonly ElementMove[], keepRelative: boolean): MovePlan {
    const byLine = new Map(elements.map(element => [element.lineIndex, element]));
    const moveOf = new Map(moves.map(move => [move.lineIndex, move]));
    const final = new Map<number, { row: number; col: number }>();
    const edits: PositionEdit[] = [];
    const followers: string[] = [];
    const refusedRow: string[] = [];
    const refusedCol: string[] = [];

    for (const element of [...elements].sort((a, b) => a.lineIndex - b.lineIndex)) {
        const relative = element.relative;
        const previous = relative?.previousLine !== undefined ? byLine.get(relative.previousLine) : undefined;
        const previousFinal = previous ? final.get(previous.lineIndex) : undefined;
        // Where the "+n" counts from once the element before it is where it ends up
        const base = relative && previous && previousFinal
            ? previousFinal.col + (relative.base - previous.col)
            : relative?.base;
        const rowOfPrevious = previousFinal?.row ?? element.row;
        const move = moveOf.get(element.lineIndex);

        if (move) {
            if (relative && keepRelative) {
                if (move.row !== (relative.rowFromPrevious ? rowOfPrevious : element.row)) {
                    refusedRow.push(element.name);
                } else if (relative.colRelative) {
                    const plus = move.col - (base ?? 0);
                    if (plus < MIN_PLUS || plus > MAX_PLUS) {
                        refusedCol.push(element.name);
                    } else {
                        edits.push({ lineIndex: element.lineIndex, col: { plus } });
                    };
                } else {
                    edits.push({ lineIndex: element.lineIndex, col: move.col });
                };
            } else {
                edits.push({ lineIndex: element.lineIndex, row: move.row, col: move.col });
            };
            final.set(element.lineIndex, { row: move.row, col: move.col });
        } else if (relative) {
            const row = relative.rowFromPrevious ? rowOfPrevious : element.row;
            const col = relative.colRelative ? (base ?? 0) + (element.col - relative.base) : element.col;
            if (row !== element.row || col !== element.col) {
                followers.push(element.name);
            };
            final.set(element.lineIndex, { row, col });
        } else {
            final.set(element.lineIndex, { row: element.row, col: element.col });
        };
    };

    if (refusedRow.length > 0) {
        return { refused: refusedRow, reason: 'row' };
    };
    if (refusedCol.length > 0) {
        return { refused: refusedCol, reason: 'col' };
    };
    return { edits, followers };
};
