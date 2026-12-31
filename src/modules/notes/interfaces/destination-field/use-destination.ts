import { type SetStateAction, useCallback, useMemo, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { useRanking } from '@/shared/ui/hooks/use-ranking';
import { useMoveTargets } from '../../application/move-targets';
import { useNotes } from '../../application/notes.queries';
import {
    chipProject,
    initialMove,
    type MoveRow,
    type MoveState,
    type MoveSubject,
    moveBooks,
    moveRows,
    moveStep,
    namesShared,
    stepNames,
} from '../../domain/destination';
import { INBOX_BOOK, type ProjectNotes } from '../../domain/notes.types';

/** A project's notes, once read; none of the Inbox, whose lists are never picked. */
function useProjectNotes(book: string | null): ProjectNotes | undefined {
    const project = book === INBOX_BOOK ? null : book;
    const { data } = useNotes(project ?? INBOX_BOOK, project !== null);
    return project ? data : undefined;
}

/**
 * Where something goes, as a field chooses it (`../../domain/destination.ts`): its chips, what is
 * typed, the suggestions, and the lists of the chip's project once read. For `DestinationField`.
 * Until something is chosen it is where the subject starts, among the books and lists as they are
 * by then: a project just made may join them after the field shows.
 */
export function useDestination(subject: MoveSubject) {
    const { projects, rank } = useMoveTargets();
    const { t } = useTranslation();
    const books = useMemo(
        () => moveBooks(subject, projects, t('inbox.title')),
        [subject, projects, t],
    );
    const shared = useMemo(() => namesShared(books), [books]);
    const startNotes = useProjectNotes(subject.kind === 'new' ? subject.book : null);
    const start = useMemo(
        () => initialMove(subject, books, startNotes),
        [subject, books, startNotes],
    );
    const [chosen, setChosen] = useState<MoveState | null>(null);
    const state = chosen ?? start;
    const setState = useCallback(
        (change: SetStateAction<MoveState>) =>
            setChosen((now) => (typeof change === 'function' ? change(now ?? start) : change)),
        [start],
    );
    // the suggestion Base UI highlights, as it says (it says again whenever the rows change)
    const [highlighted, setHighlighted] = useState<MoveRow | null>(null);
    const chipNotes = useProjectNotes(chipProject(state));
    // the same step, and names to rank, while only the typing changes
    const { chip, list } = state;
    const step = useMemo(
        () => moveStep(subject, { chip, list }, books, chipNotes),
        [subject, chip, list, books, chipNotes],
    );
    const names = useMemo(() => stepNames(step), [step]);
    const { order, pending } = useRanking(rank, state.query, names);
    const rows = useMemo(() => moveRows(step, state.query, order), [step, state.query, order]);
    return {
        subject,
        books,
        shared,
        state,
        setState,
        /** Back to where it started. */
        reset: () => setChosen(null),
        chipNotes,
        rows,
        /** The rows do not answer what is typed yet: `↵` waits for them. */
        pending,
        /** The suggestion chosen with `↑`/`↓` or typing, if any. */
        highlighted,
        setHighlighted,
    };
}

export type Destination = ReturnType<typeof useDestination>;
