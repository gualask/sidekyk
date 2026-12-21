import { Menu } from '@base-ui/react/menu';
import { IconDots, IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { InlineField } from '@/shared/ui/InlineField';
import type { NoteActions } from '../../application/note-actions/note-actions';
import { openCounts } from '../../domain/notes';
import type { NoteList, ProjectNotes } from '../../domain/notes.types';

/** The longest list name, as the backend keeps it (`MAX_LIST_NAME` in `book/lists.rs`). */
const MAX_LIST_NAME = 200;

/** A chip's frame: the open list's accented. */
const CHIP = 'flex h-7 min-w-0 items-center rounded-md text-[13px]';
const CHIP_LOOK = 'bg-ui-surface-hover text-ui-text-muted hover:text-ui-text-secondary';
const CHIP_OPEN = 'bg-ui-accent-soft font-semibold text-ui-accent-on-soft';

/**
 * A project's lists as chips under the notes' header, each with its open notes counted, wrapping
 * onto more lines when many: a click opens one, a double click renames it in place, the open one's
 * ⋯ also moves it to another project or deletes it with its notes (the last list only renames).
 * `+` last names a new list in place, which opens for its first note.
 */
export function ListChips({
    notes,
    actions,
    onOpen,
    onMove,
}: {
    notes: ProjectNotes;
    actions: NoteActions;
    /** A list was opened, or made (`write`: its field takes the focus, for its first note). */
    onOpen: (list: string, write: boolean) => void;
    /** Opens the Move dialog for a list. */
    onMove: (list: NoteList) => void;
}) {
    // 'new', or the id of the list being renamed
    const [naming, setNaming] = useState<string | null>(null);
    const counts = openCounts(notes.notes);
    const { t } = useTranslation();
    /** A list named: made, then opened for its first note. */
    const add = (name: string | null) => {
        setNaming(null);
        if (!name) return;
        void actions.addList(name).then((list) => {
            if (list) onOpen(list.id, true);
        });
    };

    return (
        <nav className="flex flex-wrap gap-1.5 px-4 pb-1" aria-label={t('notes.lists')}>
            {notes.lists.map((list) =>
                naming === list.id ? (
                    <NameField
                        key={list.id}
                        initial={list.name}
                        onEnd={(name) => {
                            setNaming(null);
                            if (name && name !== list.name) void actions.renameList(list.id, name);
                        }}
                    />
                ) : (
                    <ListChip
                        key={list.id}
                        list={list}
                        open={list.id === notes.openList}
                        count={counts.get(list.id) ?? 0}
                        onOpen={() => {
                            if (list.id !== notes.openList) actions.openList(list.id);
                            onOpen(list.id, false);
                        }}
                        onRename={() => setNaming(list.id)}
                        onMove={() => onMove(list)}
                        onDelete={
                            notes.lists.length > 1 ? () => void actions.deleteList(list.id) : null
                        }
                    />
                ),
            )}
            {naming === 'new' ? (
                <NameField initial="" onEnd={add} />
            ) : (
                <button
                    type="button"
                    className={`${CHIP} ${CHIP_LOOK} w-7 justify-center`}
                    title={t('notes.newList')}
                    aria-label={t('notes.newList')}
                    onClick={() => setNaming('new')}
                >
                    <IconPlus size={14} />
                </button>
            )}
        </nav>
    );
}

/** A list: its name and its open notes counted; the open one with its ⋯. */
function ListChip({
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
        <div className={`${CHIP} ${open ? CHIP_OPEN : CHIP_LOOK}`}>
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

/** A list's name being typed in a chip's place: `↵` or leaving keeps it, `Esc` drops it. */
function NameField({ initial, onEnd }: { initial: string; onEnd: (name: string | null) => void }) {
    const { t } = useTranslation();
    return (
        <InlineField
            initial={initial}
            onEnd={(name) => onEnd(name?.trim() || null)}
            spellCheck={false}
            placeholder={t('notes.listName')}
            aria-label={t('notes.listName')}
            maxLength={MAX_LIST_NAME}
            className="h-7 w-44 rounded-md border border-ui-accent bg-ui-surface px-2.5 text-[13px] outline-none"
        />
    );
}
