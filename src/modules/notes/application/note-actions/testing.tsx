import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderHook } from '@/shared/testing/render-hook';
import { type ToastRequest, ToastsProvider } from '@/shared/ui/toasts';
import type { Note } from '../../domain/notes.types';
import { type NotesPort, NotesProvider } from '../notes.port';
import { notesKey } from '../notes.queries';
import { useNoteActions } from './note-actions';

/** The actions of a book with `notes` on screen, over a test's backend, and the toasts shown. */
export function actionsOver(book: string, notes: Note[], port: Partial<NotesPort>) {
    const toasts: ToastRequest[] = [];
    const client = new QueryClient();
    client.setQueryData(notesKey(book), notes);
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
            <ToastsProvider value={(toast) => toasts.push(toast)}>
                <NotesProvider value={port as NotesPort}>{children}</NotesProvider>
            </ToastsProvider>
        </QueryClientProvider>
    );
    const { result } = renderHook(() => useNoteActions(book), { wrapper });
    const shown = () => client.getQueryData<Note[]>(notesKey(book)) ?? [];
    return { actions: () => result.current, toasts, shown };
}
