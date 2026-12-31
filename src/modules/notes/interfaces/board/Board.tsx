import { useMemo, useRef, useState } from 'react';
import type { NoteActions } from '../../application/note-actions/note-actions';
import type { Note, NoteList, ProjectNotes } from '../../domain/notes.types';
import { COLUMNS, type Column, columnOf, columnsOf, statusIn } from '../../domain/status';
import type { CardPlace } from '../cards/CardColumn';
import { NoteCard } from '../cards/note-card/NoteCard';
import type { NoteOrder } from '../cards/note-card/NoteMenu';
import { useNoteCards } from '../cards/use-note-cards';
import { BoardColumn } from './BoardColumn';
import { CardDrag } from './card-drag/CardDrag';
import type { Landing } from './card-drag/landing';

/**
 * The open list as a board: a column for each stage, side by side, in the user's order; empty ones
 * too, so that a card that changes status never resizes the others; Done folded to its heading when
 * the list opens. A card is dragged to another column or place; a click opens it in its box. Files
 * dropped off the cards make one of their own in To do. Columns too narrow stop shrinking, and the
 * board scrolls sideways.
 */
export function Board({
    book,
    notes,
    list,
    actions,
    reveal,
    onRevealed,
    onMove,
}: {
    /** The book the notes are in. */
    book: string;
    notes: ProjectNotes;
    list: NoteList;
    actions: NoteActions;
    /** A note of the list to bring into view, and light up for a moment. */
    reveal: string | null;
    onRevealed: () => void;
    /** Opens the Move dialog for a note. */
    onMove: (note: Note) => void;
}) {
    const columns = useMemo(() => columnsOf(notes.notes, list.id), [notes.notes, list.id]);
    const { root, addedTo, dropping, closeWhole, box, cardOf } = useNoteCards({
        book,
        notes: notes.notes,
        list: list.id,
        actions,
        reveal,
    });
    const board = useRef<HTMLDivElement>(null);
    const [doneShown, setDoneShown] = useState(false);
    // the note to bring into view is its column's to show; one that is gone, To do lets go
    const revealed = notes.notes.find((note) => note.id === reveal && note.list === list.id);
    const revealing = revealed ? columnOf(revealed.status) : 'todo';
    if (revealing === 'done' && !doneShown) setDoneShown(true);
    const doneFold = { shown: doneShown, onToggle: () => setDoneShown((shown) => !shown) };

    /** A note's place in its column, and what gives it another; none in Done, which has its order. */
    const orderOf = (column: Column, note: Note, { index, show }: CardPlace): NoteOrder | null => {
        if (column === 'done') return null;
        const moveTo = (to: number) => {
            const others = columns[column].filter((each) => each.id !== note.id);
            if (to < 0 || to > others.length) return;
            actions.place(note, list.id, others[to - 1]?.id ?? null);
            show(to);
        };
        return { index, moveTo };
    };
    const cardIn = (column: Column) => (note: Note, place: CardPlace) => (
        <NoteCard
            {...cardOf(note)}
            flash={place.flash}
            order={orderOf(column, note, place)}
            onMove={() => onMove(note)}
        />
    );

    /** A card dropped takes the status of the column it lands in, then its place there. */
    const drop = (id: string, { column, after }: Landing) => {
        const note = notes.notes.find((each) => each.id === id);
        if (!note) return;
        void actions.setStatus(note, statusIn(column, note.status));
        if (column !== 'done') actions.place(note, list.id, after);
    };

    const empty = !notes.notes.some((note) => note.list === list.id);
    return (
        <div ref={root} className="flex min-h-0 flex-1 flex-col">
            <div
                ref={board}
                className="flex min-h-0 flex-1 gap-0.5 overflow-x-auto overflow-y-hidden scroll-px-2 px-2"
            >
                {COLUMNS.map((column) => (
                    <BoardColumn
                        key={column}
                        ref={column === 'todo' ? addedTo : undefined}
                        column={column}
                        notes={columns[column]}
                        fold={column === 'done' ? doneFold : null}
                        dropping={column === 'todo' && dropping}
                        hint={column === 'todo' && empty}
                        reveal={column === revealing ? reveal : null}
                        onRevealed={onRevealed}
                    >
                        {cardIn(column)}
                    </BoardColumn>
                ))}
            </div>
            <CardDrag board={board} onTake={closeWhole} onDrop={drop} />
            {box}
        </div>
    );
}
