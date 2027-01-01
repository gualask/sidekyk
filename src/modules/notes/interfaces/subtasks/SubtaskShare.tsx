import { useTranslation } from '@/shared/i18n';
import type { SubtaskStatus } from '../../domain/notes.types';
import { doneCount } from '../../domain/subtasks';
import type { RowSubtask } from './SubtaskRow';

/** The most sub-tasks with a mark each; past them one bar says it for all. */
const MOST_MARKS = 10;

const MARK: Record<SubtaskStatus, string> = {
    todo: 'bg-ui-text-muted/34',
    in_progress: 'bg-ui-accent-text',
    done: 'bg-ui-success',
};

/** How many of a note's sub-tasks are done, in words and as a mark each, in their order. */
export function SubtaskShare({ subtasks }: { subtasks: readonly RowSubtask[] }) {
    const { t } = useTranslation();
    const done = doneCount(subtasks);
    const count = subtasks.length;
    return (
        <>
            <span className="tabular-nums">{t('subtasks.count', { done, count })}</span>
            {count <= MOST_MARKS ? (
                <span className="flex gap-0.5" aria-hidden="true">
                    {subtasks.map(({ id, status }) => (
                        <span key={id} className={`h-1 w-[11px] rounded-[2px] ${MARK[status]}`} />
                    ))}
                </span>
            ) : (
                <span
                    className={`h-1 w-32 overflow-hidden rounded-[2px] ${MARK.todo}`}
                    aria-hidden="true"
                >
                    <span
                        className={`block h-full ${MARK.done}`}
                        style={{ width: `${(done / count) * 100}%` }}
                    />
                </span>
            )}
        </>
    );
}
