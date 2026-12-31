// @vitest-environment happy-dom
import { act, type ClipboardEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useSessionState } from '@/shared/ui/session-state';
import type { AddNote } from '../application/note-actions/note-actions';
import { type NotesPort, NotesProvider } from '../application/notes.port';
import { droppedImages, type PendingImages } from '../application/pending-images';
import { testNote } from '../domain/testing';
import { NO_DRAFT, useNoteDraft } from './use-note-draft';

const ADDED = testNote('n1');

/** An image waiting, without a preview. */
const image = (name: string) =>
    droppedImages({ names: [name], add: () => Promise.reject(new Error('not added here')) });

/** The field a draft is held for, its notes added as `answer` says, in the order they were sent. */
function draftField(name: string) {
    const sent: {
        text: string;
        images: string[];
        answer: (answer: Awaited<ReturnType<AddNote>>) => void;
    }[] = [];
    const onAdd: AddNote = (text, images) =>
        new Promise((answer) => {
            sent.push({ text, images: images.flatMap(({ names }) => names), answer });
        });
    const { result, rerender } = renderHook(
        (shown: string) => useNoteDraft(useSessionState(`test:${shown}`, NO_DRAFT), onAdd),
        {
            props: name,
            wrapper: ({ children }) => (
                <NotesProvider value={{} as NotesPort}>{children}</NotesProvider>
            ),
        },
    );
    return {
        sent,
        /** What waits in the field. */
        held: () => [
            result.current.field.text,
            ...result.current.pending.flatMap(({ names }) => names),
        ],
        show: rerender,
        type: (text: string) => act(() => result.current.field.onText(text)),
        enter: () => act(() => result.current.submit()),
        drop: (...images: PendingImages[]) => act(() => result.current.take(images)),
        paste: (text: string) => {
            const event = {
                clipboardData: { files: [], getData: () => text },
                preventDefault: () => undefined,
            };
            const pasted = event as unknown as ClipboardEvent<HTMLTextAreaElement>;
            act(() => result.current.field.onPaste(pasted));
        },
    };
}

describe('a note being written', () => {
    it('waits in its field, and goes into its note though another shows by then', async () => {
        const field = draftField('a');
        field.type('half written');
        field.show('b');
        expect(field.held()).toEqual(['']);
        field.type('of b');
        field.show('a');
        expect(field.held()).toEqual(['half written']);

        field.enter();
        field.show('b');
        field.sent[0].answer({ note: ADDED, left: [] });
        await vi.waitFor(() => {
            field.show('a');
            expect(field.held()).toEqual(['']);
        });
        field.show('b');
        expect(field.held()).toEqual(['of b']);
    });

    it('is sent once, however many ↵', () => {
        const field = draftField('once');
        field.type('a');
        field.enter();
        field.enter();
        expect(field.sent).toHaveLength(1);
    });

    it('comes to the field when it cannot be added, pasted or dropped there', async () => {
        const field = draftField('failing');
        field.paste('pasted');
        expect(field.held()).toEqual(['']);
        field.sent[0].answer({ note: undefined, left: [] });
        await vi.waitFor(() => expect(field.held()).toEqual(['pasted']));

        // the text's note made, one of its images refused
        const pdf = image('b.pdf');
        field.drop(image('a.png'), pdf);
        field.enter();
        expect(field.sent[1]).toMatchObject({ text: 'pasted', images: ['a.png', 'b.pdf'] });
        field.sent[1].answer({ note: ADDED, left: [pdf] });
        await vi.waitFor(() => expect(field.held()).toEqual(['', 'b.pdf']));
    });

    it('is added too while the one before is', () => {
        const field = draftField('two');
        field.drop(image('a.png'));
        field.drop(image('b.png'));
        field.paste('text');
        expect(field.sent.map(({ text, images }) => [text, ...images])).toEqual([
            ['', 'a.png'],
            ['', 'b.png'],
            ['text'],
        ]);
    });
});
