import { describe, expect, it } from 'vitest';
import {
    type CaptureDraft,
    canRemove,
    draftChanged,
    draftCrops,
    draftImageId,
    draftImages,
    draftText,
    enterAction,
    initialDestination,
    newDraft,
    steppedTo,
    withCrop,
    withHistory,
    withoutCrop,
} from './capture-draft';
import { withStep } from './marks';
import { ownPart } from './notes';
import { INBOX_BOOK, type Mark, type NoteImage } from './notes.types';
import { testNote } from './testing';

const mark = (text: string): Mark => ({ x: 10, y: 10, text, tail: null });
const crop = (id: string) => ({ crop: id, width: 640, height: 400 });

const image = (id: string, marks: Mark[] | null): NoteImage => ({
    id,
    kind: 'png',
    width: 640,
    height: 400,
    bytes: 1000,
    marked: marks ? { source: { id: `${id}-given`, kind: 'png', bytes: 900 }, marks } : null,
});

const note = testNote('n1', {
    text: 'the menu',
    images: [image('i1', [mark('A'), mark('B')])],
});

const marked = (draft: CaptureDraft, index: number, marks: Mark[]) =>
    withHistory(draft, index, (history) => withStep(history, marks));

const toShop: CaptureDraft = newDraft(
    { book: 'shop', target: { kind: 'new', status: 'todo' } },
    null,
    crop('c1'),
);

/** A draft that goes to `note`. */
const toNote: CaptureDraft = newDraft(
    { book: 'shop', target: { kind: 'part', part: ownPart('n1') } },
    note,
    crop('c1'),
);

describe('initialDestination', () => {
    it('goes where its entry says, else the last book, else the project on screen, else the Inbox', () => {
        for (const target of [
            { kind: 'part', part: ownPart('n1') },
            { kind: 'new', status: 'question' },
        ] as const) {
            expect(
                initialDestination({ kind: 'into', book: 'shop', target }, 'docs', null),
            ).toEqual({ book: 'shop', target });
        }
        const places = [
            ['docs', 'shop'],
            [null, 'shop'],
            [null, null],
        ] as const;
        expect(
            places.map(([last, onScreen]) => initialDestination({ kind: 'last' }, last, onScreen)),
        ).toEqual(
            ['docs', 'shop', INBOX_BOOK].map((book) => ({
                book,
                target: { kind: 'new', status: 'todo' },
            })),
        );
    });
});

describe('a draft', () => {
    it("starts with its crop selected, after a note's images and with its text", () => {
        expect(toShop.images.map((i) => i.kind)).toEqual(['crop']);
        expect(toShop.selected).toBe(0);
        expect(toNote.images.map((i) => i.kind)).toEqual(['image', 'crop']);
        expect(toNote.selected).toBe(1);
        expect(toNote.text).toBe('the menu');
        expect(toNote.images[0].history.present).toEqual([mark('A'), mark('B')]);
    });

    it('takes more crops, each selected as it comes, and goes round its images', () => {
        const two = withCrop(toShop, crop('c2'));
        expect(draftCrops(two)).toEqual(['c1', 'c2']);
        expect(two.selected).toBe(1);
        expect(steppedTo(two, 1).selected).toBe(0);
        expect(steppedTo(two, -1).selected).toBe(0);
        expect(steppedTo(steppedTo(two, 1), -1).selected).toBe(1);
    });

    it("names a crop by itself and a note's image by its id", () => {
        expect(toNote.images.map(draftImageId)).toEqual(['i1', 'c1']);
    });

    it("lets a crop go, but never a note's own image nor a new note's only crop", () => {
        expect(canRemove(toShop, 0)).toBe(false);
        expect(withoutCrop(toShop, 0)).toBe(toShop);
        const three = withCrop(withCrop(toShop, crop('c2')), crop('c3'));
        // the last one selected and taken out: the one before is
        expect(withoutCrop(three, 2).selected).toBe(1);
        // one before the selected taken out: the selection stays on its image
        const fewer = withoutCrop(three, 0);
        expect(draftCrops(fewer)).toEqual(['c2', 'c3']);
        expect(fewer.selected).toBe(1);
        expect(canRemove(toNote, 0)).toBe(false);
        expect(canRemove(toNote, 1)).toBe(true);
    });
});

describe('what a draft writes', () => {
    it("writes every crop, and a note's images only when their marks changed", () => {
        expect(draftImages(toNote)).toEqual([{ kind: 'crop', crop: 'c1', marks: [], drawn: null }]);
        expect(draftText(toNote)).toBeNull();
        expect(draftChanged(toNote)).toBe(false);
        const remarked = marked(toNote, 0, [mark('A')]);
        expect(draftImages(remarked)[0]).toEqual({
            kind: 'image',
            id: 'i1',
            marks: [mark('A')],
            drawn: null,
        });
        expect(draftChanged(remarked)).toBe(true);
        expect(draftText({ ...toNote, text: 'two menus' })).toBe('two menus');
    });

    it('has changed once marked or written in', () => {
        expect(draftChanged(toShop)).toBe(false);
        expect(draftText(toShop)).toBe('');
        expect(draftChanged(marked(toShop, 0, [mark('A')]))).toBe(true);
        expect(draftChanged({ ...toShop, text: 'off' })).toBe(true);
    });
});

describe('enterAction', () => {
    const keys = (selected: boolean, shift = false, mod = false) => ({ selected, shift, mod });

    it('writes the note, but a selected mark takes its text and ⇧↵ a new line', () => {
        expect(enterAction('image', keys(false))).toBe('write');
        expect(enterAction('image', keys(true))).toBe('markText');
        expect(enterAction('text', keys(false))).toBe('write');
        expect(enterAction('text', keys(false, true))).toBe('newLine');
        expect(enterAction('image', keys(true, false, true))).toBe('writeAndCopy');
        expect(enterAction('text', keys(false, true, true))).toBe('writeAndCopy');
    });
});
