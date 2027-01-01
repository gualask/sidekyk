import { useRef } from 'react';

/** What is on its way into a note: an image, a sub-task. */
export interface Coming {
    any: () => boolean;
    /** Counts it until it is there, or could not be. */
    bring: <T>(what: Promise<T>) => Promise<T>;
}

/** Tells a box closed at once that the note it leaves is not as empty as it still looks. */
export function useComing(): Coming {
    const count = useRef(0);
    return {
        any: () => count.current > 0,
        bring: async (what) => {
            count.current += 1;
            try {
                return await what;
            } finally {
                count.current -= 1;
            }
        },
    };
}
