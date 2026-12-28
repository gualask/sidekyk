// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Probe } from '@/shared/testing/probe';
import { renderHook } from '@/shared/testing/render-hook';
import { INBOX_BOOK } from '../domain/notes.types';
import { changeQueue } from './change-queue';
import { type NotesPort, NotesProvider } from './notes.port';
import { useNoteEdit } from './use-note-edit';

it('typing needs no registration with MCP off or in the Inbox', () => {
    const beginEdit = vi.fn();
    const port = { beginEdit } as unknown as NotesPort;
    const { result } = renderHook(
        () => [useNoteEdit('shop', 'card', false), useNoteEdit(INBOX_BOOK, 'card', true)],
        { wrapper: ({ children }) => <NotesProvider value={port}>{children}</NotesProvider> },
    );
    expect(result.current).toEqual(['ready', 'ready']);
    expect(beginEdit).not.toHaveBeenCalled();
});

it('an unmounted editor keeps its token until its queued save completes', async () => {
    const registration = Promise.withResolvers<string>();
    const pending = Promise.withResolvers<void>();
    const endEdit = vi.fn(async () => undefined);
    const port = { beginEdit: () => registration.promise, endEdit } as unknown as NotesPort;
    const root = createRoot(document.createElement('div'));
    act(() =>
        root.render(
            <NotesProvider value={port}>
                <Probe
                    hook={() => useNoteEdit('shop', 'card', true)}
                    result={{ current: 'starting' }}
                    props={null}
                />
            </NotesProvider>,
        ),
    );
    const save = changeQueue('shop').run(() => pending.promise);
    act(() => root.unmount());
    registration.resolve('editor');
    await registration.promise;
    expect(endEdit).not.toHaveBeenCalled();
    pending.resolve();
    await save;
    await vi.waitFor(() => expect(endEdit).toHaveBeenCalledWith('editor'));
});
