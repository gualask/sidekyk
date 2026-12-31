import { Menu } from '@base-ui/react/menu';
import { IconDots, IconTrash } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from '@/shared/i18n';
import { MenuSlot } from '@/shared/ui/MenuSlot';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import type { Note } from '../../../domain/notes.types';
import { STATUSES } from '../../../domain/status';
import { StatusItems } from '../../StatusItems';

/** A note's place in its column, from 0, and what moves it to another there. */
export interface NoteOrder {
    index: number;
    moveTo: (index: number) => void;
}

/**
 * A note's ⋯: its status (`onBoard`), then move it on top of its column or to another list or book,
 * add a capture (where the system captures), delete it.
 */
export function NoteMenu({
    note,
    onBoard,
    actions,
    order,
    onMove,
    onCapture,
    onClosed,
}: {
    note: Note;
    /** Whether notes have a status here. */
    onBoard: boolean;
    actions: NoteActions;
    /** Null for a note whose place the user does not choose. */
    order: NoteOrder | null;
    onMove: () => void;
    /** Captures an area into the note; null where the system does not capture. */
    onCapture: (() => void) | null;
    onClosed: () => void;
}) {
    const { t } = useTranslation();
    return (
        <Menu.Root
            onOpenChangeComplete={(open) => {
                if (!open) onClosed();
            }}
        >
            <Menu.Trigger
                className="btn-icon h-6 w-6 data-popup-open:bg-ui-surface-hover data-popup-open:text-ui-text"
                title={t('common.more')}
                aria-label={t('notes.moreForNote')}
            >
                <IconDots size={14} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="end">
                    <Menu.Popup className="menu-popup w-60">
                        {onBoard ? (
                            <>
                                <StatusItems
                                    value={note.status}
                                    statuses={STATUSES}
                                    onChange={(status) => void actions.setStatus(note, status)}
                                />
                                <Separator />
                            </>
                        ) : null}
                        {order && order.index > 0 ? (
                            <Item onClick={() => order.moveTo(0)}>{t('notes.moveToTop')}</Item>
                        ) : null}
                        <Item onClick={onMove}>{t('notes.move')}</Item>
                        {onCapture ? (
                            <Item onClick={onCapture}>{t('notes.addCapture')}</Item>
                        ) : null}
                        <Separator />
                        <Menu.Item
                            className="menu-item danger"
                            onClick={() => void actions.remove(note)}
                        >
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

function Item({ onClick, children }: { onClick: () => void; children: ReactNode }) {
    return (
        <Menu.Item className="menu-item" onClick={onClick}>
            <MenuSlot />
            {children}
        </Menu.Item>
    );
}

function Separator() {
    return <Menu.Separator className="mx-1.5 my-1 h-px bg-ui-border" />;
}
