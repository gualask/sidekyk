// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { changeQueue } from './change-queue';
import { type NotesPort, NotesProvider } from './notes.port';
import { notesKey, useNotes, useNotesSubscription, useOpenNotes } from './notes.queries';

it('coalesces agent changes after a save, refreshing only visible notes and counts', async () => {
    const client = new QueryClient();
    const pending = Promise.withResolvers<void>();
    let open = 1;
    let notify: (books: string[]) => void = () => {
        throw new Error('No subscription');
    };
    const getNotes = vi.fn(async (book: string) => ({
        lists: [{ id: 'list', name: book }],
        notes: Array.from({ length: open }, (_, i) => ({ id: String(i) })),
        openList: 'list',
    }));
    const countNotes = vi.fn(async () => ({ open, done: 0 }));
    const port = {
        getNotes,
        countNotes,
        onNotesChanged(listener: typeof notify) {
            notify = listener;
            return () => undefined;
        },
    } as unknown as NotesPort;
    client.setQueryData(notesKey('other'), { notes: [] });
    const { result } = renderHook(
        () => {
            useNotesSubscription();
            return { cards: useNotes('visible'), count: useOpenNotes('visible') };
        },
        {
            wrapper: ({ children }) => (
                <QueryClientProvider client={client}>
                    <NotesProvider value={port}>{children}</NotesProvider>
                </QueryClientProvider>
            ),
        },
    );
    await vi.waitFor(() => expect(result.current.count.data).toBe(1));
    expect(result.current.cards.data?.notes).toHaveLength(1);
    const save = changeQueue('visible').run(() => pending.promise);
    open = 3;
    notify(['visible', 'other']);
    notify(['visible']);
    await vi.waitFor(() =>
        expect(client.getQueryState(notesKey('other'))?.isInvalidated).toBe(true),
    );
    expect(getNotes).toHaveBeenCalledTimes(1);
    expect(countNotes).toHaveBeenCalledTimes(1);
    pending.resolve();
    await save;
    await vi.waitFor(() => {
        expect(result.current.count.data).toBe(3);
        expect(result.current.cards.data?.notes).toHaveLength(3);
    });
    expect(getNotes.mock.calls).toEqual([['visible'], ['visible']]);
    expect(countNotes).toHaveBeenCalledTimes(2);
});
