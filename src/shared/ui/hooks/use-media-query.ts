import { useCallback, useSyncExternalStore } from 'react';

/** Whether a media query matches, kept as the window changes: the query's own event, no timer. */
export function useMediaQuery(query: string): boolean {
    const subscribe = useCallback(
        (changed: () => void) => {
            const list = window.matchMedia(query);
            list.addEventListener('change', changed);
            return () => list.removeEventListener('change', changed);
        },
        [query],
    );
    return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
