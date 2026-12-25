import { useRef } from 'react';
import type { NoteActions } from '../../application/note-actions/note-actions';
import type { Note } from '../../domain/notes.types';
import { useColumnImages } from '../use-image-drops';
import { useCardRows } from './use-card-rows';
import { useCardStates } from './use-card-states';

/**
 * A column of note cards under the field that adds to them: a project's open list, the Inbox.
 * What both do alike: a note added brings the cards back to their top, and one of images alone
 * opens, for its text; the focus going to the field closes the card open; files dragged go to the
 * card under them, or to the field.
 */
export function useCardColumn({
    book,
    actions,
    list,
    count,
    rowKey,
}: {
    book: string;
    actions: NoteActions;
    /** The list a new note goes on top of. */
    list: string;
    count: number;
    /** What names the row at an index (`useCardRows`). */
    rowKey: (index: number) => string;
}) {
    const box = useRef<HTMLDivElement>(null);
    const rows = useCardRows(count, rowKey);
    const { cardState, edit, closeCard } = useCardStates(book);
    const images = useColumnImages({
        root: box,
        book,
        actions,
        list,
        onAdded: (note) => {
            rows.virtualizer.scrollToOffset(0);
            if (note.text === '') edit(note.id);
        },
    });
    return {
        /** The column's element: files dragged over it are its. */
        box,
        rows,
        /** What its field takes (`Composer`). */
        composer: { book, list, onWriting: closeCard, ...images.composer },
        /** What a note's card takes (`NoteCard`). */
        cardOf: (note: Note) => ({
            book,
            note,
            actions,
            ...cardState(note),
            dropping: images.overCard === note.id,
        }),
    };
}
