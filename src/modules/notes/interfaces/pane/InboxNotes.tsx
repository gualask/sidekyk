import { useCallback, useMemo, useState } from 'react';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import { useNoteActions } from '../../application/note-actions/note-actions';
import { useNotes } from '../../application/notes.queries';
import type { Moving } from '../../domain/destination';
import { openNotes } from '../../domain/notes';
import { INBOX_BOOK } from '../../domain/notes.types';
import { CardRows } from '../cards/CardRows';
import { NoteCard } from '../cards/note-card/NoteCard';
import { useCardColumn } from '../cards/use-card-column';
import { useRevealedNote } from '../cards/use-revealed-note';
import { Composer } from '../composer/Composer';
import { MoveHost } from '../move/MoveHost';
import { useTarget } from './use-target';

/**
 * The Inbox's notes: whatever comes to mind, put down to be sorted later. A field on top, the notes
 * below, newest first; a note is edited, copied or deleted here, and leaves by being moved or
 * deleted: no lists, no done, no order of its own. A note found in the palette, or a new note
 * (`⌘N`), comes as a target.
 */
export function InboxNotes({
    target,
    targetTaken,
}: {
    target: PanelTarget | null;
    targetTaken: (target: PanelTarget) => void;
}) {
    const { data: notes, error } = useNotes(INBOX_BOOK);
    const actions = useNoteActions(INBOX_BOOK);
    const { reveal, revealed, focusComposer, composerFocused } = useAsked(
        notes !== undefined,
        target,
        targetTaken,
    );
    const [moving, setMoving] = useState<Moving | null>(null);
    const i18n = useTranslation();
    const { t } = i18n;

    // its one list, never shown, made with the Inbox
    const list = notes?.lists[0];
    const shown = useMemo(
        () => (notes && list ? openNotes(notes.notes, list.id) : []),
        [notes, list],
    );
    const { box, rows, composer, cardOf } = useCardColumn({
        book: INBOX_BOOK,
        actions,
        list: list?.id ?? '',
        count: shown.length,
        rowKey: (index) => shown[index].id,
    });
    // once the notes are read: before, the note asked for has no row yet
    const flash = useRevealedNote({
        reveal: notes ? reveal : null,
        index: shown.findIndex((note) => note.id === reveal),
        virtualizer: rows.virtualizer,
        onRevealed: revealed,
    });

    if (error) {
        return <p className="px-4 py-2 text-sm text-ui-danger">{errorMessage(error, i18n)}</p>;
    }
    if (!list) return null;
    return (
        <div ref={box} className="flex min-h-0 flex-1 flex-col">
            <Composer
                {...composer}
                focus={focusComposer}
                onFocused={composerFocused}
                placeholder={t('notes.composer')}
                label={t('inbox.newNote')}
                hint={shown.length === 0 ? t('inbox.empty') : null}
            />
            <CardRows rows={rows}>
                {(index) => {
                    const note = shown[index];
                    return (
                        <NoteCard
                            {...cardOf(note)}
                            flash={flash === note.id}
                            onDone={null}
                            order={null}
                            onMove={() => setMoving({ kind: 'note', book: INBOX_BOOK, note })}
                        />
                    );
                }}
            </CardRows>
            <MoveHost moving={moving} actions={actions} onClose={() => setMoving(null)} />
        </div>
    );
}

/**
 * What a target asks of the Inbox, until it is done: a note to come into view (the palette), the
 * field to take the focus (`⌘N`).
 */
function useAsked(
    ready: boolean,
    target: PanelTarget | null,
    targetTaken: (target: PanelTarget) => void,
) {
    const [reveal, setReveal] = useState<string | null>(null);
    const [focusComposer, setFocusComposer] = useState(false);
    useTarget(ready, target, targetTaken, (shown) => {
        setReveal(shown.note);
        if (shown.write) setFocusComposer(true);
    });
    return {
        reveal,
        revealed: useCallback(() => setReveal(null), []),
        focusComposer,
        composerFocused: useCallback(() => setFocusComposer(false), []),
    };
}
