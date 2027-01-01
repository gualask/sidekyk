import { useState } from 'react';

/** What a note's box shows: the note, or one of its sub-tasks. */
type Shown =
    | {
          kind: 'note';
          /** The sub-task just left, if any. */
          left: string | null;
      }
    | {
          kind: 'subtask';
          id: string;
          /** It was opened from the note's box, and leaving it goes back there. */
          fromNote: boolean;
      };

/**
 * Which part of a note its box shows, starting `from` one of its sub-tasks or from the note itself
 * (null). A sub-task gone meanwhile leaves the note. Leaving goes back to where a part was opened
 * from: the note's box, or what is under it (`onClose`).
 */
export function useShownPart<T extends { id: string }>(
    subtasks: readonly T[],
    from: string | null,
    onClose: () => void,
) {
    const [shown, setShown] = useState<Shown>(
        from === null
            ? { kind: 'note', left: null }
            : { kind: 'subtask', id: from, fromNote: false },
    );
    const id = shown.kind === 'subtask' ? shown.id : null;
    const subtask = subtasks.find((each) => each.id === id) ?? null;
    const back = subtask !== null && shown.kind === 'subtask' && shown.fromNote;
    const toNote = () => setShown({ kind: 'note', left: id });
    return {
        /** The sub-task shown; null for the note. */
        subtask,
        /** Whether leaving goes back to the note's box. */
        back,
        /** The sub-task the note was gone back to from: its row takes the focus. */
        left: shown.kind === 'note' ? shown.left : null,
        open: (subtask: string) => setShown({ kind: 'subtask', id: subtask, fromNote: true }),
        toNote,
        leave: back ? toNote : onClose,
    };
}
