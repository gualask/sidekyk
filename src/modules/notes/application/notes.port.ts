import { createContext, createElement, type ReactNode, useContext } from 'react';
import type {
    CaptureEvent,
    CaptureInto,
    CaptureWrite,
    DeletedList,
    ImageTarget,
    ListTarget,
    Mark,
    MovedList,
    MovedNote,
    Note,
    NoteImage,
    NoteList,
    NoteStatus,
    NotesCount,
    ProjectNotes,
} from '../domain/notes.types';

/**
 * Files dragged over the window, in CSS pixels of the page: where they are, then dropped (`add`
 * gives them to a note, all or none) or taken away. Only the system's file drags: the webview
 * sees none of them itself.
 */
export type ImageDrop =
    | { kind: 'over'; x: number; y: number }
    | { kind: 'leave' }
    | {
          kind: 'drop';
          x: number;
          y: number;
          /** The files' names, for a draft to show. */
          names: string[];
          add: (book: string, target: ImageTarget) => Promise<Note>;
      };

/**
 * The notes' runtime boundary: the native backend, or a fixture in browser dev mode. `book` is
 * `INBOX_BOOK` or a project's id; the Inbox refuses lists, statuses and order.
 */
export interface NotesPort {
    getNotes(book: string): Promise<ProjectNotes>;
    onNotesChanged(listener: (books: string[]) => void): () => void;
    beginEdit(book: string, id: string): Promise<string | null>;
    endEdit(token: string): Promise<void>;
    /** Writes a new note on top of a list. */
    addNote(book: string, list: string, text: string): Promise<Note>;
    setNoteText(book: string, id: string, text: string): Promise<Note>;
    /** Gives a note a status begun now (null), or at the start it had, when an undo gives it back. */
    setNoteStatus(
        book: string,
        id: string,
        status: NoteStatus,
        since: number | null,
    ): Promise<Note>;
    /**
     * Puts a note in `list` right after its note `after`, or on top (null); the notes whose place
     * changed.
     */
    placeNote(book: string, id: string, list: string, after: string | null): Promise<Note[]>;
    /** Puts a note back as it was (undo). */
    restoreNote(book: string, note: Note): Promise<Note>;
    deleteNote(book: string, id: string): Promise<void>;
    /**
     * Moves a note to another book, or another list of its own, keeping its id: on top of the
     * list, with its status, but in the Inbox, which has none.
     */
    moveNote(from: string, id: string, to: string, list: ListTarget): Promise<MovedNote>;
    /**
     * Puts a moved note back in the list and place `original` had in `home`, the rest as it is by
     * then, and takes it out of `at` (undo); from the Inbox, with the status of `original`.
     */
    unmoveNote(at: string, original: Note, home: string): Promise<Note>;
    /** Moves a list with its notes to another project: into its list of the same name, else last. */
    moveList(from: string, list: string, to: string): Promise<MovedList>;
    /** Brings a moved list back where it was, with its notes as they are by then (undo). */
    unmoveList(moved: MovedList): Promise<void>;
    /** A new list, last, and open. */
    addList(book: string, name: string): Promise<NoteList>;
    renameList(book: string, id: string, name: string): Promise<NoteList>;
    /** Deletes a list and its notes; what comes back brings them back. */
    deleteList(book: string, id: string): Promise<DeletedList>;
    restoreList(book: string, deleted: DeletedList): Promise<ProjectNotes>;
    /** Remembers the list open, for the next time the book shows. */
    openList(book: string, id: string): Promise<void>;
    /** How many notes a book has, open and done. */
    countNotes(book: string): Promise<NotesCount>;
    /** Asks where to save a project's notes as Markdown and saves them; the path, or null. */
    exportNotes(projectId: string): Promise<string | null>;
    /** Adds an image pasted (its bytes) to a note, or to a new one on top of a list. */
    addImage(book: string, target: ImageTarget, bytes: Uint8Array<ArrayBuffer>): Promise<Note>;
    /**
     * Marks a note's image anew: `drawn`, the PNG of `marks` over the image as given, takes its
     * place; no marks (and no PNG) give the image as given back.
     */
    markImage(
        book: string,
        id: string,
        image: string,
        marks: Mark[],
        drawn: Uint8Array<ArrayBuffer> | null,
    ): Promise<Note>;
    /** Takes an image out of a note; `restoreNote` with the note as it was puts it back. */
    removeImage(book: string, id: string, image: string): Promise<Note>;
    /** What a note's copy puts on the clipboard: its text, then where its images are. */
    copyNote(book: string, id: string): Promise<string>;
    /** An image of a note as PNG, whatever its format: what "Copy image" puts on the clipboard. */
    imagePng(book: string, image: NoteImage): Promise<Blob>;
    /** Where the webview loads an image of a note, or its thumbnail. */
    imageUrl(book: string, image: NoteImage, thumb: boolean): string;
    /** Follows files dragged over the window; gives back what stops following. */
    onImageDrop(listener: (drop: ImageDrop) => void): () => void;
    /** Whether this system captures an area of the screen, as the backend has it. */
    canCapture(): Promise<boolean>;
    /** Starts a capture of the display under the pointer, going `into` a place. */
    startCapture(into: CaptureInto): Promise<void>;
    /** Follows how captures end; gives back what stops following. */
    onCapture(listener: (event: CaptureEvent) => void): () => void;
    /** Writes a capture's note in one step; its crops go once written, and stay on a failure. */
    writeCapture(write: CaptureWrite): Promise<Note>;
    /** Lets crops a draft holds go (its ×, `Esc`). */
    dropCrops(crops: string[]): Promise<void>;
    /** A crop as PNG, for its marks to be drawn over it. */
    cropPng(crop: string): Promise<Blob>;
    /** Where the webview loads a crop, or its thumbnail. */
    cropUrl(crop: string, thumb: boolean): string;
    /** Opens the system's settings that let Sidekyk read the screen. */
    openCaptureSettings(): Promise<void>;
}

const NotesPortContext = createContext<NotesPort | null>(null);

export function NotesProvider({ value, children }: { value: NotesPort; children: ReactNode }) {
    return createElement(NotesPortContext.Provider, { value }, children);
}

export function useNotesPort(): NotesPort {
    const port = useContext(NotesPortContext);
    if (!port) {
        throw new Error('useNotesPort must be used within NotesProvider');
    }
    return port;
}
