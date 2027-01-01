import { Menu } from '@base-ui/react/menu';
import { IconChevronDown } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import type { NoteStatus } from '../../domain/notes.types';
import { REVIEW_REASONS, STATUS_NAMES } from '../../domain/status';
import { StatusItems } from '../StatusItems';

/**
 * The status of what a box writes: the column of a note, in Review why it is there, as its tag
 * says, or a sub-task's own. Its menu gives another of `statuses`.
 */
export function StatusButton<S extends NoteStatus>({
    label,
    value,
    statuses,
    onChange,
}: {
    /** What it says to a screen reader, with the status in it. */
    label: 'notes.column' | 'subtasks.status';
    value: S;
    statuses: readonly S[];
    onChange: (status: S) => void;
}) {
    const { t } = useTranslation();
    const name = t(label, { name: t(STATUS_NAMES[value]) });
    return (
        <Menu.Root>
            <Menu.Trigger
                className="btn-ghost-sm min-h-[34px] shrink-0 text-[13px] text-ui-text-secondary"
                title={name}
                aria-label={name}
            >
                {t(REVIEW_REASONS[value] ?? STATUS_NAMES[value])}
                <IconChevronDown size={14} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="start" className="z-50">
                    <Menu.Popup className="menu-popup w-[236px]">
                        <StatusItems value={value} statuses={statuses} onChange={onChange} />
                    </Menu.Popup>
                </Menu.Positioner>
            </Menu.Portal>
        </Menu.Root>
    );
}
