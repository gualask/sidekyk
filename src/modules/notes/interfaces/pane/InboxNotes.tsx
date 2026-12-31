import { useCallback, useMemo, useRef, useState } from 'react';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import { useNoteActions } from '../../application/note-actions/note-actions';
import { useNotes } from '../../application/notes.queries';
import type { Moving } from '../../domain/destination';
import { INBOX_BOOK } from '../../domain/notes.types';
import { openNotes } from '../../domain/status';
import { CardColumn } from '../cards/CardColumn';
import { NoteCard } from '../cards/note-card/NoteCard';
import { useNoteCards } from '../cards/use-note-cards';
import { MoveHost } from '../move/MoveHost';
import { Composer, type ComposerHandle } from './Composer';
import { InboxHead } from './PaneHead';
import { useTarget } from './use-target';

/**
 * The Inbox's notes: whatever comes to mind, put down to be sorted later. A field on top, the notes
 * below, newest first; a note is edited, copied or deleted here, and leaves by being moved or
 * deleted: no lists, no statuses, no order of its own. A note to bring into view (found in the
 * palette, just added), or the field (`↵` on the Inbox's row), comes as a target.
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
    const composer = useRef<ComposerHandle>(null);
    const { root, addedTo, add, dropping, box, cardOf } = useNoteCards({
        book: INBOX_BOOK,
        notes: shown,
        list: list?.id ?? '',
        actions,
        reveal,
        onDropped: (images) => composer.current?.take([images]),
    });

    return (
        <>
            <InboxHead />
            {error ? (
                <p className="px-4 py-2 text-sm text-ui-danger">{errorMessage(error, i18n)}</p>
            ) : list ? (
                <div ref={root} className="flex min-h-0 flex-1 flex-col">
                    <Composer
                        ref={composer}
                        list={list.id}
                        focus={focusComposer}
                        onFocused={composerFocused}
                        onAdd={add}
                        hint={shown.length === 0 ? t('inbox.empty') : null}
                        dropping={dropping}
                    />
                    <div className="flex min-h-0 flex-1 flex-col px-2">
                        <CardColumn
                            ref={addedTo}
                            notes={shown}
                            reveal={reveal}
                            onRevealed={revealed}
                        >
                            {(note, { flash }) => (
                                <NoteCard
                                    {...cardOf(note)}
                                    flash={flash}
                                    order={null}
                                    onMove={() =>
                                        setMoving({ kind: 'note', book: INBOX_BOOK, note })
                                    }
                                />
                            )}
                        </CardColumn>
                    </div>
                    {box}
                </div>
            ) : null}
            <MoveHost moving={moving} actions={actions} onClose={() => setMoving(null)} />
        </>
    );
}

/**
 * What a target asks of the Inbox, until it is done: a note to come into view, the field to take
 * the focus.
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
