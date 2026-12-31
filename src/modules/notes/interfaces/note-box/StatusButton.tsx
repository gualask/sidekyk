import { Menu } from '@base-ui/react/menu';
import { IconChevronDown } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import type { NoteStatus } from '../../domain/notes.types';
import { REVIEW_REASONS, STATUS_NAMES } from '../../domain/status';
import { StatusItems } from '../StatusItems';

/**
 * The column of the note a box writes, in Review why it is there, as its tag says; its menu gives
 * another of `statuses`.
 */
export function StatusButton({
    value,
    statuses,
    onChange,
}: {
    value: NoteStatus;
    statuses: readonly NoteStatus[];
    onChange: (status: NoteStatus) => void;
}) {
    const { t } = useTranslation();
    const label = t('notes.column', { name: t(STATUS_NAMES[value]) });
    return (
        <Menu.Root>
            <Menu.Trigger
                className="btn-ghost-sm min-h-[34px] shrink-0 text-[13px] text-ui-text-secondary"
                title={label}
                aria-label={label}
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
