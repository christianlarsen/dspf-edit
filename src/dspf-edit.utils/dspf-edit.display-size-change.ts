/*
    Christian Larsen, 2026
    "Display file DDS edit"
    dspf-edit.utils/dspf-edit.display-size-change.ts
*/

// Changing the display sizes a file declares: adding one, removing one, or changing which one is
// the primary (the first in DSPSIZ). Works on the source lines only, so it can be tested without
// an editor: planDisplaySizeChange returns the whole source as it will be afterwards.
//
// The primary size is what a display that can show both sizes uses: a 27x132 display shows a file
// with DSPSIZ(24 80 *DS3 27 132 *DS4) in 24x80. Lines with no display size condition belong to the
// primary size (DDS reference, "Display size condition names"), so:
// - Changing the primary turns the unconditioned line of a keyword that also has a line for the
//   other size into a line for the old primary, the way STRSDA writes it (*DS4 WINDOW(...) and
//   *DS3 WINDOW(...)), so each size keeps its own value.
// - Removing a size deletes the lines for it, and the remaining size's own lines replace the
//   unconditioned ones and lose their condition.

import { getContinuationChar, joinContinuedKeywordParts, tokenizeKeywordText } from '../dspf-edit.parser/dspf-edit.parser';
import { DDS_COL, KEYWORD_AREA_WIDTH, KEYWORD_LINE_PREFIX } from './dspf-edit.dds-line';
import { DisplaySize, STANDARD_DISPLAY_SIZES, generateDspsizLines, writeDisplayFormatCondition } from './dspf-edit.display-size';

/** What a change of display sizes does to the source. */
export interface DisplaySizeChangePlan {
    /** The whole source afterwards (the same lines when refused) */
    lines: string[];
    /** The lines that are deleted, described for the confirmation ("CTL01: *DS3 WINDOW(4 10 15 40)") */
    removed: string[];
    /** Why nothing can be changed, when it can't */
    refusal?: string;
};

/**
 * Keywords a record (or the file) has only one of per display size: a line for one size replaces
 * the unconditioned one for that size, instead of adding to it (as DSPATR or COLOR lines do).
 */
const ONE_PER_SIZE = new Set(['WINDOW', 'WDWTITLE', 'SFLPAG', 'SFLSIZ', 'SFLLIN', 'MSGLOC', 'SFLMSGRCD']);

interface SizeCondition {
    name: string;
    /** N in column 8: every size but `name` */
    not: boolean;
};

/** One statement of the source: a line and the lines it continues onto. */
interface Statement {
    start: number;
    end: number;
    kind: 'element' | 'keywords' | 'location';
    /** The record line, the field line or the constant line the statement belongs to; -1 at file level */
    owner: number;
    record?: string;
    condition?: SizeCondition;
};

class Refusal extends Error { };

/**
 * Plans the change from the display sizes a file declares now to the ones it should declare.
 * @param lines - The source lines
 * @param current - The size names declared now, primary first (['*DS3'] when DSPSIZ is missing)
 * @param target - The size names to declare, primary first
 */
export function planDisplaySizeChange(lines: string[], current: string[], target: string[]): DisplaySizeChangePlan {
    try {
        return applyChange(lines, current, target);
    } catch (error) {
        if (error instanceof Refusal) {
            return { lines, removed: [], refusal: error.message };
        };
        throw error;
    }
};

function applyChange(lines: string[], current: string[], target: string[]): DisplaySizeChangePlan {
    const removed: string[] = [];
    const work: (string | null)[] = [...lines];
    const insertsAfter = new Map<number, string[]>();
    const statements = readStatements(lines, current);

    const reordering = current.length === 2 && target.length === 2 && current[0] !== target[0];
    const removing = current.length === 2 && target.length === 1;

    if ((reordering || removing) && statements.some(s => s.kind === 'location')) {
        throw new Refusal("Some fields or constants have their own position for the other display size, on a line of its own below them. Change the display sizes by hand for now: those lines aren't supported yet.");
    };

    const describe = (s: Statement) => {
        const text = lines.slice(s.start, s.end + 1).map(l => l.substring(DDS_COL.FORM_TYPE + 1)).join(' ');
        return `${s.record ?? 'File'}: ${text.replace(/\s+/g, ' ').trim()}`;
    };

    if (reordering) {
        const [oldPrimary, oldSecondary] = current;
        for (const statement of statements) {
            if (statement.kind === 'location' || !statement.condition || !appliesOnlyTo(statement.condition, oldSecondary, current)) {
                continue;
            };
            for (const key of oneSizeKeys(work, statement)) {
                const partner = findUnconditionedPartner(statements, statement, key, work);
                if (partner) {
                    moveToConditionedLine(work, insertsAfter, partner, key, oldPrimary);
                };
            };
        };
    };

    if (removing) {
        const keep = target[0];
        const drop = current.find(name => name !== keep)!;
        for (const statement of statements) {
            if (!statement.condition) {
                continue;
            };
            if (appliesOnlyTo(statement.condition, drop, current)) {
                // Its lines, and when it's a field or a constant, the keyword lines below it too
                const ownLines = statement.kind === 'element'
                    ? statements.filter(s => s === statement || s.owner === statement.start)
                    : [statement];
                for (const s of ownLines) {
                    deleteStatement(work, s);
                };
                removed.push(describe(statement));
                continue;
            };

            // For the size that stays: its own value replaces the unconditioned one
            for (const key of oneSizeKeys(work, statement)) {
                const partner = findUnconditionedPartner(statements, statement, key, work);
                if (partner) {
                    removed.push(`${partner.record ?? 'File'}: ${tokenFor(work, partner, key)}`);
                    removeKeyword(work, partner, key);
                };
            };
            work[statement.start] = clearCondition(work[statement.start]!);
        };
    };

    replaceDspsiz(work, statements, lines, target);

    const result: string[] = [];
    work.forEach((line, index) => {
        if (line !== null) {
            result.push(...line.split('\n'));
        };
        result.push(...(insertsAfter.get(index) ?? []));
    });
    return { lines: result, removed };
};

// READING THE SOURCE

function isSkipped(line: string): boolean {
    return line.trim() === '' || line.length < 7 || line.charAt(6) === '*';
};

function keywordArea(line: string): string {
    return line.substring(DDS_COL.KEYWORD_START, DDS_COL.KEYWORD_END);
};

/**
 * Reads the display size condition in columns 8-16 (`*DS4`, `N*DS3`), if there is one.
 * @throws Refusal for a display size name the file doesn't declare as one of the standard sizes
 */
function readCondition(line: string, lineNumber: number, declared: string[]): SizeCondition | undefined {
    const zone = line.substring(7, 16).trim();
    const match = zone.match(/^(N?)(\*[A-Z0-9]+)$/i);
    if (!match) {
        return undefined;
    };
    const name = match[2].toUpperCase();
    if (!declared.includes(name)) {
        throw new Refusal(`Line ${lineNumber}: ${name} isn't one of the display sizes the file declares (${declared.join(', ')}). Fix it before changing the display sizes.`);
    };
    return { name, not: match[1].toUpperCase() === 'N' };
};

function readStatements(lines: string[], declared: string[]): Statement[] {
    const statements: Statement[] = [];
    let owner = -1;
    let record: string | undefined;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (isSkipped(line)) {
            continue;
        };

        const start = i;
        while (i + 1 < lines.length && getContinuationChar(keywordArea(lines[i])) && !isSkipped(lines[i + 1])) {
            i++;
        };

        const isRecord = line.charAt(DDS_COL.NAME_TYPE) === 'R';
        const name = line.substring(DDS_COL.NAME_START, DDS_COL.NAME_END).trim();
        const position = line.substring(DDS_COL.ROW_START, DDS_COL.COL_END).trim();
        const keywords = keywordArea(line).trim();

        let kind: Statement['kind'] = 'keywords';
        if (!isRecord && name === '' && position !== '' && keywords === '') {
            kind = 'location';
        } else if (isRecord || name !== '' || position !== '') {
            kind = 'element';
            owner = start;
            if (isRecord) {
                record = name;
            };
        };

        const condition = readCondition(line, start + 1, declared);
        statements.push({ start, end: i, kind, owner: kind === 'element' ? start : owner, record, condition });
    };

    return statements;
};

/** Whether a condition holds for `size` and not for the other declared size. */
function appliesOnlyTo(condition: SizeCondition, size: string, declared: string[]): boolean {
    return condition.not
        ? declared.length === 2 && condition.name !== size
        : condition.name === size;
};

// KEYWORDS ON A STATEMENT

/** The statement's keyword text, joined across its continuation lines. Constants have none here. */
function keywordTokens(work: (string | null)[], statement: Statement): string[] {
    const first = work[statement.start];
    if (first === null) {
        return [];
    };
    const isConstant = statement.kind === 'element'
        && first.charAt(DDS_COL.NAME_TYPE) !== 'R'
        && first.substring(DDS_COL.NAME_START, DDS_COL.NAME_END).trim() === '';
    if (isConstant || statement.kind === 'location') {
        return [];
    };
    const parts: string[] = [];
    for (let i = statement.start; i <= statement.end; i++) {
        parts.push(keywordArea(work[i] ?? ''));
    };
    return tokenizeKeywordText(joinContinuedKeywordParts(parts));
};

/** The key a keyword is matched by: its name, and for WDWTITLE whether it's the top or the bottom title. */
function keyOf(token: string): string {
    const name = (token.match(/^[A-Z][A-Z0-9]*/i)?.[0] ?? '').toUpperCase();
    return name === 'WDWTITLE' ? `${name} ${/\*BOTTOM\b/i.test(token) ? '*BOTTOM' : '*TOP'}` : name;
};

function oneSizeKeys(work: (string | null)[], statement: Statement): string[] {
    return keywordTokens(work, statement).map(keyOf).filter(key => ONE_PER_SIZE.has(key.split(' ')[0]));
};

function tokenFor(work: (string | null)[], statement: Statement, key: string): string {
    return keywordTokens(work, statement).find(token => keyOf(token) === key) ?? key;
};

/** The unconditioned statement of the same record (or field, or file) with the same one-per-size keyword. */
function findUnconditionedPartner(statements: Statement[], statement: Statement, key: string, work: (string | null)[]): Statement | undefined {
    return statements.find(s => s !== statement
        && !s.condition
        && s.kind !== 'location'
        && s.owner === statement.owner
        && work[s.start] !== null
        && keywordTokens(work, s).some(token => keyOf(token) === key));
};

// CHANGING LINES

function deleteStatement(work: (string | null)[], statement: Statement): void {
    for (let i = statement.start; i <= statement.end; i++) {
        work[i] = null;
    };
};

function clearCondition(line: string): string {
    return (line.padEnd(16, ' ').substring(0, 7) + ' '.repeat(9) + line.substring(16)).trimEnd();
};

/**
 * Takes one keyword off a statement: a keyword line with nothing else goes away; otherwise the
 * line keeps its other keywords (a record line keeps its name, a field line its definition).
 */
function removeKeyword(work: (string | null)[], statement: Statement, key: string): void {
    const tokens = keywordTokens(work, statement);
    const rest = tokens.filter(token => keyOf(token) !== key);
    if (statement.kind === 'keywords' && rest.length === 0) {
        deleteStatement(work, statement);
        return;
    };

    const restText = rest.join(' ');
    if (restText.length > KEYWORD_AREA_WIDTH) {
        throw new Refusal(`${statement.record ?? 'File'}: line ${statement.start + 1} has more keywords than fit on one line once ${key.split(' ')[0]} is taken off it. Put ${key.split(' ')[0]} on a line of its own first.`);
    };
    const first = work[statement.start]!;
    work[statement.start] = (first.padEnd(DDS_COL.KEYWORD_START, ' ').substring(0, DDS_COL.KEYWORD_START) + restText).trimEnd();
    for (let i = statement.start + 1; i <= statement.end; i++) {
        work[i] = null;
    };
};

/**
 * Makes one keyword of an unconditioned statement a line for `size` only: the line itself gets the
 * condition when the keyword is all it has; otherwise the keyword moves to a new line below it
 * (a record line can't be conditioned on a size without conditioning the record).
 */
function moveToConditionedLine(work: (string | null)[], insertsAfter: Map<number, string[]>, statement: Statement, key: string, size: string): void {
    const tokens = keywordTokens(work, statement);
    if (statement.kind === 'keywords' && tokens.length === 1) {
        work[statement.start] = writeDisplayFormatCondition(work[statement.start]!, size);
        return;
    };

    const token = tokens.find(t => keyOf(t) === key)!;
    removeKeyword(work, statement, key);
    const newLines = keywordLines(token);
    newLines[0] = writeDisplayFormatCondition(newLines[0], size);
    insertsAfter.set(statement.end, [...(insertsAfter.get(statement.end) ?? []), ...newLines]);
};

/** A keyword on lines of its own, continued with '-' when it's longer than the keyword area. */
function keywordLines(token: string): string[] {
    const lines: string[] = [];
    let rest = token;
    while (rest.length > KEYWORD_AREA_WIDTH) {
        lines.push(KEYWORD_LINE_PREFIX + rest.substring(0, KEYWORD_AREA_WIDTH - 1) + '-');
        rest = rest.substring(KEYWORD_AREA_WIDTH - 1);
    };
    lines.push(KEYWORD_LINE_PREFIX + rest);
    return lines;
};

/** Rewrites DSPSIZ for the target sizes, or adds it before the first record when the file has none. */
function replaceDspsiz(work: (string | null)[], statements: Statement[], lines: string[], target: string[]): void {
    const sizes: DisplaySize[] = target.map(name => STANDARD_DISPLAY_SIZES.find(s => s.name === name)!);
    const newLines = generateDspsizLines({ sizes, needsDspsiz: true });

    const dspsiz = statements.find(s => s.owner === -1 && /^DSPSIZ\(/i.test(keywordArea(lines[s.start]).trim()));
    if (dspsiz) {
        work[dspsiz.start] = newLines.join('\n');
        for (let i = dspsiz.start + 1; i <= dspsiz.end; i++) {
            work[i] = null;
        };
        return;
    };

    // No DSPSIZ yet: it goes before the first record, or at the end of a file with no records
    const firstRecord = statements.find(s => s.kind === 'element' && lines[s.start].charAt(DDS_COL.NAME_TYPE) === 'R');
    if (firstRecord) {
        work[firstRecord.start] = newLines.join('\n') + '\n' + work[firstRecord.start];
    } else {
        work.push(newLines.join('\n'));
    };
};
