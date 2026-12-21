import { describe, expect, it } from 'vitest';
import { createTranslator } from '@/shared/i18n';
import { paletteRows } from './palette-rows';
import type { SearchResults } from './search.types';

const en = createTranslator('en', 'en');

const NONE: SearchResults = {
    projects: [],
    files: [],
    moreFiles: 0,
    lists: [],
    notes: [],
};

const file = (
    path: string,
    score: number,
    mark: SearchResults['files'][number]['mark'] = null,
): SearchResults['files'][number] => ({
    path,
    mark,
    score,
    highlights: [],
});

const project = (name: string, score: number): SearchResults['projects'][number] => ({
    id: `/dev/${name}`,
    name,
    folders: [{ id: `/dev/${name}`, kind: 'local', root: `/dev/${name}` }],
    avatar: { color: 1, letters: null },
    score,
    highlights: [],
});

const note = (id: string, score: number): SearchResults['notes'][number] => ({
    book: '/dev/shop',
    id,
    list: 'l1',
    listName: 'General',
    title: `Note ${id}`,
    score,
    highlights: [],
    snippet: null,
});

describe('paletteRows', () => {
    it('with nothing typed, puts the projects under their title', () => {
        const projects = paletteRows({ ...NONE, projects: [project('shop', 0)] }, false, null, en);
        expect(projects.rows).toEqual([
            { kind: 'group', label: 'Projects' },
            {
                kind: 'item',
                item: {
                    kind: 'project',
                    projectId: '/dev/shop',
                    folder: { id: '/dev/shop', kind: 'local', root: '/dev/shop' },
                    avatar: { color: 1, letters: null },
                    label: 'shop',
                    highlights: [],
                },
                index: 0,
            },
        ]);
    });

    it('typed, mixes the kinds by score, with no titles, the files left counted last', () => {
        const { items, rows } = paletteRows(
            {
                ...NONE,
                files: [file('db/seed.sql', 110, 'modified')],
                moreFiles: 3,
                notes: [note('a', 60)],
            },
            true,
            null,
            en,
        );
        expect(items.map((item) => item.label)).toEqual(['db/seed.sql', 'Note a']);
        expect(items[0]).toEqual({
            kind: 'file',
            path: 'db/seed.sql',
            mark: 'modified',
            label: 'db/seed.sql',
            highlights: [],
        });
        expect(rows).toEqual([
            { kind: 'item', item: items[0], index: 0 },
            { kind: 'item', item: items[1], index: 1 },
            { kind: 'more', count: 3 },
        ]);
    });

    it('typed, puts the best two of each kind first, so many notes hide no file', () => {
        const { items } = paletteRows(
            {
                ...NONE,
                files: [file('src/watcher.rs', 80), file('src/watcher/filter.rs', 70)],
                notes: [note('a', 100), note('b', 95), note('c', 90), note('d', 85)],
            },
            true,
            null,
            en,
        );
        expect(items.map((item) => item.label)).toEqual([
            'Note a',
            'Note b',
            'src/watcher.rs',
            'src/watcher/filter.rs',
            'Note c',
            'Note d',
        ]);
    });

    it('typed, breaks a tie by kind: a project, a list, a file, then a note', () => {
        const { items } = paletteRows(
            {
                ...NONE,
                projects: [project('changes', 50)],
                files: [file('changes.md', 50)],
                lists: [
                    { book: '/dev/shop', id: 'l1', name: 'Changes log', score: 50, highlights: [] },
                ],
                notes: [note('a', 50)],
            },
            true,
            null,
            en,
        );
        expect(items.map((item) => item.kind)).toEqual(['project', 'list', 'file', 'note']);
    });

    it('shows a note by its first line, or by the part where the words are', () => {
        const { items } = paletteRows(
            {
                ...NONE,
                notes: [
                    { ...note('a', 60), title: 'Bump version', highlights: [[0, 4]] },
                    {
                        ...note('b', 50),
                        snippet: { text: '…the downloads…', highlights: [[5, 14]] },
                    },
                ],
            },
            true,
            null,
            en,
        );
        expect(items[0]).toMatchObject({ label: 'Bump version', highlights: [[0, 4]] });
        expect(items[1]).toMatchObject({
            label: '…the downloads…',
            highlights: [[5, 14]],
            hint: 'General',
        });
    });

    it('at all projects, names the book of a list or note found', () => {
        const books = (book: string) =>
            book === 'inbox' ? { name: 'Inbox', inbox: true } : { name: 'shop', inbox: false };
        const { items } = paletteRows(
            {
                ...NONE,
                lists: [
                    { book: '/dev/shop', id: 'l2', name: 'Release', score: 90, highlights: [] },
                ],
                notes: [note('a', 80), { ...note('b', 70), book: 'inbox' }],
            },
            true,
            books,
            en,
        );
        expect(
            items.map((item) => (item.kind === 'note' || item.kind === 'list' ? item.hint : null)),
        ).toEqual(['shop', 'General in shop', 'Inbox']);
        // inside a project, its own: a note's list alone, nothing for a list
        const inside = paletteRows(
            {
                ...NONE,
                lists: [
                    { book: '/dev/shop', id: 'l2', name: 'Release', score: 90, highlights: [] },
                ],
                notes: [note('a', 80)],
            },
            true,
            null,
            en,
        );
        expect(
            inside.items.map((item) =>
                item.kind === 'note' || item.kind === 'list' ? item.hint : null,
            ),
        ).toEqual([null, 'General']);
    });
});
