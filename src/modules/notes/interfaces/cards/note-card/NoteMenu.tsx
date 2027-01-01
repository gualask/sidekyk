import { Menu } from '@base-ui/react/menu';
import { IconDots, IconTrash } from '@tabler/icons-react';
import { type ReactNode, type RefObject, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { MenuSlot } from '@/shared/ui/MenuSlot';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import type { Note } from '../../../domain/notes.types';
import { STATUSES, statusNow } from '../../../domain/status';
import { StatusItems } from '../../StatusItems';
import { MENU_ATTRIBUTE } from '../card-attributes';

/** A note's place in its column, from 0, and what moves it to another there. */
export interface NoteOrder {
    index: number;
    moveTo: (index: number) => void;
}

/**
 * A note's ⋯: its status (`onBoard`), then move it on top of its column, into the note above or to
 * another book; a sub-task, a capture (where the system captures); delete it.
 */
export function NoteMenu({
    note,
    onBoard,
    actions,
    order,
    onNest,
    onMove,
    subtaskField,
    onAddSubtask,
    onCapture,
    onClosed,
}: {
    note: Note;
    /** Whether notes have a status here. */
    onBoard: boolean;
    actions: NoteActions;
    /** Null for a note whose place the user does not choose. */
    order: NoteOrder | null;
    /** Makes it a sub-task of the note above it; null where it cannot be. */
    onNest: (() => void) | null;
    onMove: () => void;
    /** The field that adds a sub-task, once `onAddSubtask` shows it: it takes the focus. */
    subtaskField: RefObject<HTMLTextAreaElement | null>;
    onAddSubtask: () => void;
    /** Captures an area into the note; null where the system does not capture. */
    onCapture: (() => void) | null;
    onClosed: () => void;
}) {
    const { t } = useTranslation();
    // as it closes, the focus goes to the field, not back to ⋯
    const [toField, setToField] = useState(false);
    return (
        <Menu.Root
            onOpenChange={(open) => {
                if (open) setToField(false);
            }}
            onOpenChangeComplete={(open) => {
                if (!open) onClosed();
            }}
        >
            <Menu.Trigger
                className="btn-icon h-6 w-6 data-popup-open:bg-ui-surface-hover data-popup-open:text-ui-text"
                title={t('common.more')}
                aria-label={t('notes.moreForNote')}
                {...{ [MENU_ATTRIBUTE]: '' }}
            >
                <IconDots size={14} />
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="end">
                    <Menu.Popup
                        className="menu-popup w-60"
                        finalFocus={toField ? subtaskField : undefined}
                    >
                        {onBoard ? (
                            <>
                                <StatusItems
                                    value={statusNow(note).status}
                                    statuses={STATUSES}
                                    onChange={(status) => void actions.setStatus(note, status)}
                                />
                                <Menu.Separator className="menu-separator" />
                            </>
                        ) : null}
                        {order && order.index > 0 ? (
                            <Item onClick={() => order.moveTo(0)}>{t('notes.moveToTop')}</Item>
                        ) : null}
                        {onNest ? <Item onClick={onNest}>{t('notes.moveIntoAbove')}</Item> : null}
                        <Item onClick={onMove}>{t('notes.move')}</Item>
                        <Item
                            onClick={() => {
                                setToField(true);
                                onAddSubtask();
                            }}
                        >
                            {t('subtasks.add')}
                        </Item>
                        {onCapture ? (
                            <Item onClick={onCapture}>{t('notes.addCapture')}</Item>
                        ) : null}
                        <Menu.Separator className="menu-separator" />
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
