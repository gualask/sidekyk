import { Menu } from '@base-ui/react/menu';
import { IconDots, IconTrash } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import type { NoteList } from '../../domain/notes.types';
import { CHIP, CHIP_LOOK, CHIP_OPEN } from './chip-style';

/** A list: its name and its open notes counted; the open one with its ⋯. */
export function ListChip({
    list,
    open,
    count,
    onOpen,
    onRename,
    onMove,
    onDelete,
}: {
    list: NoteList;
    /** The list is the one open. */
    open: boolean;
    count: number;
    onOpen: () => void;
    onRename: () => void;
    onMove: () => void;
    /** Deletes it with its notes; null for the last list, which stays. */
    onDelete: (() => void) | null;
}) {
    const { t } = useTranslation();
    return (
        <div
            data-open={open ? '' : undefined}
            className={`${CHIP} ${open ? CHIP_OPEN : CHIP_LOOK}`}
        >
            <button
                type="button"
                className={`flex h-full min-w-0 items-center gap-1.5 rounded-md pl-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted ${
                    open ? 'pr-1' : 'pr-2.5'
                }`}
                title={t('notes.renameHint')}
                aria-current={open ? 'true' : undefined}
                onClick={onOpen}
                onDoubleClick={onRename}
            >
                <span className="max-w-60 truncate">{list.name}</span>
                {count > 0 ? <span className="font-normal opacity-70">{count}</span> : null}
            </button>
            {open ? (
                <ListMenu list={list} onRename={onRename} onMove={onMove} onDelete={onDelete} />
            ) : null}
        </div>
    );
}

/**
 * The open list's ⋯: rename (a double click too), and while it is not the last, move it to another
 * project or delete it with its notes.
 */
function ListMenu({
    list,
    onRename,
    onMove,
    onDelete,
}: {
    list: NoteList;
    onRename: () => void;
    onMove: () => void;
    onDelete: (() => void) | null;
}) {
    const { t } = useTranslation();
    return (
        <Menu.Root>
            <Menu.Trigger
                className="mr-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-[5px] outline-none hover:bg-ui-accent-soft-hover focus-visible:ring-2 focus-visible:ring-ui-accent-muted data-popup-open:bg-ui-accent-soft-hover"
                title={t('common.more')}
                aria-label={t('notes.moreForList', { list: list.name })}
            >
                <IconDots size={14} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="start">
                    <Menu.Popup className="menu-popup w-[200px]">
                        <Menu.Item className="menu-item" onClick={onRename}>
                            {t('notes.renameList')}
                        </Menu.Item>
                        {onDelete ? (
                            <>
                                <Menu.Item className="menu-item" onClick={onMove}>
                                    {t('notes.moveListTo')}
                                </Menu.Item>
                                <Menu.Separator className="mx-1.5 my-1 h-px bg-ui-border" />
                                <Menu.Item className="menu-item danger" onClick={onDelete}>
                                    <IconTrash size={14} />
                                    {t('notes.deleteList')}
                                </Menu.Item>
                            </>
                        ) : null}
                    </Menu.Popup>
                </Menu.Positioner>
            </Menu.Portal>
        </Menu.Root>
    );
}
