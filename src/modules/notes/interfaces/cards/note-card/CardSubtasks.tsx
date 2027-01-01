import { IconChevronDown } from '@tabler/icons-react';
import type { ComponentProps } from 'react';
import { useTranslation } from '@/shared/i18n';
import { doneCount } from '../../../domain/subtasks';
import { NoteSubtasks } from '../../subtasks/NoteSubtasks';
import { SubtaskShare } from '../../subtasks/SubtaskShare';

/**
 * A card's sub-tasks: how many are done, a button that opens their rows in place and folds them. A
 * card without any has the field alone, while the first is being written.
 */
export function CardSubtasks({
    open,
    onToggle,
    ...rows
}: {
    open: boolean;
    onToggle: () => void;
} & ComponentProps<typeof NoteSubtasks>) {
    const { t } = useTranslation();
    const { subtasks } = rows.note;
    const share = { done: doneCount(subtasks), count: subtasks.length };
    return (
        <>
            {subtasks.length > 0 ? (
                <button
                    type="button"
                    className="-ml-1 mt-1 flex h-5 items-center gap-1.5 rounded-md px-1 text-[11.5px] text-ui-text-muted hover:text-ui-text focus-visible:ring-2 focus-visible:ring-ui-accent-muted focus-visible:outline-none"
                    aria-expanded={open}
                    aria-label={t('subtasks.doneOf', share)}
                    onClick={onToggle}
                >
                    <IconChevronDown
                        size={12}
                        className={`transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`}
                    />
                    <SubtaskShare subtasks={subtasks} />
                </button>
            ) : null}
            {open ? (
                <div className="mt-0.5 pl-0.5 text-[12.5px]">
                    <NoteSubtasks {...rows} />
                </div>
            ) : null}
        </>
    );
}
