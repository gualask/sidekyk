import { Dialog } from '@base-ui/react/dialog';
import { useMemo } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { MoveSubject } from '../../domain/destination';
import { NoteBox } from './NoteBox';

/**
 * `⌘N` over a project's panel: a note's box (`NoteBox`) at the top center, its chips starting at
 * the project (`book`) and the list it opens on at each opening. `Esc` or a click outside closes
 * without adding; kept mounted, it keeps what was typed for the next `⌘N`. Undo takes a note
 * added away, none left in the Inbox.
 */
export function NewNoteBox({
    book,
    open,
    onOpenChange,
}: {
    book: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { t } = useTranslation();
    const subject = useMemo<MoveSubject>(() => ({ kind: 'new', book }), [book]);
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal keepMounted>
                <Dialog.Backdrop className="dialog-backdrop" />
                <Dialog.Popup
                    aria-label={t('shortcuts.newNote')}
                    className="dialog-popup top-[14vh] w-[min(560px,calc(100vw-32px))] overflow-hidden"
                >
                    <NoteBox
                        subject={subject}
                        open={open}
                        fresh
                        undo="away"
                        className="h-[168px]"
                        onDone={() => onOpenChange(false)}
                    />
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
