import { useCallback, useState } from 'react';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { useNoteActions } from '../../application/note-actions/note-actions';
import { useNotes } from '../../application/notes.queries';
import type { Moving } from '../../domain/destination';
import { openListOf } from '../../domain/notes';
import type { Note, NoteList } from '../../domain/notes.types';
import { Board } from '../board/Board';
import { ListChips } from '../lists/ListChips';
import { MoveHost } from '../move/MoveHost';
import { type ProjectActions, ProjectHead } from './PaneHead';
import { useTarget } from './use-target';

/**
 * A project's notes at all projects: its name with its lists as chips, then the open one's board; a
 * note or a list goes to another project through the Move dialog. A list or a note found in the
 * palette, or a note just added, comes as a target.
 */
export function ProjectNotes({
    project,
    projectActions,
    target,
    targetTaken,
}: {
    project: ProjectInfo;
    projectActions: ProjectActions;
    target: PanelTarget | null;
    targetTaken: (target: PanelTarget) => void;
}) {
    const book = project.id;
    const { data: notes, error } = useNotes(book);
    const actions = useNoteActions(book);
    // a note to bring into view, as the app asked
    const [reveal, setReveal] = useState<string | null>(null);
    const revealed = useCallback(() => setReveal(null), []);
    // a note or a list in the Move dialog
    const [moving, setMoving] = useState<Moving | null>(null);
    const askMoveNote = (note: Note) => setMoving({ kind: 'note', book, note });
    const askMoveList = (list: NoteList) => setMoving({ kind: 'list', book, list });
    const i18n = useTranslation();

    // once the notes are read, as opening a list changes them
    useTarget(notes !== undefined, target, targetTaken, (shown) => {
        if (shown.list !== null && shown.list !== notes?.openList) actions.openList(shown.list);
        setReveal(shown.note);
    });

    const list = notes && !error ? openListOf(notes) : null;
    return (
        <>
            <ProjectHead project={project} actions={projectActions}>
                {notes && list ? (
                    <ListChips notes={notes} actions={actions} onMove={askMoveList} />
                ) : null}
            </ProjectHead>
            {error ? (
                <p className="px-4 py-2 text-sm text-ui-danger">{errorMessage(error, i18n)}</p>
            ) : null}
            <MoveHost moving={moving} actions={actions} onClose={() => setMoving(null)} />
            {notes && list ? (
                <Board
                    // a list opens with Done folded and no card open
                    key={list.id}
                    book={book}
                    notes={notes}
                    list={list}
                    actions={actions}
                    reveal={reveal}
                    onRevealed={revealed}
                    onMove={askMoveNote}
                />
            ) : null}
        </>
    );
}
