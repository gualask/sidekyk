import { useEffect, useEffectEvent, useRef } from 'react';

/** How long typing pauses before the text is saved. */
const SAVE_DELAY_MS = 500;

/**
 * Saves the text of a part of a note, given to what it returns as it is typed: once typing pauses,
 * and at once as the part goes from its box, whatever takes it away (its own keys, another part,
 * another note or project shown). Emptied by then with nothing else in it, the part goes
 * (`onEmptied`), and Undo brings it back with the text last saved.
 */
export function useTextSaving({
    text,
    isBare,
    onSave,
    onEmptied,
}: {
    /** As stored. */
    text: string;
    /** Whether the part has nothing but its text. */
    isBare: () => boolean;
    /** Saves the text; whether it was saved. */
    onSave: (text: string) => Promise<boolean>;
    onEmptied: () => void;
}): (text: string) => void {
    const timer = useRef<number | undefined>(undefined);
    const saved = useRef(text);
    const latest = useRef(text);

    const isEmpty = () => latest.current.trim() === '' && isBare();
    /**
     * Marked saved at once, so typing does not send it twice; a failure takes the mark back, unless
     * a later text was sent meanwhile, so that the end tries again.
     */
    const save = () => {
        const text = latest.current;
        const before = saved.current;
        if (text === before || isEmpty()) return;
        saved.current = text;
        void onSave(text).then((stored) => {
            if (!stored && saved.current === text) saved.current = before;
        });
    };
    const end = useEffectEvent(() => {
        window.clearTimeout(timer.current);
        if (isEmpty()) onEmptied();
        else save();
    });
    useEffect(() => () => end(), []);

    return (text) => {
        latest.current = text;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(save, SAVE_DELAY_MS);
    };
}
