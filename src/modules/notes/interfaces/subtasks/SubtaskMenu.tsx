import { Menu } from '@base-ui/react/menu';
import { IconDots, IconTrash } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import { MenuSlot } from '@/shared/ui/MenuSlot';
import type { SubtaskStatus } from '../../domain/notes.types';
import { SUBTASK_STATUSES } from '../../domain/subtasks';
import { StatusItems } from '../StatusItems';

/** A sub-task's ⋯: its status, then make it a note, delete it. */
export function SubtaskMenu({
    status,
    onStatus,
    onTakeOut,
    onRemove,
    onClosed,
}: {
    status: SubtaskStatus;
    onStatus: (status: SubtaskStatus) => void;
    /** Null where its note is not there yet. */
    onTakeOut: (() => void) | null;
    onRemove: () => void;
    onClosed?: () => void;
}) {
    const { t } = useTranslation();
    return (
        <Menu.Root
            onOpenChangeComplete={(open) => {
                if (!open) onClosed?.();
            }}
        >
            <Menu.Trigger
                className="btn-icon mt-0.5 h-[22px] w-[22px] shrink-0 opacity-0 group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 data-popup-open:bg-ui-surface-hover data-popup-open:text-ui-text data-popup-open:opacity-100"
                title={t('common.more')}
                aria-label={t('subtasks.more')}
            >
                <IconDots size={14} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="end" className="z-50">
                    <Menu.Popup className="menu-popup w-52">
                        <StatusItems
                            value={status}
                            statuses={SUBTASK_STATUSES}
                            onChange={onStatus}
                        />
                        <Menu.Separator className="menu-separator" />
                        {onTakeOut ? (
                            <Menu.Item className="menu-item" onClick={onTakeOut}>
                                <MenuSlot />
                                {t('subtasks.toNote')}
                            </Menu.Item>
                        ) : null}
                        <Menu.Item className="menu-item danger" onClick={onRemove}>
                            <MenuSlot>
                                <IconTrash size={14} />
                            </MenuSlot>
                            {t('notes.delete')}
                        </Menu.Item>
                    </Menu.Popup>
                </Menu.Positioner>
            </Menu.Portal>
        </Menu.Root>
    );
}
