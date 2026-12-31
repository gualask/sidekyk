import { useEffect, useEffectEvent, useState } from 'react';

/** How long a note brought into view stays lit up: its animation's too (`.note-flash`). */
const FLASH_MS = 1200;

/**
 * Brings a note asked for (found in the palette, just added) into view among the cards (`show`),
 * and lights it up for a moment: the note lit up, if any. `index` is its row, -1 when it has none.
 */
export function useRevealedNote({
    reveal,
    index,
    show,
    onRevealed,
}: {
    reveal: string | null;
    index: number;
    show: (index: number) => void;
    onRevealed: () => void;
}): string | null {
    const [flash, setFlash] = useState<string | null>(null);
    const bringIntoView = useEffectEvent(show);
    useEffect(() => {
        if (!reveal) return;
        if (index >= 0) {
            bringIntoView(index);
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
