import { type ClipboardEvent, type KeyboardEvent, type RefObject, useRef } from 'react';
import { onNoteFieldKey, useNotesSettings } from '../../application/notes-settings';
import type { PendingImages } from '../../application/pending-images';

/** A note being written: its text, and the images waiting to be added with it. */
export interface NoteDraft {
    text: string;
    pending: readonly PendingImages[];
}

export const NO_DRAFT: NoteDraft = { text: '', pending: [] };

/** A draft and what changes it, as a state gives them. */
export type DraftState = readonly [NoteDraft, (change: (draft: NoteDraft) => NoteDraft) => void];

/**
 * Adds a note, its text then its images: whether a note was made, and the images left out by a
 * step that failed.
 */
export type AddNote = (
    text: string,
    images: readonly PendingImages[],
) => Promise<{ added: boolean; left: PendingImages[] }>;

/** What a field that makes notes is given for images. */
export interface DraftImages {
    onAdd: AddNote;
    /** Files pasted, as images to add. */
    pasted: (files: readonly File[]) => PendingImages[];
    /** Where the column hands the images dropped on it, but on a card. */
    dropInto: RefObject<((images: readonly PendingImages[]) => void) | null>;
}

/**
 * A note being written in a field that makes notes (on top of notes, a note's box): `↵` adds it,
 * `⇧↵` breaks the line, a paste into the empty field adds it at once. Images pasted or dropped
 * into the empty field add a note of them at once; with text there, they wait for `↵`. The draft
 * (`state`, held as long as its caller wants it, the field there or not) keeps the text until a
 * note is made of it, and the images until they are added: a failure loses nothing (what failed
 * waits, to try again or leave out); what was typed meanwhile stays.
 */
export function useNoteDraft(state: DraftState, { onAdd, pasted, dropInto }: DraftImages) {
    const settings = useNotesSettings();
    const [draft] = state;
    const { empty, add, submit, take, setText, dropPending } = useDraftChanges(state, onAdd);
    dropInto.current = take;

    return {
        pending: draft.pending,
        /** Whether there is a note to add: text, or images waiting. */
        written: !empty,
        /** Adds the note as `↵` in the field does, from elsewhere (a note box's destination). */
        submit: () => void submit(),
        setText,
        dropPending,
        /** What the field takes: its text and its keys. */
        field: {
            value: draft.text,
            onChange: (event: { target: HTMLTextAreaElement }) => setText(event.target.value),
            onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
                if (onNoteFieldKey(event, settings)) return;
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {
                    return;
                }
                event.preventDefault();
                void submit();
            },
            onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => {
                // files copied (a screenshot, a file in the file manager): the backend refuses
                // those that are not images a note takes
                const files = [...event.clipboardData.files];
                const text = event.clipboardData.getData('text/plain');
                if (files.length > 0) take(pasted(files));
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

    const add = async (note: NoteDraft) => {
        const { added, left } = await onAdd(note.text.trimEnd(), note.pending);
        release(note.pending.filter((images) => !left.includes(images)));
        setDraft((now) => afterAdding(now, note, added, left));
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
        take: (images: readonly PendingImages[]) => {
            if (empty) void add({ text: '', pending: images });
            else setDraft((now) => ({ ...now, pending: [...now.pending, ...images] }));
        },
        /** Puts a text in the field, as typing would: a suggestion picked. */
        setText: (text: string) => setDraft((now) => ({ ...now, text })),
        /** Leaves images waiting out of the note. */
        dropPending: (images: PendingImages) => {
            release([images]);
            setDraft((now) => ({ ...now, pending: now.pending.filter((p) => p !== images) }));
        },
    };
}

/** Whether nothing is in the field, not even blanks: a text pasted there is a note of its own. */
function isUntouched({ text, pending }: NoteDraft): boolean {
    return text === '' && pending.length === 0;
}

/**
 * The draft `now`, once `note` was sent: a text whose note was made goes, unless it was changed
 * meanwhile, and one whose note was not comes back into the empty field; the images sent go, but
 * those `left` out.
 */
function afterAdding(
    { text, pending }: NoteDraft,
    note: NoteDraft,
    added: boolean,
    left: readonly PendingImages[],
): NoteDraft {
    const typedSince = text === note.text ? '' : text;
    return {
        text: added ? typedSince : text || note.text,
        pending: [...pending.filter((images) => !note.pending.includes(images)), ...left],
    };
}

/** Frees what pending images hold for their previews. */
function release(pending: readonly PendingImages[]) {
    for (const images of pending) {
        for (const url of images.previews) URL.revokeObjectURL(url);
    }
}
