import { Menu } from '@base-ui/react/menu';
import { IconCheck, IconChevronDown } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import type { ProjectNotes } from '../../domain/notes.types';
import { CHIP, CHIP_LOOK } from './chip-style';

/**
 * Every list, while the row hides some: the open one checked, each with its open notes counted.
 * As VS Code's list of the open editors beside its tabs.
 */
export function AllLists({
    notes,
    counts,
    onOpen,
}: {
    notes: ProjectNotes;
    counts: ReadonlyMap<string, number>;
    onOpen: (list: string) => void;
}) {
    const { t } = useTranslation();
    return (
        <Menu.Root>
            <Menu.Trigger
                className={`${CHIP} ${CHIP_LOOK} w-7 justify-center outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted data-popup-open:text-ui-text-secondary`}
                title={t('notes.allLists')}
                aria-label={t('notes.allLists')}
            >
                <IconChevronDown size={14} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="end">
                    <Menu.Popup className="menu-popup max-h-[var(--available-height)] w-64 overflow-auto overscroll-contain">
                        <Menu.RadioGroup value={notes.openList} onValueChange={onOpen}>
                            {notes.lists.map((list) => {
                                const count = counts.get(list.id) ?? 0;
                                return (
                                    <Menu.RadioItem
                                        key={list.id}
                                        value={list.id}
                                        closeOnClick
                                        className="menu-item"
                                    >
                                        <span className="flex w-3.5 shrink-0 justify-center">
                                            <Menu.RadioItemIndicator>
                                                <IconCheck size={14} />
                                            </Menu.RadioItemIndicator>
                                        </span>
                                        <span className="min-w-0 flex-1 truncate">{list.name}</span>
                                        {count > 0 ? (
                                            <span className="text-ui-text-muted">{count}</span>
                                        ) : null}
                                    </Menu.RadioItem>
                                );
                            })}
                        </Menu.RadioGroup>
                    </Menu.Popup>
                </Menu.Positioner>
            </Menu.Portal>
        </Menu.Root>
    );
}
