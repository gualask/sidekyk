import { type RefObject, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { type Translator, useTranslation } from '@/shared/i18n';
import { noteName } from '../../../domain/notes';
import type { Note } from '../../../domain/notes.types';
import { canNest } from '../../../domain/subtasks';
import type { Landing, Taken } from './landing';
import { type Dragged, useCardDrag } from './use-card-drag';

/** A place between two: a line, over the copy, which would hide it. */
const LINE = 'z-10 rounded-full bg-ui-accent';
/** All of what takes it: Done, which has its own order, or a card. */
const LIT = 'rounded-[9px] bg-ui-accent/15';
/** A card, on its own fill, has its border lit too. */
const LIT_CARD = `${LIT} ring-1 ring-ui-accent`;

/**
 * A board's cards dragged to another column, another place of theirs or into another card, their
 * sub-tasks to another place, card or column (`useCardDrag`), and what shows it, over the whole
 * window: the copy under the pointer, the place it left dimmed, where it lands. Over everything, so
 * nothing under the pointer answers to it meanwhile. By itself, since each frame of a drag renders
 * it: the board stays still.
 */
export function CardDrag({
    board,
    notes,
    onTake,
    onDrop,
}: {
    /** The element with the columns, which scrolls sideways. */
    board: RefObject<HTMLElement | null>;
    /** The notes on it. */
    notes: readonly Note[];
    /** A card is about to be dragged, or a sub-task of one. */
    onTake: () => void;
    /** It was dropped where that changes something. */
    onDrop: (taken: Taken, landing: Landing) => void;
}) {
    const i18n = useTranslation();
    const dragged = useCardDrag(board, {
        nests: (id) => notes.some((note) => note.id === id && canNest(note)),
        onTake,
        onDrop,
    });
    if (!dragged) return null;
    const { taken, place, landing } = dragged;
    return createPortal(
        <div
            aria-hidden="true"
            className="fixed inset-0 z-50 cursor-grabbing overflow-hidden font-sans"
        >
            {place ? (
                <div
                    // into what is around it: the panel for a card, its card for a sub-task
                    className={`absolute rounded-[9px] opacity-65 ${
                        taken.subtask === null ? 'bg-ui-surface' : 'bg-ui-surface-raised'
                    }`}
                    style={place}
                />
            ) : null}
            {landing?.mark ? (
                <div className={`absolute ${lookOf(landing)}`} style={landing.mark} />
            ) : null}
            <Copy dragged={dragged} says={becoming(dragged, notes, i18n)} />
        </div>,
        document.body,
    );
}

/** How what shows a landing looks. */
function lookOf(landing: Landing): string {
    if (landing.kind === 'card') return LIT_CARD;
    return landing.kind === 'column' && landing.column === 'done' ? LIT : LINE;
}

/** What a drop makes of what is dragged, when it is not only its place that changes. */
function becoming(
    { taken, landing }: Dragged,
    notes: readonly Note[],
    i18n: Translator,
): string | null {
    if (landing?.kind === 'card') {
        const taker = notes.find((note) => note.id === landing.note);
        return i18n.t('subtasks.nesting', { title: noteName(taker?.text ?? '', i18n) });
    }
    const leaves = landing?.kind === 'column' && taken.subtask !== null;
    return leaves ? i18n.t('subtasks.becomingNote') : null;
}

/** What the pointer holds: raised over the board, a little tilted, saying what it becomes there. */
function Copy({ dragged, says }: { dragged: Dragged; says: string | null }) {
    const { taken, copy, corner } = dragged;
    const holder = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => holder.current?.replaceChildren(copy), [copy]);
    return (
        <div
            inert
            className="absolute top-0 left-0 rounded-[9px] bg-ui-surface-raised shadow-[0_12px_32px_var(--ui-shadow-soft)] ring-1 ring-ui-border-hover will-change-transform"
            style={{ transform: `translate(${corner.x}px, ${corner.y}px) rotate(1.5deg)` }}
        >
            <div
                ref={holder}
                // the shadow is the holder's; a row alone, nothing joins it to the next
                className={taken.subtask === null ? '*:shadow-none' : 'px-2 py-0.5 *:before:hidden'}
            />
            {says ? (
                // as wide as the copy, however long
                <p className="w-0 min-w-full truncate px-2.5 pb-1.5 text-[11.5px]/[17px] font-semibold text-ui-accent-text">
                    {says}
                </p>
            ) : null}
        </div>
    );
}
