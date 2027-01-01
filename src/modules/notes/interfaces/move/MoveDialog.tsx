import { useMemo, useRef } from 'react';
import { useTranslation } from '@/shared/i18n';
import { PickerDialog, PickerKeys } from '@/shared/ui/PickerDialog';
import type { MoveBook, MoveSubject } from '../../domain/destination';
import { noteTitle } from '../../domain/notes';
import type { Note } from '../../domain/notes.types';
import { DestinationField } from '../destination-field/DestinationField';
import { useDestination } from '../destination-field/use-destination';

/**
 * Where a note goes: the destination field (`DestinationField`) under a title, to choose another
 * book. `↵` moves, `Esc` closes. Loaded with its first opening.
 */
export function MoveDialog({
    book,
    note,
    onMove,
    onClose,
}: {
    /** The book the note is in. */
    book: string;
    note: Note;
    onMove: (to: MoveBook) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const input = useRef<HTMLInputElement>(null);
    const destination = useDestination(
        useMemo<MoveSubject>(() => ({ kind: 'note', book }), [book]),
    );
    return (
        <PickerDialog
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
            title={t('notes.moveNote')}
            description={noteTitle(note.text)}
            initialFocus={input}
            width="w-[min(520px,calc(100vw-32px))]"
        >
            <DestinationField
                destination={destination}
                input={input}
                label={t('notes.moveWhere')}
                onEnter={(to) => {
                    if (!to) return;
                    onClose();
                    onMove(to);
                }}
            />
            <PickerKeys enter={t('notes.moveEnter')} />
        </PickerDialog>
    );
}
