import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef } from 'react';

/** The row selected in a list. */
interface SelectedRow {
    /** What names it, the same as it moves in the list; null for none. */
    key: string | null;
    /** Where it is; -1 while the list has no row for it. */
    index: number;
}

const NONE_SELECTED: SelectedRow = { key: null, index: -1 };

/**
 * A list of rows of known heights, of which only those on screen render: the element of
 * `scrollRef` scrolls, `VirtualItems` (its own file) lays the rows out inside it. The row
 * `selected` comes into view as it is picked, since the keyboard can move the selection out of
 * it, and stays there as rows come and go around it, unless the user scrolled away from it.
 */
export function useVirtualRows<E extends HTMLElement>({
    count,
    size,
    padding,
    selected: { key, index } = NONE_SELECTED,
}: {
    count: number;
    size: (index: number) => number;
    padding: number;
    selected?: SelectedRow;
}) {
    const scrollRef = useRef<E>(null);
    // whether the row selected is kept in view: from when it is picked until it is scrolled away
    const followed = useRef(true);
    const virtualizer = useVirtualizer({
        count,
        getScrollElement: () => scrollRef.current,
        estimateSize: size,
        paddingStart: padding,
        paddingEnd: padding,
        overscan: 10,
        onChange: ({ range }, scrolling) => {
            if (!scrolling || !range) return;
            followed.current = range.startIndex <= index && index <= range.endIndex;
        },
    });
    const picked = useRef(key);
    useEffect(() => {
        if (picked.current !== key) {
            picked.current = key;
            followed.current = true;
        }
        if (index >= 0 && followed.current) virtualizer.scrollToIndex(index, { align: 'auto' });
    }, [key, index, virtualizer]);
    return { scrollRef, virtualizer };
}
