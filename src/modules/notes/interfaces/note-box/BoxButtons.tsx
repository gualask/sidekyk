import { IconChevronLeft } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import { keysLabel } from '@/shared/platform/keys';
import { noteName } from '../../domain/notes';

/** Over a sub-task open in a box: its note's title, which goes to the note. */
export function NoteAbove({ text, onOpen }: { text: string; onOpen: () => void }) {
    const i18n = useTranslation();
    return (
        <button
            type="button"
            className="-mt-1 mb-1 -ml-1 flex max-w-full shrink-0 items-center gap-1 self-start rounded-md py-0.5 pr-1.5 text-xs text-ui-text-muted hover:text-ui-text focus-visible:ring-2 focus-visible:ring-ui-accent-muted focus-visible:outline-none"
            title={i18n.t('subtasks.backToNote')}
            onClick={onOpen}
        >
            <IconChevronLeft size={13} className="shrink-0" />
            <span className="truncate">{noteName(text, i18n)}</span>
        </button>
    );
}

/**
 * At the end of a box's foot: what `Esc` does, close it or go back to the note under it (`back`).
 */
export function LeaveButton({ back, onLeave }: { back: boolean; onLeave: () => void }) {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            className="btn-ghost-sm ml-auto min-h-[34px] text-[13px]"
            onClick={onLeave}
        >
            {t(back ? 'common.back' : 'common.close')}
            <span className="opacity-72">{keysLabel('Escape')}</span>
        </button>
    );
}
