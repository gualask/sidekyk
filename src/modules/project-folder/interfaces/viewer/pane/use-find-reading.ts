import { useMemo, useState } from 'react';
import type { FileFinder } from '../../../application/find';
import { type DiffRow, numberNow } from '../../../domain/diff/diff-rows';
import { type FindMatch, findMatches, matchFrom } from '../../../domain/text/find';

/**
 * The match being read, among those of a text; its line, for the next text to start from; the
 * line the bar was asked to start from, which a new ask moves to; and the match the user went to
 * last, a new object each time, null while there was none to go to.
 */
interface Reading {
    query: string;
    matches: readonly FindMatch[];
    index: number;
    line: number | null;
    asked: number | null;
    goneTo: FindMatch | null;
}

/** The find bar while it is open. */
type FindBar = NonNullable<FileFinder['bar']>;

/** The match as a new object: what follows `goneTo` sees one gone to again, the same as before. */
function freshCopy(match: FindMatch | undefined): FindMatch | null {
    return match ? { ...match } : null;
}

/**
 * The reading of new `matches`, or from another line asked for: it starts from the line of the
 * match read before (`was`), the first time and when asked from the line asked for. The user goes
 * to a match with a text or a line asked for, not as the file is read again.
 */
function startedOn(
    was: Reading | null,
    { query, line: asked }: FindBar,
    matches: readonly FindMatch[],
    rows: readonly DiffRow[],
): Reading {
    const moved = was?.asked !== asked;
    const from = moved ? asked : was.line;
    const index = matchFrom(matches, rows, from);
    const match = matches[index];
    const kept = !moved && was.query === query ? was.goneTo : null;
    return {
        query,
        matches,
        index,
        line: (match && numberNow(rows[match.row])) ?? from,
        asked,
        goneTo: kept ?? freshCopy(match),
    };
}

/** The reading `by` matches further, round the ends, gone to by the user. */
function steppedBy(was: Reading, by: -1 | 1, rows: readonly DiffRow[]): Reading {
    const { matches } = was;
    const index = (was.index + by + matches.length) % matches.length;
    const match = matches[index];
    return { ...was, index, line: numberNow(rows[match.row]), goneTo: freshCopy(match) };
}

/**
 * The matches in `rows` of the text the find bar looks for (`find`, null while closed), the one
 * being read and the one gone to last (`goneTo`), to bring on screen; `stepMatch` goes to the next
 * one (`1`) or the previous.
 */
export function useFindReading(find: FileFinder['bar'], rows: readonly DiffRow[]) {
    const query = find?.query ?? '';
    const matches = useMemo(() => findMatches(rows, query), [rows, query]);
    const [reading, setReading] = useState<Reading | null>(null);
    if (!find) {
        if (reading) setReading(null);
    } else if (reading?.matches !== matches || reading.asked !== find.line) {
        setReading(startedOn(reading, find, matches, rows));
    }
    return {
        matches,
        index: reading?.index ?? 0,
        goneTo: reading?.goneTo ?? null,
        stepMatch: (by: -1 | 1) => {
            if (reading && matches.length > 0) setReading(steppedBy(reading, by, rows));
        },
    };
}
