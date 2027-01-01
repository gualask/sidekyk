import { describe, expect, it } from 'vitest';
import type { ProjectInfo } from '@/shared/projects/project-info';
import {
    initialMove,
    type MoveState,
    type MoveSubject,
    moveBooks,
    namesShared,
    suggested,
    typed,
} from './destination';
import { INBOX_BOOK } from './notes.types';

const avatar = { color: 1, letters: null };
const projects: ProjectInfo[] = [
    { id: 'casa', name: 'Casa', folders: [], avatar },
    {
        id: 'shop',
        name: 'shop',
        folders: [{ id: 'f1', kind: 'local', root: '/dev/shop' }],
        avatar,
    },
    {
        id: 'shop2',
        name: 'Shop',
        folders: [{ id: 'f2', kind: 'wsl', distro: 'Ubuntu', root: '/dev/shop' }],
        avatar,
    },
];

const FOR_CASA: MoveSubject = { kind: 'new', book: 'casa' };

const books = (subject: MoveSubject) => moveBooks(subject, projects, 'Inbox');
const typing = (query: string): MoveState => ({ kind: 'typing', query });

describe('the books to send to', () => {
    it("are the Inbox and every project, but a moved note's own", () => {
        const ids = (subject: MoveSubject) => books(subject).map((each) => each.book);
        expect(ids(FOR_CASA)).toEqual([INBOX_BOOK, 'casa', 'shop', 'shop2']);
        expect(ids({ kind: 'note', book: 'casa' })).toEqual([INBOX_BOOK, 'shop', 'shop2']);
        expect(ids({ kind: 'note', book: INBOX_BOOK })).toEqual(['casa', 'shop', 'shop2']);
    });

    it('tell same names apart, case aside', () => {
        const shared = namesShared(books(FOR_CASA));
        expect([...shared].map((each) => each.book)).toEqual(['shop', 'shop2']);
    });
});

describe('the field', () => {
    it('starts on the book a note is written for, once it is among them, and empty to move one', () => {
        const all = books(FOR_CASA);
        expect(initialMove(FOR_CASA, all)).toEqual({ kind: 'chosen', book: all[1] });
        expect(initialMove({ kind: 'new', book: 'just made' }, all)).toEqual(typing(''));
        expect(initialMove({ kind: 'note', book: 'casa' }, all)).toEqual(typing(''));
    });

    it('chooses again in the place of the book chosen, once something is typed', () => {
        const chosen: MoveState = { kind: 'chosen', book: books(FOR_CASA)[1] };
        expect(typed(chosen, 's')).toEqual(typing('s'));
        // the field tells it is empty as the chip comes: nothing was typed
        expect(typed(chosen, '')).toBe(chosen);
        expect(typed(typing('s'), '')).toEqual(typing(''));
    });

    it('suggests every book until what is typed is ranked, and none beside the one chosen', () => {
        const all = books(FOR_CASA);
        expect(suggested(typing(''), all, null)).toEqual(all);
        expect(suggested(typing('sh'), all, null)).toEqual(all);
        expect(suggested(typing('sh'), all, [3, 2])).toEqual([all[3], all[2]]);
        expect(suggested(typing('orto'), all, [])).toEqual([]);
        expect(suggested({ kind: 'chosen', book: all[1] }, all, null)).toEqual([]);
    });
});
