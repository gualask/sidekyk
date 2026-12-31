// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { ToastsProvider } from '@/shared/ui/toasts';
import { draftCrops, newDraft } from '../domain/capture-draft';
import type { CaptureEvent } from '../domain/notes.types';
import { testNote } from '../domain/testing';
import { type CaptureWhere, useCaptureDraft, useCaptures, useWriteCapture } from './captures';
import { type NotesPort, NotesProvider } from './notes.port';
import { useNotes } from './notes.queries';

const DRAFT = newDraft({ kind: 'place', place: { book: 'shop', list: null } }, null, {
    crop: 'c1',
    width: 1,
    height: 1,
});

/** What the hooks read, over `port`. */
function providers(port: object) {
    const client = new QueryClient();
    return ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
            <ToastsProvider value={() => undefined}>
                <NotesProvider value={port as NotesPort}>{children}</NotesProvider>
            </ToastsProvider>
        </QueryClientProvider>
    );
}

/** A capture written `where`, the notes of `onScreen` shown meanwhile, with what was asked for. */
async function written(where: CaptureWhere, onScreen: string | null) {
    const port = {
        getNotes: vi.fn(async () => ({
            lists: [{ id: 'g', name: 'General' }],
            notes: [],
            openList: 'g',
        })),
        addList: vi.fn(async (_book: string, name: string) => ({ id: 'later', name })),
        writeCapture: vi.fn(async () => testNote('n1')),
    };
    const { result } = renderHook(
        () => {
            useNotes(onScreen ?? '', onScreen !== null);
            return useWriteCapture(async () => new Uint8Array());
        },
        { wrapper: providers(port) },
    );
    const note = await result.current(DRAFT, where);
    return { note, port };
}

describe("the capture window's draft", () => {
    it('takes every crop, and shows what is typed at once, as its field needs', () => {
        let tell: (event: CaptureEvent) => void = () => undefined;
        const onCapture = (listener: typeof tell) => {
            tell = listener;
            return () => undefined;
        };
        const { result } = renderHook(
            () => {
                useCaptures(() => null);
                return useCaptureDraft();
            },
            { wrapper: providers({ onCapture }) },
        );
        const take = (crop: string) =>
            act(() => tell({ kind: 'taken', crop, width: 1, height: 1, into: { kind: 'last' } }));
        take('c1');
        act(() => result.current.update((draft) => ({ ...draft, text: 'typed' })));
        expect(result.current.draft?.text).toBe('typed');
        take('c2');
        expect(result.current.draft).toMatchObject({ text: 'typed', selected: 1 });

        let ended: ReturnType<typeof result.current.end> = null;
        act(() => {
            ended = result.current.end();
        });
        expect(draftCrops(ended)).toEqual(['c1', 'c2']);
        expect(result.current.draft).toBeNull();
    });
});

// a list looked up inside the book's own queued change waits for itself
describe('a capture written', () => {
    it('on a new list of the project on screen', async () => {
        const list = { kind: 'new', name: 'Later' } as const;
        const { note, port } = await written({ kind: 'new', book: 'shop', list }, 'shop');
        expect(note?.id).toBe('n1');
        expect(port.addList).toHaveBeenCalledWith('shop', 'Later');
        expect(port.writeCapture).toHaveBeenCalledWith(
            expect.objectContaining({ target: { kind: 'new', list: 'later' } }),
        );
    });

    it('on the open list of a book not read yet', async () => {
        const list = { kind: 'open' } as const;
        const { note, port } = await written({ kind: 'new', book: 'shop', list }, null);
        expect(note?.id).toBe('n1');
        expect(port.writeCapture).toHaveBeenCalledWith(
            expect.objectContaining({ target: { kind: 'new', list: 'g' } }),
        );
    });
});
