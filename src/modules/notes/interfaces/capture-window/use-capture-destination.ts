import { useMemo } from 'react';
import type { CaptureWhere } from '../../application/captures';
import type { CaptureDraft, CapturePlace } from '../../domain/capture-draft';
import { chipsPlace, type MoveSubject } from '../../domain/destination';
import { INBOX_BOOK } from '../../domain/notes.types';
import { type Destination, useDestination } from '../destination-field/use-destination';

/** The place of a draft that goes to a note there: its field is never shown. */
const NO_PLACE: CapturePlace = { book: INBOX_BOOK, list: null };

/** The destination field of a draft: it starts on the draft's place, then goes as chosen. */
export function useCaptureDestination({ destination }: CaptureDraft): Destination {
    const place = destination.kind === 'place' ? destination.place : NO_PLACE;
    return useDestination(useMemo<MoveSubject>(() => ({ kind: 'new', ...place }), [place]));
}

/** Where the draft's note goes: the note it is for, or the field's chips; none without a book. */
export function whereTo(draft: CaptureDraft, destination: Destination): CaptureWhere | null {
    const goes = draft.destination;
    if (goes.kind === 'note') return { kind: 'note', book: goes.book, note: goes.note };
    const place = chipsPlace(destination.state);
    return place ? { kind: 'new', book: place.to, list: place.list } : null;
}
