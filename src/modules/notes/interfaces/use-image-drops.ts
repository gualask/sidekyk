import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { type ImageDrop, useNotesPort } from '../application/notes.port';
import { droppedImages, type PendingImages } from '../application/pending-images';
import { CARD_ATTRIBUTE } from './cards/card-attributes';

/** Where files are over what takes them: on a note's card, or on none (null). */
interface DropPlace {
    card: string | null;
}

/** What a point of the page is to `root`: outside it (null), a card in it, or the rest of it. */
function placeAt(root: HTMLElement | null, x: number, y: number): DropPlace | null {
    const element = document.elementFromPoint(x, y);
    if (!root || !element || !root.contains(element)) return null;
    const card = element.closest(`[${CARD_ATTRIBUTE}]`)?.getAttribute(CARD_ATTRIBUTE);
    return { card: card ?? null };
}

/**
 * Files dragged over `root`: where they are, for it to be lit up, and what they are given to on
 * drop (`onDrop`). Each `root` follows the window's drags and takes only those over itself.
 */
export function useImageDrops(
    root: RefObject<HTMLElement | null>,
    onDrop: (images: PendingImages, card: string | null) => void,
): DropPlace | null {
    const port = useNotesPort();
    const [over, setOver] = useState<DropPlace | null>(null);
    const dragged = useEffectEvent((drop: ImageDrop) => {
        const place = drop.kind === 'leave' ? null : placeAt(root.current, drop.x, drop.y);
        setOver((was) => {
            const now = drop.kind === 'over' ? place : null;
            // the same place again renders nothing
            return was && now && was.card === now.card ? was : now;
        });
        if (drop.kind !== 'drop' || !place) return;
        onDrop(droppedImages(drop), place.card);
    });
    useEffect(() => port.onImageDrop((drop) => dragged(drop)), [port]);
    return over;
}
