import type { KeyboardEvent } from 'react';
import { useTranslation } from '@/shared/i18n';
import { noteTitle } from '../../domain/notes';
import type { Subtask, SubtaskStatus } from '../../domain/notes.types';
import { placesDown } from '../places-down';
import { StatusDot } from './StatusDot';
import { SubtaskMenu } from './SubtaskMenu';
import { SUBTASK_ATTRIBUTE, TITLE_ATTRIBUTE } from './subtask-attributes';

/** A sub-task as its row shows it: of a note there, or of one being written. */
export type RowSubtask = Pick<Subtask, 'id' | 'text' | 'status'>;

/** What the rows do with a sub-task. */
export interface RowActions<T extends RowSubtask> {
    /** Shows it whole, to change it. */
    open: (subtask: T) => void;
    setStatus: (subtask: T, status: SubtaskStatus) => void;
    /** Puts it right after another of them, or on top (null). */
    place: (subtask: T, after: string | null) => void;
    /** Makes it a note; null where its own is not there yet. */
    takeOut: ((subtask: T) => void) | null;
    remove: (subtask: T) => void;
    /** The menu of one closed. */
    menuClosed?: () => void;
}

const TITLE: Record<SubtaskStatus, string> = {
    todo: 'text-ui-text-dim',
    in_progress: 'font-medium text-ui-text',
    done: 'text-ui-text-muted',
};

/** What joins a row's dot to the next one's, or to the field's plus. */
const JOINED =
    "before:absolute before:top-5 before:-bottom-1.5 before:left-[6.25px] before:w-[1.5px] before:bg-ui-border-hover before:content-['']";

/**
 * One sub-task: its dot, which gives it Done, or To do once done; its title, plain text, which
 * opens it; its ⋯, under the pointer or the focus. With the focus in it, `⌥↑` and `⌥↓` move it
 * (`onMove`).
 */
export function SubtaskRow<T extends RowSubtask>({
    subtask,
    actions,
    flash,
    onFocus,
    onMove,
}: {
    subtask: T;
    actions: RowActions<T>;
    /** Lit up for a moment: just brought into view. */
    flash: boolean;
    /** It has the focus, or its menu does. */
    onFocus: () => void;
    /** Moves it so many places down. */
    onMove: (by: number) => void;
}) {
    const { t } = useTranslation();
    const { id, text, status } = subtask;
    const { takeOut } = actions;
    const next = status === 'done' ? 'todo' : 'done';
    const label = t(next === 'done' ? 'subtasks.markDone' : 'subtasks.markTodo');
    const moveByKey = (event: KeyboardEvent) => {
        const by = placesDown(event);
        if (by === 0) return;
        event.preventDefault();
        event.stopPropagation();
        onMove(by);
    };
    return (
        <li
            {...{ [SUBTASK_ATTRIBUTE]: id }}
            className={`group/row relative flex items-start gap-1 ${JOINED} ${flash ? 'note-flash rounded-md' : ''}`}
            onFocus={onFocus}
            // before its ⋯, which an arrow opens
            onKeyDownCapture={moveByKey}
        >
            <button
                type="button"
                className="group/dot -ml-1 flex h-[26px] w-[22px] shrink-0 items-center rounded pl-1 focus-visible:ring-2 focus-visible:ring-ui-accent-muted focus-visible:outline-none"
                title={label}
                aria-label={label}
                onClick={() => actions.setStatus(subtask, next)}
            >
                <StatusDot status={status} />
            </button>
            <button
                type="button"
                {...{ [TITLE_ATTRIBUTE]: '' }}
                className={`min-w-0 flex-1 cursor-[inherit] rounded py-[3.5px] text-left leading-[19px] break-words hover:text-ui-text focus-visible:ring-2 focus-visible:ring-ui-accent-muted focus-visible:outline-none ${TITLE[status]}`}
                onClick={() => actions.open(subtask)}
            >
                {noteTitle(text) || (
                    <span className="text-ui-text-muted">{t('notes.addTitle')}</span>
                )}
            </button>
            <SubtaskMenu
                status={status}
                onStatus={(given) => actions.setStatus(subtask, given)}
                onTakeOut={takeOut ? () => takeOut(subtask) : null}
                onRemove={() => actions.remove(subtask)}
                onClosed={actions.menuClosed}
            />
        </li>
    );
}
