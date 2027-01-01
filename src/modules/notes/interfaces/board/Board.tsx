import { useMemo, useRef, useState } from 'react';
import type { NoteActions } from '../../application/note-actions/note-actions';
import { afterAt } from '../../domain/notes';
import type { Note, NotePart } from '../../domain/notes.types';
import {
    COLUMNS,
    type Column,
    columnOf,
    columnsOf,
    inUserOrder,
    statusNow,
} from '../../domain/status';
import type { CardPlace } from '../cards/CardColumn';
import { NoteCard } from '../cards/note-card/NoteCard';
import type { NoteOrder } from '../cards/note-card/NoteMenu';
import { useNoteCards } from '../cards/use-note-cards';
import { BoardColumn } from './BoardColumn';
import { CardDrag } from './card-drag/CardDrag';
import { drop } from './card-drag/drop';

/**
 * A project's notes as a board: a column for each stage, side by side, in the user's order; empty
 * ones too, so that a card that changes status never resizes the others; Done folded to its heading
 * when the project opens. A card is dragged to another column or place; a click opens it in its
 * box. Files dropped off the cards make one of their own in To do. Columns too narrow stop
 * shrinking, and the board scrolls sideways.
 */
export function Board({
    book,
    notes,
    actions,
    reveal,
    onRevealed,
    onMove,
}: {
    /** The book the notes are in. */
    book: string;
    notes: readonly Note[];
    actions: NoteActions;
    /** A note to bring into view, and light up for a moment, or a sub-task of one. */
    reveal: NotePart | null;
    onRevealed: () => void;
    /** Opens the Move dialog for a note. */
    onMove: (note: Note) => void;
}) {
    const columns = useMemo(() => columnsOf(notes), [notes]);
    const { root, addedTo, dropping, closeWhole, box, cardOf } = useNoteCards({
        book,
        notes,
        actions,
        reveal,
    });
    const board = useRef<HTMLDivElement>(null);
    const [doneShown, setDoneShown] = useState(false);
    // the note to bring into view is its column's to show; one that is gone, To do lets go
    const revealed = notes.find((note) => note.id === reveal?.note);
    const revealing = revealed ? columnOf(statusNow(revealed).status) : 'todo';
    if (revealing === 'done' && !doneShown) setDoneShown(true);
    const doneFold = { shown: doneShown, onToggle: () => setDoneShown((shown) => !shown) };

    /** A note's place in its column, and what gives it another. */
    const orderOf = (column: Column, note: Note, { index, show }: CardPlace): NoteOrder => {
        const moveTo = (to: number) => {
            const after = afterAt(columns[column], note.id, to);
            if (after === undefined) return;
            actions.place(note, after);
            show(to);
        };
        return { index, moveTo };
    };
    const cardIn = (column: Column) => (note: Note, place: CardPlace) => {
        // in an order of its own no card is above another by the user's choice, nor can be moved
        const ordered = inUserOrder(column);
        return (
            <NoteCard
                {...cardOf(note, ordered ? place.above : null)}
                flash={place.flash}
                order={ordered ? orderOf(column, note, place) : null}
                onMove={() => onMove(note)}
            />
        );
    };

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
                        hint={column === 'todo' && notes.length === 0}
                        reveal={column === revealing ? reveal : null}
                        onRevealed={onRevealed}
                    >
                        {cardIn(column)}
                    </BoardColumn>
                ))}
            </div>
            <CardDrag
                board={board}
                onTake={closeWhole}
                onDrop={(taken, landing) => drop(notes, actions, taken, landing)}
            />
            {box}
        </div>
    );
}
