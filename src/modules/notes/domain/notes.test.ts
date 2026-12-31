import { describe, expect, it } from 'vitest';
import { createTranslator } from '@/shared/i18n';
import {
    joinedText,
    NO_PARTS,
    noteParts,
    noteTime,
    noteTitle,
    positionAfter,
    sourceImage,
    textParts,
    thumbBox,
    withImageBack,
    withNotes,
    withoutNote,
    withTitle,
    withUpdated,
} from './notes';
import type { Note, ProjectNotes } from './notes.types';
import { testNote } from './testing';

const en = createTranslator('en', 'en');

function note(id: string, position: number, extra: Partial<Note> = {}): Note {
    return testNote(id, { position, ...extra });
}

describe('notes', () => {
    it('says when a note was last changed, was started, or was done', () => {
        const now = new Date(2026, 11, 29, 12, 30).getTime();
        const written = (ago: number) => note('a', 0, { edited: now - ago });
        const since = (status: Note['status'], at: Date | number) =>
            note('a', 0, { status, since: Number(at), edited: now });
        const done = since('done', now - 120_000);
        const today = since('in_progress', new Date(2026, 11, 29, 9, 5));
        const before = since('in_progress', new Date(2026, 11, 28, 23, 59));
        const british = createTranslator('en', 'en-GB');
        expect(noteTime(written(1000), now, en)).toBe('just now');
        expect(noteTime(written(3 * 3600_000), now, en)).toBe('3h ago');
        expect(noteTime(since('question', 0), now, en)).toBe('just now');
        expect(noteTime(done, now, en)).toBe('done 2m ago');
        expect(noteTime(today, now, british)).toBe('since 9:05');
        expect(noteTime(before, now, british)).toBe('since Mon 28 Dec');
        const it_ = createTranslator('it', 'it');
        expect(noteTime(written(1000), now, it_)).toBe('adesso');
        expect(noteTime(done, now, it_)).toBe('fatta 2 min fa');
        expect(noteTime(today, now, it_)).toBe('dalle 9:05');
        expect(noteTime(before, now, it_)).toBe('da lun 28 dic');
    });

    it('updates notes in place, never bringing back one deleted', () => {
        const project: ProjectNotes = {
            lists: [{ id: 'g', name: 'General' }],
            notes: [note('a', 0), note('b', 1)],
            openList: 'g',
        };
        const updated = withUpdated(project, [note('b', -1), note('gone', 5)]);
        expect(updated.notes.map((n) => [n.id, n.position])).toEqual([
            ['a', 0],
            ['b', -1],
        ]);
        const added = withNotes(withoutNote(updated, 'a'), [note('a', 3), note('n', 4)]);
        expect(added.notes.map((n) => [n.id, n.position])).toEqual([
            ['b', -1],
            ['a', 3],
            ['n', 4],
        ]);
    });

    it('puts an image back in its place, the note as it is by then', () => {
        const image = (id: string) => ({
            id,
            kind: 'png' as const,
            width: 1,
            height: 1,
            bytes: 1,
            marked: null,
        });
        const [a, b, c] = ['a', 'b', 'c'].map(image);
        const was = note('n', 0, { images: [a, b, c] });
        const now = note('n', 7, { images: [a, c], text: 'written since' });
        const notes = { lists: [], notes: [now], openList: 'g' };
        expect(withImageBack(notes, was, b)).toEqual({ ...now, images: [a, b, c] });
        // deleted since: as it was
        expect(withImageBack({ ...notes, notes: [] }, was, b)).toBe(was);
    });

    it('splits a text into its first line that is not blank and what follows', () => {
        const split = (text: string) => {
            const { title, description } = textParts(text);
            return [title, description].map((part) => part && text.slice(part.start, part.end));
        };
        expect(split('\n  Watcher plan \n1. coalesce')).toEqual(['Watcher plan', '1. coalesce']);
        // blank lines between them are left out, the first line's indentation is not
        expect(split('Plan\n \n  - a\n\n  - b\n\n')).toEqual(['Plan', '  - a\n\n  - b']);
        expect(split('Plan\r\n\r\nAs pasted\r\n')).toEqual(['Plan', 'As pasted']);
        expect(split('Plan  \n \n')).toEqual(['Plan', null]);
        expect(split('  \n')).toEqual([null, null]);
        // a long run of blanks takes no longer than any text
        const blanks = ' '.repeat(200_000);
        expect(split(`Plan${blanks}\n${blanks}x`)).toEqual(['Plan', `${blanks}x`]);
        expect(noteTitle('\n  Watcher plan \n1. coalesce')).toBe('Watcher plan');
        expect(noteTitle('  \n')).toBe('');
    });

    it('places a note on top or right after another, among all the notes of the list', () => {
        const done = note('b', 1, { status: 'done' });
        const notes = [note('c', 2), done, note('x', 1.5, { list: 'r' }), note('a', 0)];
        expect(positionAfter(notes, 'c', 'g', null)).toBe(-1);
        expect(positionAfter(notes, 'c', 'g', 'a')).toBe(0.5);
        expect(positionAfter(notes, 'a', 'g', 'c')).toBe(3);
        expect(positionAfter(notes, 'x', 'g', 'b')).toBe(1.5);
        expect(positionAfter(notes, 'a', 'r', null)).toBe(0.5);
        expect(positionAfter([], 'z', 'g', null)).toBe(0);
    });
});

describe('the two fields of a note', () => {
    it('join again into the text they were taken from', () => {
        for (const text of [
            'Plan',
            'Plan\nas pasted',
            'Plan\n\n\n  - a\n\n  - b',
            '- one\n- two',
        ]) {
            expect(joinedText(noteParts(text))).toBe(text);
        }
        expect(noteParts('  \n')).toEqual(NO_PARTS);
    });

    it('are written apart by a blank line, the blanks around them left out', () => {
        const parts = { ...NO_PARTS, title: ' Plan ', description: '\n  - a\n  - b\n\n' };
        expect(joinedText(parts)).toBe('Plan\n\n  - a\n  - b');
        expect(joinedText({ ...parts, title: ' ' })).toBe('  - a\n  - b');
        expect(joinedText({ ...parts, description: ' \n ' })).toBe('Plan');
        expect(joinedText(NO_PARTS)).toBe('');
    });

    it('share the lines pasted in the title: the first there, the rest on top of the other', () => {
        const parts = { ...NO_PARTS, title: 'Pl', description: 'already there' };
        expect(withTitle(parts, 'Plan')).toEqual({ ...parts, title: 'Plan' });
        expect(withTitle(parts, 'Plan\n\none\ntwo')).toEqual({
            ...parts,
            title: 'Plan',
            description: 'one\ntwo\nalready there',
        });
    });
});

describe('thumbBox', () => {
    const image = (width: number, height: number) => ({
        id: 'i',
        kind: 'png' as const,
        width,
        height,
        bytes: 1,
        marked: null,
    });

    it('keeps the image shape at the card height', () => {
        expect(thumbBox(image(1600, 900))).toEqual({ width: 128, height: 72 });
    });

    it('crops a very wide or tall image to bounds', () => {
        expect(thumbBox(image(5120, 300))).toEqual({ width: 200, height: 72 });
        expect(thumbBox(image(100, 4000))).toEqual({ width: 40, height: 72 });
        expect(thumbBox(image(0, 0))).toEqual({ width: 40, height: 72 });
    });
});

describe('sourceImage', () => {
    const given = { id: 'g', kind: 'jpeg' as const, width: 8, height: 4, bytes: 70, marked: null };

    it('is the image under the marks, as large', () => {
        const marked = {
            ...given,
            id: 'm',
            kind: 'png' as const,
            bytes: 90,
            marked: { source: { id: 'g', kind: 'jpeg' as const, bytes: 70 }, marks: [] },
        };
        expect(sourceImage(marked)).toEqual(given);
        expect(sourceImage(given)).toBe(given);
    });
});
