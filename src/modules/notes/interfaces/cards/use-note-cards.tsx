import { useRef, useState } from 'react';
import { useCopyToClipboard } from '@/shared/ui/hooks/use-copy-to-clipboard';
import type { AddNote, NoteActions } from '../../application/note-actions/note-actions';
import { useNotesPort } from '../../application/notes.port';
import type { PendingImages } from '../../application/pending-images';
import type { Note } from '../../domain/notes.types';
import { NoteBox } from '../note-box/NoteBox';
import { useImageDrops } from '../use-image-drops';
import type { CardColumnHandle } from './CardColumn';
import { CARD_ATTRIBUTE } from './card-attributes';

/**
 * What a list's cards share, in the Inbox's one column or on a board's several: files dragged over
 * them, the notes added here, the one open in its box, the one just copied, the one open whole, the
 * one with the focus. A note with images is copied as the backend makes it: its text, then where its
 * images are.
 */
export function useNoteCards({
    book,
    notes,
    list,
    actions,
    reveal,
    onDropped,
}: {
    book: string;
    /** The notes the one open is among: those with a card here, at least. */
    notes: readonly Note[];
    /** The list a note added here goes on top of. */
    list: string;
    actions: NoteActions;
    /** A note to bring into view: the one open gives way to it. */
    reveal: string | null;
    /** Takes files dropped off the cards; else they make a note of their own. */
    onDropped?: (images: PendingImages) => void;
}) {
    const port = useNotesPort();
    const root = useRef<HTMLDivElement>(null);
    const addedTo = useRef<CardColumnHandle>(null);
    const closeWhole = useRef<(() => void) | null>(null);
    const focused = useRef<string | null>(null);
    const { copied, copy } = useCopyToClipboard();
    const [opened, setOpened] = useState<string | null>(null);
    if (reveal !== null && opened !== null) setOpened(null);

    /** Adds a note on top of the list; one of images alone opens, for its title. */
    const add: AddNote = async (text, images) => {
        const into = { kind: 'list', id: list } as const;
        const added = await actions.addNote({ list: into, text, images });
        if (added.note) {
            addedTo.current?.toTop();
            if (added.note.text === '') setOpened(added.note.id);
        }
        return added;
    };
    const over = useImageDrops(root, (images, card) => {
        if (card !== null) void actions.addImages(images, { kind: 'note', id: card });
        else if (onDropped) onDropped(images);
        else void add('', [images]);
    });
    // one gone meanwhile takes its box with it
    const open = notes.find((note) => note.id === opened);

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
        box: open ? (
            <NoteBox
                key={open.id}
                book={book}
                note={open}
                actions={actions}
                // its card where it is by now: in another column it is another element
                finalFocus={() =>
                    root.current?.querySelector<HTMLElement>(
                        `[${CARD_ATTRIBUTE}="${open.id}"] button`,
                    ) ?? null
                }
                onClose={() => setOpened(null)}
            />
        ) : null,
        /** What a note's card takes (`NoteCard`). */
        cardOf: (note: Note) => ({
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
                    note.images.length === 0 ? note.text : port.copyNote(book, note.id),
                ),
            onOpen: () => setOpened(note.id),
        }),
    };
}
