// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { ToastsProvider } from '@/shared/ui/toasts';
import { type CaptureDraft, draftCrops } from '../domain/capture-draft';
import type { CaptureEvent, CaptureInto } from '../domain/notes.types';
import { testNote } from '../domain/testing';
import { useCaptureDraft, useCaptures, useWriteCapture } from './captures';
import { type NotesPort, NotesProvider } from './notes.port';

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

/** The capture window's draft, a project on screen, over a backend whose captures `take` tells. */
function captureWindow() {
    let tell: (event: CaptureEvent) => void = () => undefined;
    const port = {
        onCapture: (listener: typeof tell) => {
            tell = listener;
            return () => undefined;
        },
        writeCapture: vi.fn(async () => testNote('n1')),
        getNotes: async () => [
            testNote('n1', { subtasks: [{ id: 's1', text: 'Ice', status: 'todo', images: [] }] }),
        ],
        dropCrops: vi.fn(async () => undefined),
    };
    const { result } = renderHook(
        () => {
            useCaptures(() => 'shop');
            return { ...useCaptureDraft(), write: useWriteCapture(async () => new Uint8Array()) };
        },
        { wrapper: providers(port) },
    );
    return {
        window: () => result.current,
        port,
        take: (crop: string, into: CaptureInto = { kind: 'last' }) =>
            act(() => tell({ kind: 'taken', crop, width: 1, height: 1, into })),
        end: () => {
            let ended: CaptureDraft | null = null;
            act(() => {
                ended = result.current.end();
            });
            return draftCrops(ended);
        },
    };
}

describe("the capture window's draft", () => {
    it('takes every crop, and shows what is typed at once, as its field needs', () => {
        const { window, take, end } = captureWindow();
        take('c1');
        act(() => window().update((draft) => ({ ...draft, text: 'typed' })));
        expect(window().draft?.text).toBe('typed');
        take('c2');
        expect(window().draft).toMatchObject({ text: 'typed', selected: 1 });
        expect(end()).toEqual(['c1', 'c2']);
        expect(window().draft).toBeNull();
    });

    it('is written where its destination is by then, where the next one starts', async () => {
        const { window, port, take, end } = captureWindow();
        take('c1');
        const draft = window().draft as CaptureDraft;
        expect(draft.destination).toEqual({
            book: 'shop',
            target: { kind: 'new', status: 'todo' },
        });
        const target = { kind: 'new', status: 'question' } as const;
        expect(await window().write(draft, { book: 'docs', target })).toEqual(testNote('n1'));
        expect(port.writeCapture).toHaveBeenCalledWith(
            expect.objectContaining({ book: 'docs', target }),
        );
        end();
        take('c2');
        expect(window().draft?.destination).toEqual({
            book: 'docs',
            target: { kind: 'new', status: 'todo' },
        });
        end();
    });

    it('adds to the sub-task its entry names, or lets the crop go when it is gone', async () => {
        const { window, port, take, end } = captureWindow();
        const into = (subtask: string): CaptureInto => ({
            kind: 'into',
            book: 'shop',
            target: { kind: 'part', part: { note: 'n1', subtask } },
        });
        take('c1', into('s1'));
        await vi.waitFor(() => expect(window().draft).toMatchObject({ text: 'Ice', selected: 0 }));
        end();
        take('c2', into('gone'));
        await vi.waitFor(() => expect(port.dropCrops).toHaveBeenCalledWith(['c2']));
        expect(window().draft).toBeNull();
    });
});
