import { type RefObject, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { NoteActions } from '../../application/note-actions/note-actions';
import type { Note, Subtask } from '../../domain/notes.types';
import { SubtaskField } from './SubtaskField';
import type { RowActions } from './SubtaskRow';
import { SubtaskRows } from './SubtaskRows';

/** The sub-tasks of a note there, each change made at once, and the field that adds one. */
export function NoteSubtasks({
    note,
    actions,
    flash,
    field,
    onAdd,
    onOpen,
    onMenuClosed,
    leave,
    onLeft,
}: {
    note: Note;
    actions: NoteActions;
    /** The one lit up for a moment, if any. */
    flash?: string | null;
    /** The field that adds one, for what is around to give it the focus. */
    field: RefObject<HTMLTextAreaElement | null>;
    /** Adds one; whether it was. */
    onAdd: (text: string) => Promise<boolean>;
    /** Opens one in the box. */
    onOpen: (subtask: string) => void;
    /** A row's menu closed. */
    onMenuClosed?: () => void;
    /** As the field's (`SubtaskField`). */
    leave?: () => void;
    onLeft?: () => void;
}) {
    const written = useWritten(onAdd);
    const rows: RowActions<Subtask> = {
        open: ({ id }) => onOpen(id),
        setStatus: (subtask, status) => actions.setSubtaskStatus(note, subtask, status),
        place: (subtask, after) => void actions.placeSubtask(note, subtask, note, after),
        // right below its note, as far as it is
        takeOut: (subtask) => void actions.takeOut(note, subtask, subtask.status, note.id),
        remove: (subtask) => void actions.removeSubtask(note, subtask),
        menuClosed: onMenuClosed,
    };
    return (
        <SubtaskRows subtasks={note.subtasks} actions={rows} flash={flash}>
            <SubtaskField {...written} field={field} leave={leave} onLeft={onLeft} />
        </SubtaskRows>
    );
}

/**
 * What is written in the field, added when told and as the field goes, whatever takes it away: what
 * was written is never lost. One that could not be added comes back, unless another is being
 * written.
 */
function useWritten(add: (text: string) => Promise<boolean>) {
    const [text, setText] = useState('');
    const latest = useRef('');
    const write = (next: string) => {
        latest.current = next;
        setText(next);
    };
    const onAdd = async () => {
        const written = latest.current.trim();
        if (written === '') return;
        write('');
        if (!(await add(written)) && latest.current === '') write(written);
    };
    const end = useEffectEvent(() => void onAdd());
    // before the effects of what is around it end: a note's box, which asks whether it is empty
    useLayoutEffect(() => () => end(), []);
    return { text, onText: write, onAdd: () => void onAdd() };
}
