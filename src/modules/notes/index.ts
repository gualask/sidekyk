export { useCaptures } from './application/captures';
export { type MoveTargets, MoveTargetsProvider } from './application/move-targets';
export { type NoteReferences, NoteReferencesProvider } from './application/note-references';
export { type ImageDrop, type NotesPort, NotesProvider } from './application/notes.port';
export { useForgetBooks, useNotesSubscription } from './application/notes.queries';
export { NotesSettingsProvider } from './application/notes-settings';
// for the adapters: the fixtures keep notes as the backend does
export {
    contentOf,
    imageFile,
    noteTitle,
    ownPart,
    positionAfter,
    sourceImage,
    withContent,
    withItemAt,
} from './domain/notes';
export {
    type CaptureEvent,
    type ImageTarget,
    INBOX_BOOK,
    type NewSubtask,
    type Note,
    type NoteImage,
    type NotePart,
    type NoteStatus,
    type Subtask,
} from './domain/notes.types';
export {
    begunIn,
    doneNotes,
    hasStatuses,
    isOpen,
    openNotes,
    statusNow,
    withoutStatus,
    withStatus,
} from './domain/status';
export {
    canNest,
    takenBack,
    withNested,
    withNoteBack,
    withoutSubtask,
    withSubtask,
    withSubtaskBack,
    withSubtaskPlaced,
    withSubtaskStatus,
    withTakenOut,
} from './domain/subtasks';
export { inboxFieldTarget, notesTarget } from './domain/targets';
export { CaptureWindow } from './interfaces/compact-window/capture-window/CaptureWindow';
export { QuickNote } from './interfaces/compact-window/QuickNote';
export { InboxCount } from './interfaces/InboxCount';
export { NewNoteBox } from './interfaces/note-box/new-card/NewNoteBox';
export { NotesPane } from './interfaces/pane/NotesPane';
export type { ProjectActions } from './interfaces/pane/PaneHead';
export { notesSummary } from './row-summary';

/** Asks about a project's notes before it is removed; loaded with the first removal. */
export const loadRemoveProjectDialog = () => import('./interfaces/RemoveProjectDialog');
