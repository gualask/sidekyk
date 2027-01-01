import { createContext, createElement, type ReactNode, useContext } from 'react';
import type {
    CaptureEvent,
    CaptureInto,
    CaptureWrite,
    ImageTarget,
    Mark,
    MovedNote,
    NewSubtask,
    Note,
    NoteImage,
    NotePart,
    NoteStatus,
    NotesCount,
    Subtask,
    SubtaskStatus,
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
 * `INBOX_BOOK` or a project's id; the Inbox refuses statuses and order.
 */
export interface NotesPort {
    /** Every note of a book, in no particular order. */
    getNotes(book: string): Promise<Note[]>;
    onNotesChanged(listener: (books: string[]) => void): () => void;
    beginEdit(book: string, id: string): Promise<string | null>;
    endEdit(token: string): Promise<void>;
    /**
     * Writes a new note on top of its book, with its sub-tasks and its status: to do in the Inbox,
     * whatever it is.
     */
    addNote(
        book: string,
        text: string,
        status: NoteStatus,
        subtasks: readonly NewSubtask[],
    ): Promise<Note>;
    setNoteText(book: string, part: NotePart, text: string): Promise<Note>;
    /** Gives a note a status, begun now. */
    setNoteStatus(book: string, id: string, status: NoteStatus): Promise<Note>;
    /** Takes a note's last status off, if it began at `since` and is not the only one (undo). */
    undoNoteStatus(book: string, id: string, since: number): Promise<Note>;
    /**
     * Puts a note right after the note `after`, or on top (null); the notes whose place changed.
     */
    placeNote(book: string, id: string, after: string | null): Promise<Note[]>;
    /**
     * Puts a note that was deleted, or made a sub-task, back where it was, with what was written in
     * the sub-task, which goes (undo); the notes changed.
     */
    restoreNote(book: string, was: Note): Promise<Note[]>;
    deleteNote(book: string, id: string): Promise<void>;
    /**
     * Adds a sub-task to do below those of `note`. As every change below, it answers with the notes
     * changed, as they are then: one that went is not among them.
     */
    addSubtask(book: string, note: string, text: string): Promise<Note[]>;
    setSubtaskStatus(
        book: string,
        note: string,
        id: string,
        status: SubtaskStatus,
    ): Promise<Note[]>;
    /**
     * Puts a sub-task of `note` in `into`, that note or another, right after its sub-task `after`,
     * or on top (null).
     */
    placeSubtask(
        book: string,
        note: string,
        id: string,
        into: string,
        after: string | null,
    ): Promise<Note[]>;
    /** Makes a note the last sub-task of `into`: `restoreNote` undoes it. */
    nestNote(book: string, id: string, into: string): Promise<Note[]>;
    /**
     * Makes a sub-task of `note` a note begun with `status` (to do in the Inbox), right after the
     * note `after`, or on top (null): `restoreSubtask` undoes it.
     */
    takeSubtaskOut(
        book: string,
        note: string,
        id: string,
        status: NoteStatus,
        after: string | null,
    ): Promise<Note[]>;
    deleteSubtask(book: string, note: string, id: string): Promise<Note[]>;
    /**
     * Puts a sub-task of `note` that was deleted, or made a note, back at `index` among those there
     * by then, with what was written in the note it became, which goes (undo).
     */
    restoreSubtask(book: string, note: string, was: Subtask, index: number): Promise<Note[]>;
    /**
     * Moves a note to another book, keeping its id: on top, with its status, but in the Inbox,
     * which has none.
     */
    moveNote(from: string, id: string, to: string): Promise<MovedNote>;
    /**
     * Puts a moved note back in the place `original` had in `home`, the rest as it is by then, and
     * takes it out of `at` (undo); from the Inbox, with the statuses of `original`.
     */
    unmoveNote(at: string, original: Note, home: string): Promise<Note>;
    /** How many notes a book has, open and done. */
    countNotes(book: string): Promise<NotesCount>;
    /** Asks where to save a project's notes as Markdown and saves them; the path, or null. */
    exportNotes(projectId: string): Promise<string | null>;
    /** Adds an image pasted (its bytes) to a part of a note, or to a new note. */
    addImage(book: string, target: ImageTarget, bytes: Uint8Array<ArrayBuffer>): Promise<Note>;
    /**
     * Marks an image anew: `drawn`, the PNG of `marks` over the image as given, takes its
     * place; no marks (and no PNG) give the image as given back.
     */
    markImage(
        book: string,
        part: NotePart,
        image: string,
        marks: Mark[],
        drawn: Uint8Array<ArrayBuffer> | null,
    ): Promise<Note>;
    removeImage(book: string, part: NotePart, image: string): Promise<Note>;
    /** Puts an image taken out back at `index` among those there by then (undo). */
    restoreImage(book: string, part: NotePart, image: NoteImage, index: number): Promise<Note>;
    /**
     * What a note's copy puts on the clipboard: its text, then where its images are, then its
     * sub-tasks.
     */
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
    /** Writes a capture in one step; its crops go once written, and stay on a failure. */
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
