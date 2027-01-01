import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { useTranslation } from '@/shared/i18n';
import { afterAt } from '../../domain/notes';
import { type RowActions, type RowSubtask, SubtaskRow } from './SubtaskRow';
import { subtaskTitle } from './subtask-attributes';

/**
 * The sub-tasks of a note, a row each in the user's order, then the field that adds one
 * (`children`): on its card and in its box.
 */
export function SubtaskRows<T extends RowSubtask>({
    subtasks,
    actions,
    flash = null,
    children,
}: {
    subtasks: readonly T[];
    actions: RowActions<T>;
    /** The one lit up for a moment: just brought into view. */
    flash?: string | null;
    children: ReactNode;
}) {
    const { t } = useTranslation();
    const { rows, onFocus, onBlur } = useRowFocus(subtasks);
    return (
        <div ref={rows} onBlur={onBlur}>
            <ul aria-label={t('subtasks.subtasks')} className="empty:hidden">
                {subtasks.map((subtask, index) => (
                    <SubtaskRow
                        key={subtask.id}
                        subtask={subtask}
                        actions={actions}
                        flash={subtask.id === flash}
                        onFocus={() => onFocus(subtask.id)}
                        onMove={(by) => {
                            const after = afterAt(subtasks, subtask.id, index + by);
                            if (after !== undefined) actions.place(subtask, after);
                        }}
                    />
                ))}
            </ul>
            {children}
        </div>
    );
}

/**
 * Keeps the focus among the rows as they come, go and move: one that goes with the focus in it, or
 * in its menu, leaves it to the row that takes its place, or to the field; what has it stays in
 * view.
 */
function useRowFocus(subtasks: readonly RowSubtask[]) {
    const rows = useRef<HTMLDivElement>(null);
    const focused = useRef<string | null>(null);
    const before = useRef(subtasks);
    useLayoutEffect(() => {
        const was = before.current;
        before.current = subtasks;
        if (sameRows(was, subtasks)) return;
        const at = was.findIndex(({ id }) => id === focused.current);
        if (at >= 0 && document.activeElement === document.body) {
            const next = subtasks[Math.min(at, subtasks.length - 1)];
            const field = rows.current?.querySelector('textarea');
            (next ? subtaskTitle(rows.current, next.id) : field)?.focus();
        }
        const { activeElement } = document;
        if (rows.current?.contains(activeElement)) {
            activeElement?.parentElement?.scrollIntoView({ block: 'nearest' });
        }
    }, [subtasks]);
    return {
        rows,
        /** A row has the focus, in its menu too, which is elsewhere in the page. */
        onFocus: (id: string) => {
            focused.current = id;
        },
        onBlur: () => {
            focused.current = null;
        },
    };
}

/** Whether two lists have the same rows in the same order. */
function sameRows(some: readonly RowSubtask[], others: readonly RowSubtask[]): boolean {
    return some.length === others.length && some.every(({ id }, index) => id === others[index].id);
}
