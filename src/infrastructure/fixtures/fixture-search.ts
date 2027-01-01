import { doneNotes, isOpen, type Note, noteTitle, openNotes, type Subtask } from '@/modules/notes';
import { type ChangedFile, changeMarks } from '@/modules/project-folder';
import type {
    ContentEnd,
    ContentFile,
    FileMatches,
    SearchRequest,
    SearchResults,
} from '@/modules/search';
import type { Highlight } from '@/shared/format/highlight-parts';
import type { ProjectInfo } from '@/shared/projects/project-info';

/**
 * A stand-in for the backend's ranking (`src-tauri/crates/core/src/search/domain`): the query's
 * letters in order, case ignored, the earliest ones taken; letters together score more. Enough to
 * check the palette's UI on fixtures.
 */
function match(text: string, query: string): Highlight[] | null {
    const needle = query.toLowerCase().replace(/\s+/g, '');
    const haystack = text.toLowerCase();
    const runs: Highlight[] = [];
    let from = 0;
    for (const letter of needle) {
        const at = haystack.indexOf(letter, from);
        if (at < 0) return null;
        const last = runs.at(-1);
        if (last && last[1] === at) last[1] = at + 1;
        else runs.push([at, at + 1]);
        from = at + 1;
    }
    return runs;
}

/** Each word of the query in the text, case ignored: where, apart, or null when one is missing. */
function words(text: string, query: string): Highlight[] | null {
    const haystack = text.toLowerCase();
    const found: Highlight[] = [];
    for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
        const at = haystack.indexOf(word);
        if (at < 0) return null;
        found.push([at, at + word.length]);
    }
    const apart: Highlight[] = [];
    for (const [start, end] of found.sort((a, b) => a[0] - b[0])) {
        const last = apart.at(-1);
        if (last && start < last[1]) last[1] = Math.max(last[1], end);
        else apart.push([start, end]);
    }
    return apart;
}

/** Letters together score more, as fzf's. */
function score(highlights: readonly Highlight[]): number {
    return highlights.reduce((sum, [start, end]) => sum + (end - start) ** 2, 0);
}

/** As the backend's `FILE_LIMIT`. */
const FILE_LIMIT = 500;
/** As the backend's `NOTE_LIMIT`. */
const NOTE_LIMIT = 50;

/** The notes searched, by book: the project's on screen, or every book's (the Inbox first). */
type Books = readonly (readonly [string, readonly Note[]])[];

/** As the backend's `search`. */
export function fixtureSearch(
    request: SearchRequest,
    projects: readonly ProjectInfo[],
    files: { paths: readonly string[]; changed: readonly ChangedFile[] } | null,
    books: Books,
): SearchResults {
    const query = request.query.trim();
    const results: SearchResults = {
        projects: [],
        files: [],
        moreFiles: 0,
        notes: [],
    };
    // typed inside a project, no project
    if (!request.projectId || !query) results.projects = foundProjects(query, projects);
    if (query) results.notes = bestFirst(foundNotes(query, books)).slice(0, NOTE_LIMIT);
    if (!query || !files) return results;
    const found = fixtureFileMatches(query, files, FILE_LIMIT);
    results.files = found.files;
    results.moreFiles = found.more;
    return results;
}

/** As the backend's `search_files`: the files that match, at most `limit`, the others counted. */
export function fixtureFileMatches(
    query: string,
    files: { paths: readonly string[]; changed: readonly ChangedFile[] },
    limit: number,
): FileMatches {
    const found: FileMatches = { files: [], more: 0 };
    const marks = changeMarks(files.changed);
    // a deleted file is not among the tree's files, but the list has it
    const deleted = files.changed
        .filter((file) => file.kind === 'deleted' && !files.paths.includes(file.path))
        .map((file) => file.path);
    for (const path of [...files.paths, ...deleted]) {
        const highlights = match(path, query);
        if (!highlights) continue;
        if (found.files.length < limit) {
            const mark = marks.get(path) ?? null;
            found.files.push({ path, mark, score: score(highlights), highlights });
        } else {
            found.more += 1;
        }
    }
    return found;
}

/** As the backend's `rank_names`: the names that match, best first, equal ones in their order. */
export function fixtureRankNames(query: string, names: readonly string[]): number[] {
    const found = names.flatMap((name, index) => {
        const highlights = match(name, query.trim());
        return highlights ? [{ index, score: score(highlights) }] : [];
    });
    return bestFirst(found).map(({ index }) => index);
}

/** Best first, equal ones in the order given (a stable sort). */
function bestFirst<T extends { score: number }>(found: readonly T[]): T[] {
    return [...found].sort((a, b) => b.score - a.score);
}

/** The projects whose name matches, in their order. */
function foundProjects(query: string, projects: readonly ProjectInfo[]): SearchResults['projects'] {
    return projects.flatMap(({ id, name, folders, avatar }) => {
        const highlights = match(name, query);
        if (!highlights) return [];
        return [{ id, name, folders, avatar, score: score(highlights), highlights }];
    });
}

/** A text the words are looked for in: a note's, or that of one of its sub-tasks. */
interface Searched {
    book: string;
    note: Note;
    subtask: Subtask | null;
}

/**
 * The notes and sub-tasks holding every word typed (two letters at least), by first line or with
 * the part around the first word, in the order the backend's `search_every_book` gives equal ones:
 * open before done, a note before a sub-task, then book by book.
 */
function foundNotes(query: string, books: Books): SearchResults['notes'] {
    if (query.length < 2) return [];
    const searched = books.flatMap(([book, notes]) =>
        [...openNotes(notes), ...doneNotes(notes)].flatMap((note) =>
            [null, ...note.subtasks].map((subtask): Searched => ({ book, note, subtask })),
        ),
    );
    return searched.sort((a, b) => rank(a) - rank(b)).flatMap((text) => foundNote(query, text));
}

/** As the backend's `Searched::rank`. */
function rank({ note, subtask }: Searched): number {
    const done = !isOpen(note) || subtask?.status === 'done';
    return (done ? 2 : 0) + (subtask ? 1 : 0);
}

/** The note or sub-task as found, or nothing when it lacks a word of the query. */
function foundNote(query: string, { book, note, subtask }: Searched): SearchResults['notes'] {
    const { text } = subtask ?? note;
    const inText = words(text, query);
    if (!inText) return [];
    const title = noteTitle(text);
    const inTitle = words(title, query);
    return [
        {
            book,
            id: note.id,
            subtask: subtask && { id: subtask.id, noteTitle: noteTitle(note.text) },
            title,
            score: score(inText),
            highlights: inTitle ?? [],
            snippet: inTitle ? null : snippetAround(text, ...inText[0]),
        },
    ];
}

/**
 * The part of a note around a word found at `at` until `until`, on one line: some text before it
 * and more after, cut with `…`, the word highlighted.
 */
function snippetAround(
    text: string,
    at: number,
    until: number,
): { text: string; highlights: Highlight[] } {
    const start = Math.max(0, at - 24);
    const before = (start > 0 ? '…' : '') + text.slice(start, at).replace(/\s+/g, ' ');
    const after = text.slice(until, until + 48).replace(/\s+/g, ' ');
    return {
        text: `${before}${text.slice(at, until)}${after}…`,
        highlights: [[before.length, before.length + until - at]],
    };
}

/** As the backend's `MAX_LINES`. */
const CONTENT_LINE_LIMIT = 2_000;

/**
 * A stand-in for the backend's search in contents
 * (`src-tauri/crates/core/src/project_folder/domain/search/contents.rs`): literal, case ignored unless the text
 * has a capital, line by line, stopping at the same limit. Long lines are not cut. `read` gives a
 * file's text, or null for one with none.
 */
export function fixtureContentSearch(
    paths: readonly string[],
    query: string,
    read: (path: string) => string | null,
): { files: ContentFile[]; end: ContentEnd } {
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(literal, /\p{Lu}/u.test(query) ? 'gu' : 'giu');
    const files: ContentFile[] = [];
    let room = CONTENT_LINE_LIMIT;
    for (const path of paths) {
        const text = read(path);
        if (text === null) continue;
        const { lines, more } = matchingLines(text, pattern, room);
        if (lines.length > 0) files.push({ path, lines });
        if (more) return { files, end: { more: true, cancelled: false } };
        room -= lines.length;
    }
    return { files, end: { more: false, cancelled: false } };
}

/** The lines of a text the pattern matches, at most `room`; `more` when a line past them does too. */
function matchingLines(
    text: string,
    pattern: RegExp,
    room: number,
): { lines: ContentFile['lines']; more: boolean } {
    const lines: ContentFile['lines'] = [];
    for (const [index, line] of text.split('\n').entries()) {
        const highlights = [...line.matchAll(pattern)].map(
            (match): Highlight => [match.index, match.index + match[0].length],
        );
        if (highlights.length === 0) continue;
        if (lines.length === room) return { lines, more: true };
        lines.push({ number: index + 1, text: line, highlights });
    }
    return { lines, more: false };
}
