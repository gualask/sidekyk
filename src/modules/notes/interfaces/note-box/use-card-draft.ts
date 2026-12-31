import { useSessionState } from '@/shared/ui/session-state';
import type { AddNote } from '../../application/note-actions/note-actions';
import { type PendingImages, waitingImages } from '../../application/pending-images';
import { joinedText, NO_PARTS, type NoteParts } from '../../domain/notes';
import type { Note } from '../../domain/notes.types';

/** A new card being written. */
interface CardDraft {
    parts: NoteParts;
    /** The images waiting to be added with it. */
    pending: readonly PendingImages[];
    /** It is being added: its text does not change meanwhile, nor is it added twice. */
    adding: boolean;
}

const NO_CARD: CardDraft = { parts: NO_PARTS, pending: [], adding: false };

/** What a card misses to be added: anything at all, or the title of its description. */
type Missing = 'all' | 'title' | null;

/**
 * The new card being written, for the session: its box closed and opened again finds it. Added, it
 * goes; what could not be added stays, to try again or leave out.
 */
export function useCardDraft(onAdd: AddNote) {
    const [draft, setDraft] = useSessionState('card-draft', NO_CARD);
    const { parts, pending, adding } = draft;
    const images = waitingImages<CardDraft>(setDraft);
    const missing = missingIn(draft);

    /** Adds the card; none when something is missing, or it failed. */
    const add = async (): Promise<Note | undefined> => {
        if (missing || adding) return undefined;
        setDraft((now) => ({ ...now, adding: true }));
        try {
            const { note, left } = await onAdd(joinedText(parts), pending);
            // those taken meanwhile are for the next one
            images.sent(pending, left);
            if (note) setDraft((now) => ({ ...now, parts: NO_PARTS }));
            return note;
        } finally {
            setDraft((now) => ({ ...now, adding: false }));
        }
    };

    return {
        parts,
        pending,
        adding,
        missing,
        add,
        setParts: (next: NoteParts) => setDraft((now) => ({ ...now, parts: next })),
        take: images.take,
        drop: images.drop,
    };
}

/** Images make a card by themselves; a description waits for its title. */
function missingIn({ parts, pending }: CardDraft): Missing {
    if (parts.title.trim() !== '') return null;
    if (parts.description.trim() !== '') return 'title';
    return pending.length > 0 ? null : 'all';
}
