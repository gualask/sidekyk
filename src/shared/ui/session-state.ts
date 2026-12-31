import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

/** By key: what shows of a folder or a book, for the session. */
const values = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();

function subscribeTo(key: string, listener: () => void): () => void {
    let set = listeners.get(key);
    if (!set) {
        set = new Set();
        listeners.set(key, set);
    }
    set.add(listener);
    return () => set.delete(listener);
}

/**
 * What `useSessionState` keeps under a key, read and set out of a render: for what is told from
 * outside the page, as a capture taken.
 */
export function sessionValue<T>(key: string, initial: T) {
    const read = (): T => (values.has(key) ? (values.get(key) as T) : initial);
    const set = (next: T | ((current: T) => T)) => {
        values.set(key, next instanceof Function ? next(read()) : next);
        for (const listener of listeners.get(key) ?? []) listener();
    };
    return { read, set };
}

/**
 * State kept for the session, not on disk, under a key naming what it is and the folder or the book
 * it is of. Every component on the same key sees the same value as soon as one sets it, as the
 * Files panel and the palette do with the file shown; switching project or zooming mounts a panel
 * again, and it comes back as it was left.
 */
export function useSessionState<T>(key: string, initial: T) {
    // until something is set under the key, its value is what the first mount started with
    const [fallback] = useState(initial);
    const { read, set } = useMemo(() => sessionValue(key, fallback), [key, fallback]);
    const value = useSyncExternalStore(
        useCallback((listener: () => void) => subscribeTo(key, listener), [key]),
        read,
    );
    return [value, set] as const;
}
