import { useEffect, useEffectEvent, useRef } from 'react';
import type { NoteActions } from '../../application/note-actions/note-actions';
import type { Note } from '../../domain/notes.types';

/** How long typing pauses before the text is saved. */
const SAVE_DELAY_MS = 500;

/**
 * Saves a note's text, given to what it returns as it is typed: once typing pauses, and at once as
 * its box goes, whatever closes it (its own keys, another note or project shown). Emptied by then,
 * the note goes, unless images are left: the toast brings it back with the text last saved.
 */
export function useTextSaving(actions: NoteActions, note: Note): (text: string) => void {
    const timer = useRef<number | undefined>(undefined);
    const saved = useRef(note.text);
    const latest = useRef(note.text);

    const isEmpty = () => latest.current.trim() === '' && note.images.length === 0;
    /**
     * Marked saved at once, so typing does not send it twice; a failure takes the mark back, unless
     * a later text was sent meanwhile, so that the end tries again.
     */
    const save = () => {
        const text = latest.current;
        const before = saved.current;
        if (text === before || isEmpty()) return;
        saved.current = text;
        void actions.setText(note.id, text).then((stored) => {
            if (!stored && saved.current === text) saved.current = before;
        });
    };
    const end = useEffectEvent(() => {
        window.clearTimeout(timer.current);
        if (isEmpty()) void actions.remove(note);
        else save();
    });
    useEffect(() => () => end(), []);

    return (text) => {
        latest.current = text;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(save, SAVE_DELAY_MS);
    };
}
