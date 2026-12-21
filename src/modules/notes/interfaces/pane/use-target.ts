import { useEffect, useEffectEvent } from 'react';
import type { PanelTarget } from '@/shared/panels/panel';
import { type NotesShown, notesShownBy } from '../../domain/targets';

/**
 * A target the app hands the notes, shown (`show`) once `ready`, if it is one for notes; then
 * taken once: the app forgets it, so mounting again never applies it again.
 */
export function useTarget(
    ready: boolean,
    target: PanelTarget | null,
    targetTaken: (target: PanelTarget) => void,
    show: (shown: NotesShown) => void,
) {
    const showTarget = useEffectEvent(show);
    const take = useEffectEvent(targetTaken);
    useEffect(() => {
        if (!ready || !target) return;
        const shown = notesShownBy(target);
        if (shown) showTarget(shown);
        take(target);
    }, [target, ready]);
}
