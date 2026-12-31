import { type ClipboardEvent, type KeyboardEvent, useRef } from 'react';
import type { AddNote } from '../application/note-actions/note-actions';
import { useNotesPort } from '../application/notes.port';
import { type PendingImages, pastedImages, waitingImages } from '../application/pending-images';

/** A note being written: its text, and the images waiting to be added with it. */
export interface NoteDraft {
    text: string;
    pending: readonly PendingImages[];
}

export const NO_DRAFT: NoteDraft = { text: '', pending: [] };

/** A draft and what changes it, as a state gives them. */
export type DraftState = readonly [NoteDraft, (change: (draft: NoteDraft) => NoteDraft) => void];

/**
 * A note being written as one text (the Inbox's field, the quick note): `↵` adds it, `⇧↵` breaks
 * the line, a paste into the empty field adds it at once. Images pasted or dropped into the empty
 * field add a note of them at once; with text there, they wait for `↵`. The draft (`state`, held as
 * long as its caller wants it, the field there or not) keeps the text until a note is made of it,
 * and the images until they are added: a failure loses nothing (what failed waits, to try again or
 * leave out); what was typed meanwhile stays.
 */
export function useNoteDraft(state: DraftState, onAdd: AddNote) {
    const port = useNotesPort();
    const [draft] = state;
    const { empty, add, submit, take, drop, setText } = useDraftChanges(state, onAdd);

    return {
        pending: draft.pending,
        /** Whether there is a note to add: text, or images waiting. */
        written: !empty,
        /** Adds the note as `↵` in the field does, from elsewhere (its destination). */
        submit: () => void submit(),
        /** Takes images dropped, as those pasted. */
        take,
        /** Leaves images waiting out of the note. */
        drop,
        /** What the field takes (`NoteField`): its text and its keys. */
        field: {
            text: draft.text,
            onText: setText,
            onKeyDown: (event: KeyboardEvent) => {
                if (event.key !== 'Enter' || event.shiftKey) return;
                event.preventDefault();
                void submit();
            },
            onPaste: (event: ClipboardEvent) => {
                // files copied (a screenshot, a file in the file manager): the backend refuses
                // those that are not images a note takes
                const files = [...event.clipboardData.files];
                const text = event.clipboardData.getData('text/plain');
                if (files.length > 0) take(pastedImages(port, files));
                else if (isUntouched(draft) && text.trim() !== '') void add({ text, pending: [] });
                else return;
                event.preventDefault();
            },
        },
    };
}

/** What changes a draft: its text typed, its images, and the notes made of it (`onAdd`). */
function useDraftChanges([draft, setDraft]: DraftState, onAdd: AddNote) {
    const empty = draft.pending.length === 0 && draft.text.trim() === '';
    const images = waitingImages(setDraft);

    const add = async (note: NoteDraft) => {
        const { note: made, left } = await onAdd(note.text.trimEnd(), note.pending);
        images.sent(note.pending, left);
        setDraft((now) => ({ ...now, text: textLeft(now.text, note.text, made !== undefined) }));
    };
    // once: a second ↵ while the draft is being added adds nothing
    const adding = useRef(false);
    const submit = async () => {
        if (empty || adding.current) return;
        adding.current = true;
        try {
            await add(draft);
        } finally {
            adding.current = false;
        }
    };

    return {
        empty,
        add,
        submit,
        /** Images into the empty field make a note at once; with text, they wait for `↵`. */
        take: (taken: readonly PendingImages[]) => {
            if (empty) void add({ text: '', pending: taken });
            else images.take(taken);
        },
        drop: images.drop,
        setText: (text: string) => setDraft((now) => ({ ...now, text })),
    };
}

/** Whether nothing is in the field, not even blanks: a text pasted there is a note of its own. */
function isUntouched({ text, pending }: NoteDraft): boolean {
    return text === '' && pending.length === 0;
}

/**
 * The field's text, `now`, once `sent` was to make a note: made (`added`), it goes, unless it was
 * changed meanwhile; else it comes back into the empty field.
 */
function textLeft(now: string, sent: string, added: boolean): string {
    if (!added) return now || sent;
    return now === sent ? '' : now;
}
