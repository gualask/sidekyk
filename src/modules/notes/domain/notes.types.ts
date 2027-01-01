/**
 * Wire contracts with the Rust backend (`src-tauri/crates/core/src/notes/domain/contracts.rs`).
 * Change both sides together.
 */

/**
 * Whose notes, on the wire: the Inbox's (this name), or a project's (its id). No project id is
 * it: ids are 16 hex digits.
 */
export const INBOX_BOOK = 'inbox';

/** The formats a note takes: those every webview shows. */
type ImageKind = 'png' | 'jpeg' | 'gif' | 'webp';

/** An image of a note, kept beside its notes as given, with a thumbnail for the cards. */
export interface NoteImage {
    id: string;
    kind: ImageKind;
    /** In pixels, as shown. */
    width: number;
    height: number;
    /** The size of its file. */
    bytes: number;
    /** Its marks and the image under them, when it is that image marked. */
    marked: MarkedImage | null;
}

/** An image marked: a PNG drawn with its marks over the image as given, kept so they stay editable. */
interface MarkedImage {
    /** The image as given, as large as the marked one. */
    source: { id: string; kind: ImageKind; bytes: number };
    /** In the order they were placed, the last drawn on top. */
    marks: Mark[];
}

/** A point in an image's pixels. */
export interface MarkPoint {
    x: number;
    y: number;
}

/**
 * A label on an image, a letter or a text, with a tail pointing at a spot; a tail with no text is
 * a plain arrow. `x` and `y`, the label's middle, in the image's pixels.
 */
export interface Mark extends MarkPoint {
    text: string;
    tail: MarkPoint | null;
}

/** Whose text and images: a note's own (no `subtask`), or those of one of its sub-tasks. */
export interface NotePart {
    note: string;
    subtask: string | null;
}

/** Where images go: a part of a note there, or a new note on top of its book, with its status. */
export type ImageTarget = { kind: 'part'; part: NotePart } | { kind: 'new'; status: NoteStatus };

/**
 * Where a capture goes, as the entry that started it says (the backend's `CaptureInto`): the book
 * last chosen for a capture (the global shortcut, the tray, the capture window's +), or a new note of
 * a book or a part of one there (the button of the Inbox's field or of a box, a card's "Add
 * capture").
 */
export type CaptureInto = { kind: 'last' } | { kind: 'into'; book: string; target: ImageTarget };

/**
 * How a capture ended (the backend's `CaptureEvent`): an area picked, a crop the backend holds
 * until a note takes it (`writeCapture`) or its draft drops it; the system not letting Sidekyk read
 * the screen; a failure. A cancel tells nothing.
 */
export type CaptureEvent =
    | { kind: 'taken'; crop: string; width: number; height: number; into: CaptureInto }
    | { kind: 'refused' }
    | { kind: 'failed' };

/**
 * An image of a capture, as written: a crop, or one there already marked anew; `drawn` the PNG of
 * `marks` over the image under them, none without marks.
 */
export type CaptureImage =
    | { kind: 'crop'; crop: string; marks: Mark[]; drawn: Uint8Array<ArrayBuffer> | null }
    | { kind: 'image'; id: string; marks: Mark[]; drawn: Uint8Array<ArrayBuffer> | null };

/** A capture, written in one step: where, its text (none: unchanged), its images. */
export interface CaptureWrite {
    book: string;
    target: ImageTarget;
    text: string | null;
    images: CaptureImage[];
}

/**
 * How far a note's work is. One waiting for the user says why: for an answer (`question`), or to
 * be checked (`to_confirm`).
 */
export type NoteStatus = 'todo' | 'in_progress' | 'question' | 'to_confirm' | 'done';

/** A status a note took, and when it began. */
export interface StatusEntry {
    status: NoteStatus;
    since: number;
}

/** How far a sub-task's work is: a review is its card's. */
export type SubtaskStatus = Exclude<NoteStatus, 'question' | 'to_confirm'>;

/** A part of a card: a text and images as a card has, in its card, with a status of its own. */
export interface Subtask {
    id: string;
    text: string;
    status: SubtaskStatus;
    images: NoteImage[];
}

/** A sub-task to add: with its note, or to one there. */
export type NewSubtask = Pick<Subtask, 'text' | 'status'>;

/**
 * One note: a card of plain text on a book's one board, its images below the text. Times are
 * milliseconds since the epoch.
 */
export interface Note {
    id: string;
    /**
     * Its place among the notes of its book, kept whatever its status: lowest on top, where what
     * matters most is. Only the order means anything.
     */
    position: number;
    text: string;
    /** When its text, its images or its sub-tasks last changed. */
    edited: number;
    /** Every status it took, from the one it was made with to the one it has: never none. */
    statuses: StatusEntry[];
    /** In the order they came in. */
    images: NoteImage[];
    /** In the user's order. */
    subtasks: Subtask[];
}

/** A note moved, as it is now, and the book it went to. */
export interface MovedNote {
    to: string;
    note: Note;
}

/** How many notes a book has: the open ones on a project's row, all of them before its removal. */
export interface NotesCount {
    /** The notes not done. */
    open: number;
    done: number;
}
