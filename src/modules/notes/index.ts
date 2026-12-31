export { useCaptures } from './application/captures';
export { type MoveTargets, MoveTargetsProvider } from './application/move-targets';
export { type NoteReferences, NoteReferencesProvider } from './application/note-references';
export { type ImageDrop, type NotesPort, NotesProvider } from './application/notes.port';
export { useForgetBooks, useNotesSubscription } from './application/notes.queries';
export { NotesSettingsProvider } from './application/notes-settings';
// for the adapters: the fixtures keep notes as the backend does
export { imageFile, noteTitle, positionAfter, sourceImage } from './domain/notes';
export {
    type CaptureEvent,
    type DeletedList,
    type ImageTarget,
    INBOX_BOOK,
    type ListTarget,
    type MovedList,
    type Note,
    type NoteImage,
    type NoteList,
    type ProjectNotes,
} from './domain/notes.types';
// for the fixtures too
export { doneNotes, hasStatuses, isOpen, openNotes } from './domain/status';
export { inboxFieldTarget, notesTarget } from './domain/targets';
export { CaptureWindow } from './interfaces/capture-window/CaptureWindow';
export { InboxCount } from './interfaces/InboxCount';
export { NewNoteBox } from './interfaces/note-box/NewNoteBox';
export { QuickNote } from './interfaces/note-box/QuickNote';
export { NotesPane } from './interfaces/pane/NotesPane';
export type { ProjectActions } from './interfaces/pane/PaneHead';
export { notesSummary } from './row-summary';

/** Asks about a project's notes before it is removed; loaded with the first removal. */
export const loadRemoveProjectDialog = () => import('./interfaces/RemoveProjectDialog');
