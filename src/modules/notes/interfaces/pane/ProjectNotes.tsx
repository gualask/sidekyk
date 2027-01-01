import { useCallback, useState } from 'react';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import type { PanelTarget } from '@/shared/panels/panel';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { useNoteActions } from '../../application/note-actions/note-actions';
import { useNotes } from '../../application/notes.queries';
import type { Note, NotePart } from '../../domain/notes.types';
import { Board } from '../board/Board';
import { MoveHost } from '../move/MoveHost';
import { type ProjectActions, ProjectHead } from './PaneHead';
import { useTarget } from './use-target';

/**
 * A project's notes at all projects: its name, then their board; a note goes to another project, or
 * the Inbox, through the Move dialog. One found in the palette, or just added, comes as a target.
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
    // a note to bring into view, or a sub-task of one, as the app asked
    const [reveal, setReveal] = useState<NotePart | null>(null);
    const revealed = useCallback(() => setReveal(null), []);
    // a note in the Move dialog
    const [moving, setMoving] = useState<Note | null>(null);
    const i18n = useTranslation();

    useTarget(notes !== undefined, target, targetTaken, (shown) => setReveal(shown.part));

    return (
        <>
            <ProjectHead project={project} actions={projectActions} />
            {error ? (
                <p className="px-4 py-2 text-sm text-ui-danger">{errorMessage(error, i18n)}</p>
            ) : null}
            <MoveHost book={book} note={moving} actions={actions} onClose={() => setMoving(null)} />
            {notes && !error ? (
                <Board
                    book={book}
                    notes={notes}
                    actions={actions}
                    reveal={reveal}
                    onRevealed={revealed}
                    onMove={setMoving}
                />
            ) : null}
        </>
    );
}
