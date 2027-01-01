import { type SetStateAction, useCallback, useMemo, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useRanking } from '@/shared/ui/hooks/use-ranking';
import { useMoveTargets } from '../../application/move-targets';
import {
    initialMove,
    type MoveBook,
    type MoveState,
    type MoveSubject,
    moveBooks,
    namesShared,
    suggested,
} from '../../domain/destination';

/**
 * Where something goes, as a field chooses it (`../../domain/destination.ts`): the book chosen or
 * what is typed, and the suggestions. For `DestinationField`. Until something is chosen it is where
 * the subject starts, among the books as they are by then: a project just made may join them after
 * the field shows.
 */
export function useDestination(subject: MoveSubject) {
    const { projects, rank } = useMoveTargets();
    const { t } = useTranslation();
    const books = useMemo(
        () => moveBooks(subject, projects, t('common.inbox')),
        [subject, projects, t],
    );
    const shared = useMemo(() => namesShared(books), [books]);
    const start = useMemo(() => initialMove(subject, books), [subject, books]);
    const [changed, setChanged] = useState<MoveState | null>(null);
    const state = changed ?? start;
    const setState = useCallback(
        (change: SetStateAction<MoveState>) =>
            setChanged((now) => (typeof change === 'function' ? change(now ?? start) : change)),
        [start],
    );
    // the suggestion Base UI highlights, as it says (it says again whenever the rows change)
    const [highlighted, setHighlighted] = useState<MoveBook | null>(null);
    const names = useMemo(() => books.map((book) => book.name), [books]);
    const query = state.kind === 'typing' ? state.query : '';
    const { order, pending } = useRanking(rank, query, names);
    const rows = useMemo(() => suggested(state, books, order), [state, books, order]);
    return {
        subject,
        shared,
        state,
        setState,
        /** The book chosen; none while one is being typed. */
        chosen: state.kind === 'chosen' ? state.book : null,
        /** What is typed to choose one. */
        query,
        /** Back to where it started. */
        reset: () => setChanged(null),
        rows,
        /** The rows do not answer what is typed yet: `↵` waits for them. */
        pending,
        /** The suggestion chosen with `↑`/`↓` or typing, if any. */
        highlighted,
        setHighlighted,
    };
}

export type Destination = ReturnType<typeof useDestination>;
