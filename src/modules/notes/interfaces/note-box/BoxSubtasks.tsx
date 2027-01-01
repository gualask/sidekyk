import type { ReactNode } from 'react';
import type { RowSubtask } from '../subtasks/SubtaskRow';
import { SubtaskShare } from '../subtasks/SubtaskShare';

/**
 * The sub-tasks of the note a box writes: how many are done, if any, then their rows and the field
 * that adds one (`children`), which scroll. The fields give up their room before they do.
 */
export function BoxSubtasks({
    subtasks,
    children,
}: {
    subtasks: readonly RowSubtask[];
    children: ReactNode;
}) {
    return (
        <div className="mt-1.5 flex max-h-[40vh] min-h-[26px] flex-col">
            {subtasks.length > 0 ? (
                <p className="flex h-5 shrink-0 items-center gap-1.5 text-[11.5px] text-ui-text-muted">
                    <SubtaskShare subtasks={subtasks} />
                </p>
            ) : null}
            {/* a little wider than the rows: the rings of the focus are not cut */}
            <div className="-mx-1 min-h-0 overflow-y-auto px-1 text-[13.5px]">{children}</div>
        </div>
    );
}
