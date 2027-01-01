import { useMemo } from 'react';
import type { CaptureDraft, DraftDestination } from '../../../domain/capture-draft';
import type { MoveSubject } from '../../../domain/destination';
import { INBOX_BOOK } from '../../../domain/notes.types';
import { type Destination, useDestination } from '../../destination-field/use-destination';

/**
 * The destination field of a draft: it starts on the draft's book, then goes as chosen. A draft
 * that adds to a note or a sub-task there never shows it.
 */
export function useCaptureDestination({ destination }: CaptureDraft): Destination {
    const book = destination.target.kind === 'new' ? destination.book : INBOX_BOOK;
    return useDestination(useMemo<MoveSubject>(() => ({ kind: 'new', book }), [book]));
}

/** Where the draft goes: what it adds to, or the field's book; nowhere without one. */
export function whereTo(draft: CaptureDraft, { chosen }: Destination): DraftDestination | null {
    const { target } = draft.destination;
    if (target.kind === 'part') return draft.destination;
    return chosen && { book: chosen.book, target };
}
