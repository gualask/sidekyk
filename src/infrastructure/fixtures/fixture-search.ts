import { doneNotes, INBOX_BOOK, noteTitle, openNotes, type ProjectNotes } from '@/modules/notes';
import { type ChangedFile, changeMarkOf } from '@/modules/project-folder';
import type {
    ContentEnd,
    ContentFile,
    FileMatches,
    SearchRequest,
    SearchResults,
} from '@/modules/search';
import type { Highlight } from '@/shared/format/highlight-parts';
import type { ChangeMark } from '@/shared/git/change-mark';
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

/** Each word of the query in the text, case ignored: where, or null when one is missing. */
function words(text: string, query: string): Highlight[] | null {
    const haystack = text.toLowerCase();
    const found: Highlight[] = [];
    for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
        const at = haystack.indexOf(word);
        if (at < 0) return null;
        found.push([at, at + word.length]);
    }
    return found.sort((a, b) => a[0] - b[0]);
}

/** Letters together score more, as fzf's. */
function score(highlights: readonly Highlight[]): number {
    return highlights.reduce((sum, [start, end]) => sum + (end - start) ** 2, 0);
}

/** As the backend's `FILE_LIMIT`. */
const FILE_LIMIT = 500;
/** As the backend's `NOTE_LIMIT`. */
const NOTE_LIMIT = 50;

/** As the backend's `marks_by_path`: an edit over a new file over a deletion. */
function marksByPath(changed: readonly ChangedFile[]): Map<string, ChangeMark> {
    const strength: ChangeMark[] = ['deleted', 'added', 'modified'];
    const marks = new Map<string, ChangeMark>();
    for (const file of changed) {
        const mark = changeMarkOf(file.kind);
        const before = marks.get(file.path);
        if (!before || strength.indexOf(mark) > strength.indexOf(before))
            marks.set(file.path, mark);
    }
    return marks;
}

/**
 * As the backend's `search`: `books` are the notes searched, by book: the project's on screen, or
 * every book at all projects (the Inbox first).
 */
export function fixtureSearch(
    request: SearchRequest,
    projects: readonly ProjectInfo[],
    files: { paths: readonly string[]; changed: readonly ChangedFile[] } | null,
    books: readonly (readonly [string, ProjectNotes])[],
): SearchResults {
    const query = request.query.trim();
    const results: SearchResults = {
        projects: [],
        panels: [],
        files: [],
        moreFiles: 0,
        lists: [],
        notes: [],
    };
    // as the backend: projects only outside a project
    for (const project of request.projectId ? [] : projects) {
        const highlights = match(project.name, query);
        if (highlights) {
            const { id, name, folders, avatar } = project;
            const scored = { score: score(highlights), highlights };
            results.projects.push({ id, name, folders, avatar, ...scored });
        }
    }
    request.panels.forEach((title, index) => {
        const highlights = match(title, query);
        if (highlights) results.panels.push({ index, score: score(highlights), highlights });
    });
    if (query) {
        for (const [book, notes] of books) searchNotes(book, query, notes, results);
        // as `search_every_book`: the best of all, equal ones in the books' order (a stable sort)
        results.lists.sort((a, b) => b.score - a.score);
        results.notes = results.notes.sort((a, b) => b.score - a.score).slice(0, NOTE_LIMIT);
    }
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
    const marks = marksByPath(files.changed);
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
    return names
        .map((name, index) => ({ index, highlights: match(name, query.trim()) }))
        .flatMap(({ index, highlights }) =>
            highlights ? [{ index, score: score(highlights) }] : [],
        )
        .sort((a, b) => b.score - a.score)
        .map(({ index }) => index);
}

/**
 * As the backend's `search_notes`: lists by name (none of the Inbox, whose one list is never
 * shown), notes holding every word typed (two letters at least), by first line or with the part
 * around the first word. Scored as the files, best first.
 */
function searchNotes(book: string, query: string, notes: ProjectNotes, results: SearchResults) {
    for (const list of book === INBOX_BOOK ? [] : notes.lists) {
        const highlights = match(list.name, query);
        if (highlights) {
            results.lists.push({ book, ...list, score: score(highlights), highlights });
        }
    }
    if (query.length < 2) return;
    const listName = (id: string) => notes.lists.find((list) => list.id === id)?.name ?? '';
    // open before done, list by list, as the backend
    const ordered = [
        ...notes.lists.flatMap((list) => openNotes(notes.notes, list.id)),
        ...notes.lists.flatMap((list) => doneNotes(notes.notes, list.id)),
    ];
    const found: SearchResults['notes'] = [];
    for (const note of ordered) {
        const inText = words(note.text, query);
        if (!inText) continue;
        const title = noteTitle(note.text);
        const inTitle = words(title, query);
        const base = {
            book,
            id: note.id,
            list: note.list,
            listName: listName(note.list),
            title,
            score: score(inText),
        };
        if (inTitle) {
            found.push({ ...base, highlights: inTitle, snippet: null });
            continue;
        }
        const [at, until] = inText[0];
        found.push({ ...base, highlights: [], snippet: snippetAround(note.text, at, until) });
    }
    // best first, equal ones in their order (a stable sort)
    results.notes.push(...found.sort((a, b) => b.score - a.score));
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
