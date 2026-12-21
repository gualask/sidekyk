import { useCallback, useState } from 'react';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import { useNoteActions } from '../../application/note-actions/note-actions';
import { useNotes } from '../../application/notes.queries';
import type { Moving } from '../../domain/destination';
import { openListOf } from '../../domain/notes';
import type { Note, NoteList } from '../../domain/notes.types';
import { NoteCards } from '../cards/NoteCards';
import { ListChips } from '../lists/ListChips';
import { MoveHost } from '../move/MoveHost';
import { ReorderNotes } from '../reorder-notes/ReorderNotes';
import { useTarget } from './use-target';

/**
 * A project's notes at all projects: its lists as chips, then the open one's field and cards, or
 * its notes being reordered; a note or a list goes to another project through the Move dialog. A
 * list or a note found in the palette, or a new note (`⌘N`), comes as a target.
 */
export function ProjectNotes({
    book,
    target,
    targetTaken,
}: {
    /** The project's id, its notes' book. */
    book: string;
    target: PanelTarget | null;
    targetTaken: (target: PanelTarget) => void;
}) {
    const { data: notes, error } = useNotes(book);
    const actions = useNoteActions(book);
    // the note picked in reorder mode, or null out of it
    const [reorder, setReorder] = useState<string | null>(null);
    // a list whose field takes the focus once it shows: one just made, `⌘N`
    const [writeIn, setWriteIn] = useState<string | null>(null);
    // a note to bring into view, as the palette asked
    const [reveal, setReveal] = useState<string | null>(null);
    const revealed = useCallback(() => setReveal(null), []);
    // a note or a list in the Move dialog
    const [moving, setMoving] = useState<Moving | null>(null);
    const askMoveNote = (note: Note) => setMoving({ kind: 'note', book, note });
    const askMoveList = (list: NoteList) => setMoving({ kind: 'list', book, list });
    const i18n = useTranslation();

    // a list, or a note of it, picked in the palette; or a new note (`⌘N`), its field taking the
    // focus as it shows (out of reorder mode it is not there yet); once the notes are read, as
    // opening a list changes them
    useTarget(notes !== undefined, target, targetTaken, (shown) => {
        if (!notes) return;
        setReorder(null);
        const list = shown.list ?? notes.openList;
        if (list !== notes.openList) actions.openList(list);
        setReveal(shown.note);
        if (shown.write) setWriteIn(list);
    });

    if (error) {
        return <p className="px-4 py-2 text-sm text-ui-danger">{errorMessage(error, i18n)}</p>;
    }
    if (!notes) return null;
    const list = openListOf(notes);

    return (
        <>
            <ListChips
                notes={notes}
                actions={actions}
                onOpen={(id, write) => {
                    setReorder(null);
                    setWriteIn(write ? id : null);
                }}
                onMove={askMoveList}
            />
            <MoveHost moving={moving} actions={actions} onClose={() => setMoving(null)} />
            {reorder !== null ? (
                <ReorderNotes
                    notes={notes}
                    list={list}
                    actions={actions}
                    selected={reorder}
                    onSelect={setReorder}
                    onDone={() => setReorder(null)}
                />
            ) : (
                <NoteCards
                    // a list opens with its done notes folded and no card open
                    key={list.id}
                    book={book}
                    notes={notes}
                    list={list}
                    actions={actions}
                    focusComposer={writeIn === list.id}
                    onComposerFocused={() => setWriteIn(null)}
                    reveal={reveal}
                    onRevealed={revealed}
                    onReorder={setReorder}
                    onMove={askMoveNote}
                />
            )}
        </>
    );
}
