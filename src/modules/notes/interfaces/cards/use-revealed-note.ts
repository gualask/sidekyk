import { useEffect, useEffectEvent, useState } from 'react';
import type { NotePart } from '../../domain/notes.types';

/** How long what is brought into view stays lit up: its animation's too (`.note-flash`). */
const FLASH_MS = 1200;

/**
 * Brings a note asked for (found in the palette, just added), or a sub-task of one, into view among
 * the cards (`show`), and lights it up for a moment: what is lit up, if anything. `index` is the
 * note's row, -1 when it has none.
 */
export function useRevealedNote({
    reveal,
    index,
    show,
    onRevealed,
}: {
    reveal: NotePart | null;
    index: number;
    show: (index: number, part: NotePart) => void;
    onRevealed: () => void;
}): NotePart | null {
    const [flash, setFlash] = useState<NotePart | null>(null);
    const bringIntoView = useEffectEvent(show);
    useEffect(() => {
        if (!reveal) return;
        if (index >= 0) {
            bringIntoView(index, reveal);
            setFlash(reveal);
        }
        onRevealed();
    }, [reveal, index, onRevealed]);
    useEffect(() => {
        if (!flash) return;
        const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
        return () => window.clearTimeout(timer);
    }, [flash]);
    return flash;
}
