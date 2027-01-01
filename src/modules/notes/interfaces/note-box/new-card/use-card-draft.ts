import { useSessionState } from '@/shared/ui/session-state';
import type { AddedNote, WrittenSubtask } from '../../../application/note-actions/note-actions';
import {
    type PendingImages,
    releaseImages,
    waitingImages,
} from '../../../application/pending-images';
import { joinedText, NO_TEXT, type SplitText, withItemAfter } from '../../../domain/notes';
import type { Note, Subtask } from '../../../domain/notes.types';

/** A sub-task of a new card, its id the page's own until the card is added. */
export interface DraftSubtask extends Pick<Subtask, 'id' | 'text' | 'status'> {
    /** The images waiting to be added with it. */
    pending: readonly PendingImages[];
}

/** A new card being written. */
interface CardDraft {
    text: SplitText;
    /** The images waiting to be added with it. */
    pending: readonly PendingImages[];
    subtasks: readonly DraftSubtask[];
    /** What is in the field that adds a sub-task: one more, once the card is added. */
    writing: string;
    /** It is being added: nothing written in it changes meanwhile, nor is it added twice. */
    adding: boolean;
}

const NO_CARD: CardDraft = {
    text: NO_TEXT,
    pending: [],
    subtasks: [],
    writing: '',
    adding: false,
};

/** A new card as it is added: what it says, its images, its sub-tasks. */
export interface WrittenCard {
    text: string;
    images: readonly PendingImages[];
    subtasks: readonly WrittenSubtask[];
}

/** What a card misses to be added: anything at all, or the title of its description. */
type Missing = 'all' | 'title' | null;

let lastId = 0;

/**
 * The new card being written, for the session: its box closed and opened again finds it. Added, it
 * goes with its sub-tasks; the images that could not be added stay, to try again or leave out.
 */
export function useCardDraft(onAdd: (card: WrittenCard) => Promise<AddedNote>) {
    const [draft, setDraft] = useSessionState('card-draft', NO_CARD);
    const { text, pending, subtasks, writing, adding } = draft;
    const images = waitingImages<CardDraft>(setDraft);
    const missing = missingIn(draft);
    const change = (next: (draft: CardDraft) => Partial<CardDraft>) => {
        if (!adding) setDraft((now) => ({ ...now, ...next(now) }));
    };

    /** Adds the card; none when something is missing, or it failed. */
    const add = async (): Promise<Note | undefined> => {
        if (missing || adding) return undefined;
        setDraft((now) => ({ ...now, adding: true }));
        try {
            const card = writtenCard(draft);
            const { note, left } = await onAdd(card);
            if (!note) return undefined;
            setDraft((now) => ({ ...now, text: NO_TEXT, subtasks: [], writing: '' }));
            // those taken meanwhile are for the next one
            images.sent([card.images, ...card.subtasks.map((each) => each.images)].flat(), left);
            return note;
        } finally {
            setDraft((now) => ({ ...now, adding: false }));
        }
    };

    return {
        text,
        pending,
        adding,
        missing,
        add,
        setText: (next: SplitText) => change(() => ({ text: next })),
        take: images.take,
        drop: images.drop,
        subtasks: { all: subtasks, writing, ...draftSubtasks(change, setDraft) },
    };
}

/** What changes the sub-tasks of a new card, as `change` changes the card. */
function draftSubtasks(
    change: (next: (draft: CardDraft) => Partial<CardDraft>) => void,
    setDraft: (next: (draft: CardDraft) => CardDraft) => void,
) {
    const patched = (
        { subtasks }: CardDraft,
        id: string,
        patch: (subtask: DraftSubtask) => DraftSubtask,
    ) => ({ subtasks: subtasks.map((each) => (each.id === id ? patch(each) : each)) });
    return {
        write: (writing: string) => change(() => ({ writing })),
        /** Adds what is written in the field, if anything, below the others. */
        add: () =>
            change(({ subtasks, writing }) => {
                const text = writing.trim();
                if (text === '') return {};
                lastId += 1;
                const added = { id: `new-${lastId}`, text, status: 'todo', pending: [] } as const;
                return { subtasks: [...subtasks, added], writing: '' };
            }),
        patch: (id: string, fields: Partial<Pick<DraftSubtask, 'text' | 'status'>>) =>
            change((draft) => patched(draft, id, (subtask) => ({ ...subtask, ...fields }))),
        /** Puts one right after another, or on top (null). */
        place: (moved: string, after: string | null) =>
            change(({ subtasks }) => {
                const subtask = subtasks.find(({ id }) => id === moved);
                return subtask ? { subtasks: withItemAfter(subtasks, subtask, after) } : {};
            }),
        /** Takes one away, with the images waiting for it. */
        remove: ({ id, pending }: DraftSubtask) => {
            releaseImages(pending);
            change(({ subtasks }) => ({ subtasks: subtasks.filter((each) => each.id !== id) }));
        },
        /** What becomes of the images waiting for one. */
        imagesOf: (id: string) =>
            waitingImages<DraftSubtask>((next) =>
                setDraft((draft) => ({ ...draft, ...patched(draft, id, next) })),
            ),
    };
}

/** The card as it is added, with the sub-task still in its field. */
function writtenCard({ text, pending, subtasks, writing }: CardDraft): WrittenCard {
    const last = writing.trim();
    return {
        text: joinedText(text),
        images: pending,
        subtasks: [
            ...subtasks.map(({ text, status, pending }) => ({ text, status, images: pending })),
            ...(last === '' ? [] : [{ text: last, status: 'todo' as const, images: [] }]),
        ],
    };
}

/** Images or sub-tasks make a card by themselves; a description waits for its title. */
function missingIn({ text, pending, subtasks, writing }: CardDraft): Missing {
    if (text.title.trim() !== '') return null;
    if (text.description.trim() !== '') return 'title';
    return pending.length > 0 || subtasks.length > 0 || writing.trim() !== '' ? null : 'all';
}
