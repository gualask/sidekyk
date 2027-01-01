import { lazy, Suspense } from 'react';
import type { NoteActions } from '../../application/note-actions/note-actions';
import type { Note } from '../../domain/notes.types';

const MoveDialog = lazy(() =>
    import('./MoveDialog').then((module) => ({ default: module.MoveDialog })),
);

/** The Move dialog while a note of `book` is being moved, which `actions` then moves. */
export function MoveHost({
    book,
    note,
    actions,
    onClose,
}: {
    book: string;
    /** The note being moved, if any. */
    note: Note | null;
    actions: NoteActions;
    onClose: () => void;
}) {
    if (!note) return null;
    return (
        <Suspense fallback={null}>
            <MoveDialog
                book={book}
                note={note}
                onClose={onClose}
                onMove={(to) => void actions.moveNote(note, to)}
            />
        </Suspense>
    );
}
