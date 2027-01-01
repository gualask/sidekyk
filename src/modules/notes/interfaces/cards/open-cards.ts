import { sessionValue, useSessionState } from '@/shared/ui/session-state';

/** By note, so that opening one renders its card alone. */
const keyOf = (note: string) => `card-open:${note}`;

/** Whether a card shows its sub-tasks, kept while the app runs, whether it is on screen or not. */
export function useOpenCard(note: string) {
    return useSessionState(keyOf(note), false);
}

/** Has a card show its sub-tasks: one was put into it, or is looked for. */
export function openCard(note: string) {
    sessionValue(keyOf(note), false).set(true);
}
