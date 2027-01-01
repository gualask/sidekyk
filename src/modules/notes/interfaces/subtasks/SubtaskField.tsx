import { IconPlus } from '@tabler/icons-react';
import type { KeyboardEvent, RefObject } from 'react';
import { useTranslation } from '@/shared/i18n';
import { hasModifier } from '@/shared/platform/shortcut';
import { NoteField } from '../NoteField';

/**
 * The last row of some sub-tasks, which adds one: `↵` adds what is written and stays for the next,
 * as leaving it does. One text, as a note's: `⇧↵` breaks the line, and of several lines pasted the
 * first is the title. `Esc`, or `↵` on nothing, takes the focus elsewhere (`leave`).
 */
export function SubtaskField({
    field,
    text,
    onText,
    onAdd,
    leave = null,
    onLeft,
}: {
    field: RefObject<HTMLTextAreaElement | null>;
    text: string;
    onText: (text: string) => void;
    /** Adds what is written, if anything. */
    onAdd: () => void;
    /** Null where the focus stays: `Esc` is then for what is around it. */
    leave?: (() => void) | null;
    /** The focus left it with nothing in it. */
    onLeft?: () => void;
}) {
    const { t } = useTranslation();
    const label = t('subtasks.add');
    const empty = text.trim() === '';
    const keyed = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        const leaves = leave !== null && event.key === 'Escape';
        const adds = event.key === 'Enter' && !event.shiftKey && !hasModifier(event);
        if (!leaves && !adds) return;
        event.preventDefault();
        if (leaves) event.stopPropagation();
        if (adds && !empty) onAdd();
        else leave?.();
    };
    return (
        <div className="flex scroll-mb-8 items-start">
            <span
                className="-ml-0.5 grid h-[26px] w-[18px] shrink-0 place-items-center text-ui-text-muted"
                aria-hidden="true"
            >
                <IconPlus size={13} />
            </span>
            <NoteField
                field={field}
                text={text}
                onText={onText}
                lines="wrap"
                fitted
                placeholder={label}
                aria-label={label}
                className="ml-1.5 block min-w-0 flex-1 cursor-text overflow-hidden bg-transparent py-[3.5px] leading-[19px] text-ui-text select-text"
                onKeyDown={keyed}
                // given by a menu, it does not come into view by itself
                onFocus={({ currentTarget }) =>
                    currentTarget.parentElement?.scrollIntoView({ block: 'nearest' })
                }
                onBlur={() => {
                    if (empty) onLeft?.();
                    else onAdd();
                }}
            />
        </div>
    );
}
