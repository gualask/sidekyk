import { useEffect, useRef, useState } from 'react';
import type { MoveState } from '../../domain/destination';
import type { Destination } from './use-destination';

/**
 * A choice of the destination, while its field has the focus (`start`, `end`); `restore` puts back
 * the destination as it was when it took it (`Esc`). Ended with none chosen, it goes back as it was
 * too. Closing the view (`open` false) ends a choice in progress: a field hidden with the focus may
 * never say it lost it (a shortcut closes the view from anywhere).
 */
export function useChoice(open: boolean, { state, setState }: Destination) {
    const [choosing, setChoosing] = useState(false);
    // the destination as the last choice found it; null before any
    const before = useRef<MoveState | null>(null);
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (!open) setChoosing(false);
    }
    useEffect(() => {
        if (!choosing && state.kind === 'typing' && before.current) setState(before.current);
    }, [choosing, state, setState]);
    return {
        choosing,
        start: () => {
            before.current = state;
            setChoosing(true);
        },
        end: () => setChoosing(false),
        restore: () => {
            if (before.current) setState(before.current);
        },
    };
}

export type Choice = ReturnType<typeof useChoice>;
