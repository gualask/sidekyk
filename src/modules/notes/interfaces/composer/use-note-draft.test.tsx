// @vitest-environment happy-dom
import { act, type ClipboardEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useSessionState } from '@/shared/ui/session-state';
import { NotesSettingsProvider } from '../../application/notes-settings';
import type { PendingImages } from '../../application/pending-images';
import { type AddNote, NO_DRAFT, useNoteDraft } from './use-note-draft';

const SETTINGS = { lines: 'wrap', mcpEnabled: false, setLines: () => undefined } as const;

/** An image waiting, without a preview. */
const image = (name: string): PendingImages => ({
    names: [name],
    previews: [],
    add: () => Promise.reject(new Error('not added here')),
});

/** The field of a list, its notes added as `answer` says, in the order they were sent. */
function listField(list: string) {
    const sent: {
        text: string;
        images: string[];
        answer: (answer: Awaited<ReturnType<AddNote>>) => void;
    }[] = [];
    const onAdd: AddNote = (text, images) =>
        new Promise((answer) => {
            sent.push({ text, images: images.flatMap(({ names }) => names), answer });
        });
    const dropInto: { current: ((images: readonly PendingImages[]) => void) | null } = {
        current: null,
    };
    const { result, rerender } = renderHook(
        (shown: string) =>
            useNoteDraft(useSessionState(`test:${shown}`, NO_DRAFT), {
                onAdd,
                pasted: (files) => files.map(({ name }) => image(name)),
                dropInto,
            }),
        {
            props: list,
            wrapper: ({ children }) => (
                <NotesSettingsProvider value={SETTINGS}>{children}</NotesSettingsProvider>
            ),
        },
    );
    return {
        sent,
        /** What waits in the field. */
        held: () => [
            result.current.field.value,
            ...result.current.pending.flatMap(({ names }) => names),
        ],
        show: rerender,
        type: (text: string) => act(() => result.current.setText(text)),
        enter: () => act(() => result.current.submit()),
        drop: (...images: PendingImages[]) => act(() => dropInto.current?.(images)),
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
    it('waits in its list, and goes into its note though another list shows by then', async () => {
        const field = listField('a');
        field.type('half written');
        field.show('b');
        expect(field.held()).toEqual(['']);
        field.type('of b');
        field.show('a');
        expect(field.held()).toEqual(['half written']);

        field.enter();
        field.show('b');
        field.sent[0].answer({ added: true, left: [] });
        await vi.waitFor(() => {
            field.show('a');
            expect(field.held()).toEqual(['']);
        });
        field.show('b');
        expect(field.held()).toEqual(['of b']);
    });

    it('is sent once, however many ↵', () => {
        const field = listField('once');
        field.type('a');
        field.enter();
        field.enter();
        expect(field.sent).toHaveLength(1);
    });

    it('comes to the field when it cannot be added, pasted or dropped there', async () => {
        const field = listField('failing');
        field.paste('pasted');
        expect(field.held()).toEqual(['']);
        field.sent[0].answer({ added: false, left: [] });
        await vi.waitFor(() => expect(field.held()).toEqual(['pasted']));

        // the text's note made, one of its images refused
        const pdf = image('b.pdf');
        field.drop(image('a.png'), pdf);
        field.enter();
        expect(field.sent[1]).toMatchObject({ text: 'pasted', images: ['a.png', 'b.pdf'] });
        field.sent[1].answer({ added: true, left: [pdf] });
        await vi.waitFor(() => expect(field.held()).toEqual(['', 'b.pdf']));
    });

    it('is added too while the one before is', () => {
        const field = listField('two');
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
