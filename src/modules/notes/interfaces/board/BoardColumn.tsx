import { IconChevronDown } from '@tabler/icons-react';
import { type ReactNode, type Ref, useEffect, useId, useRef } from 'react';
import { useTranslation } from '@/shared/i18n';
import { KeyHint } from '@/shared/ui/KeyCaps';
import type { Note, NotePart } from '../../domain/notes.types';
import { COLUMN_NAMES, type Column } from '../../domain/status';
import { CardColumn, type CardColumnHandle, type CardPlace } from '../cards/CardColumn';
import { COLUMN_ATTRIBUTE } from './card-drag/landing';

/** A column's name and count. */
const HEADING = 'flex items-center gap-1.5 text-xs font-semibold text-ui-text-secondary';

/**
 * A column of a board: its name and how many cards it has, then the cards, with no box around. One
 * that folds (`fold`) is its heading alone while folded, always as wide, so the columns beside it
 * keep their width as its count grows.
 */
export function BoardColumn({
    ref,
    column,
    notes,
    fold = null,
    dropping = false,
    hint = false,
    reveal,
    onRevealed,
    children,
}: {
    ref?: Ref<CardColumnHandle>;
    column: Column;
    /** Its notes, in order. */
    notes: readonly Note[];
    /** Whether its cards show, and what shows or hides them; null for a column that never folds. */
    fold?: { shown: boolean; onToggle: () => void } | null;
    /** Files dragged over the board would make a note here: it is lit. */
    dropping?: boolean;
    /** The board has no note: how to write one. */
    hint?: boolean;
    /** A note of the column to bring into view, or a sub-task of one. */
    reveal: NotePart | null;
    onRevealed: () => void;
    /** A note's card. */
    children: (note: Note, place: CardPlace) => ReactNode;
}) {
    const { t } = useTranslation();
    const section = useRef<HTMLElement>(null);
    const heading = useId();
    const shown = fold === null || fold.shown;
    // unfolded past the board's edge, it comes into view
    const unfolded = fold?.shown ?? false;
    useEffect(() => {
        if (unfolded) section.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [unfolded]);

    const name = (
        <>
            {t(COLUMN_NAMES[column])}
            <span className="font-normal text-ui-text-muted">{notes.length}</span>
        </>
    );
    return (
        <section
            ref={section}
            {...{ [COLUMN_ATTRIBUTE]: column }}
            aria-labelledby={heading}
            className={`rounded-[9px] ${dropping ? 'bg-ui-accent/15' : ''} ${
                shown ? 'flex min-w-60 flex-1 flex-col' : 'w-24 shrink-0'
            }`}
        >
            <h3 id={heading} className="px-1.5 pt-1.5">
                {fold ? (
                    <button
                        type="button"
                        className={`${HEADING} -mx-1 rounded-md px-1 hover:text-ui-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted`}
                        aria-expanded={fold.shown}
                        onClick={fold.onToggle}
                    >
                        <IconChevronDown
                            size={12}
                            className={`transition-transform motion-reduce:transition-none ${
                                fold.shown ? '' : '-rotate-90'
                            }`}
                        />
                        {name}
                    </button>
                ) : (
                    <span className={HEADING}>{name}</span>
                )}
            </h3>
            {hint ? (
                <p className="px-1.5 pt-2 text-xs/[1.7] text-ui-text-muted">
                    <KeyHint text={t('board.empty')} keys={{ keys: 'Mod+KeyN' }} />
                </p>
            ) : null}
            {shown ? (
                <CardColumn ref={ref} notes={notes} reveal={reveal} onRevealed={onRevealed}>
                    {children}
                </CardColumn>
            ) : null}
        </section>
    );
}
