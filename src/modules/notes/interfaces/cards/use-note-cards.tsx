import { useRef, useState } from 'react';
import { useCopyToClipboard } from '@/shared/ui/hooks/use-copy-to-clipboard';
import type { AddNote, NoteActions } from '../../application/note-actions/note-actions';
import { useNotesPort } from '../../application/notes.port';
import type { PendingImages } from '../../application/pending-images';
import { ownPart } from '../../domain/notes';
import type { Note, NotePart } from '../../domain/notes.types';
import { NoteBox } from '../note-box/card/NoteBox';
import { subtaskTitle } from '../subtasks/subtask-attributes';
import { useImageDrops } from '../use-image-drops';
import type { CardColumnHandle } from './CardColumn';
import { cardElement } from './card-attributes';
import { openCard } from './open-cards';

/**
 * What a book's cards share, in the Inbox's one column or on a board's several: files dragged over
 * them, the notes added here, the one open in its box, the one just copied, the one open whole, the
 * one with the focus. A note with images or sub-tasks is copied as the backend makes it: its text,
 * then where its images are, then its sub-tasks.
 */
export function useNoteCards({
    book,
    notes,
    actions,
    reveal,
    onDropped,
}: {
    book: string;
    /** The notes the one open is among: those with a card here, at least. */
    notes: readonly Note[];
    actions: NoteActions;
    /** A note to bring into view, or a sub-task of one: the one open gives way to it. */
    reveal: NotePart | null;
    /** Takes files dropped off the cards; else they make a note of their own. */
    onDropped?: (images: PendingImages) => void;
}) {
    const port = useNotesPort();
    const root = useRef<HTMLDivElement>(null);
    const addedTo = useRef<CardColumnHandle>(null);
    const closeWhole = useRef<(() => void) | null>(null);
    const focused = useRef<string | null>(null);
    const { copied, copy } = useCopyToClipboard();
    // the note open in its box, on one of its sub-tasks or on itself
    const [opened, setOpened] = useState<NotePart | null>(null);
    if (reveal !== null && opened !== null) setOpened(null);

    /** Adds a note on top, to do; one of images alone opens, for its title. */
    const add: AddNote = async (text, images) => {
        const added = await actions.addNote({ text, status: 'todo', images });
        if (added.note) {
            addedTo.current?.toTop();
            if (added.note.text === '') setOpened(ownPart(added.note.id));
        }
        return added;
    };
    const over = useImageDrops(root, (images, card) => {
        if (card !== null) void actions.addImages(images, { kind: 'part', part: ownPart(card) });
        else if (onDropped) onDropped(images);
        else void add('', [images]);
    });
    // one gone meanwhile takes its box with it
    const open = opened ? notes.find((note) => note.id === opened.note) : undefined;

    return {
        /** The element with every card: files dragged over it are theirs. */
        root,
        /** The column a note added goes to (`CardColumn`). */
        addedTo,
        add,
        /** Files are dragged over the notes, but not over a card. */
        dropping: over !== null && over.card === null,
        /** Puts the card open whole, if any, back at rest. */
        closeWhole: () => closeWhole.current?.(),
        /** The box of the card open in it, if any. */
        box:
            open && opened ? (
                <NoteBox
                    key={open.id}
                    book={book}
                    note={open}
                    opensOn={opened.subtask}
                    actions={actions}
                    finalFocus={() => {
                        // its card where it is by now: in another column it is another element
                        const card = cardElement(root.current, open.id);
                        const row = opened.subtask && subtaskTitle(card, opened.subtask);
                        return row || card?.querySelector('button') || null;
                    }}
                    onClose={() => setOpened(null)}
                />
            ) : null,
        /** What a note's card takes (`NoteCard`), `above` the note it can be put into, if any. */
        cardOf: (note: Note, above: Note | null) => ({
            book,
            note,
            actions,
            closeWhole,
            focused,
            dropping: over?.card === note.id,
            copied: copied?.id === note.id ? copied : null,
            onCopy: () =>
                void copy(
                    note.id,
                    note.images.length === 0 && note.subtasks.length === 0
                        ? note.text
                        : port.copyNote(book, note.id),
                ),
            onOpen: (subtask: string | null) => setOpened({ note: note.id, subtask }),
            onNest: above
                ? () => {
                      openCard(above.id);
                      void actions.nest(note, above);
                  }
                : null,
        }),
    };
}
