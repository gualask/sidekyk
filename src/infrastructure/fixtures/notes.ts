import {
    begunIn,
    canNest,
    hasStatuses,
    INBOX_BOOK,
    isOpen,
    type Note,
    type NotesPort,
    positionAfter,
    takenBack,
    withNested,
    withNoteBack,
    withoutStatus,
    withoutSubtask,
    withStatus,
    withSubtask,
    withSubtaskBack,
    withSubtaskPlaced,
    withSubtaskStatus,
    withTakenOut,
} from '@/modules/notes';
import { type FixtureCapturePort, fixtureCapture } from './capture.fixture';
import { failure } from './failure';
import { newId } from './new-id';
import {
    addedNote,
    type Book,
    changeContent,
    contentIn,
    entering,
    newSubtask,
    noteOf,
    putBelow,
    replace,
    snapshot,
    subtaskOf,
    takeOut,
} from './note-books.fixture';
import { type FixtureNoteImages, fixtureNoteImages, imageCommands } from './note-images.fixture';
import { initialNotes } from './notes.fixture-data';
import type { FixtureProjects } from './projects';
import type { Scenario } from './scenario';

/** The notes port, and what the other fixtures read of it. */
export type FixtureNotes = NotesPort & {
    agentCreate: (name: string, text: string) => Promise<void>;
    peek: (book: string) => Note[];
    drop: (book: string) => void;
    merge: (from: string, into: string) => void;
};

/**
 * Notes in memory, as the backend keeps them (`src-tauri/crates/core/src/notes/domain/store/`):
 * each book starts with the scenario's notes (`initialNotes`). As the backend, a book is the Inbox
 * or a project in the list, not its folder: a moved one's notes stay. `onTaken` opens the
 * capture window on an area taken.
 */
export function fixtureNotes(
    scenario: Scenario,
    projects: FixtureProjects,
    onTaken: (width: number, height: number) => void,
): FixtureNotes {
    const images = fixtureNoteImages();
    const books = fixtureBooks(scenario, projects, images);
    const { book, drop } = books;
    const commands = noteCommands(books);
    const port: Omit<FixtureNotes, keyof FixtureCapturePort> = {
        ...fixtureAgent(projects, book),
        /** The notes as they are, for the palette's search. */
        peek: (key) => snapshot(book(key)),
        drop,
        ...commands,
        ...subtaskCommands(books),
        ...moveCommands(books),
        ...imageCommands(book, images),
    };
    const capture = fixtureCapture(port, onTaken);
    return { ...port, ...capture };
}

/** The fixture agent creates cards only, so no client competes for an editor. */
function fixtureAgent(projects: FixtureProjects, book: FixtureBooks['book']) {
    const listeners = new Set<(ids: string[]) => void>();
    return {
        beginEdit: async () => newId(),
        endEdit: async () => undefined,
        onNotesChanged: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        agentCreate: async (name, text) => {
            const project = projects.list().projects.find((p) => p.name === name);
            if (!project || !text.trim()) throw failure('unknown');
            // at the bottom, as an agent's cards go
            const b = book(project.id);
            putBelow(b, [addedNote(b, text, 'todo')]);
            for (const listener of listeners) listener([project.id]);
        },
    } satisfies Partial<FixtureNotes>;
}

/** The books in memory, each made as it is first asked for. */
type FixtureBooks = ReturnType<typeof fixtureBooks>;

function fixtureBooks(scenario: Scenario, projects: FixtureProjects, images: FixtureNoteImages) {
    const books = new Map<string, Book>();
    const book = (key: string): Book => {
        if (key !== INBOX_BOOK) projects.project(key);
        let found = books.get(key);
        if (!found) {
            found = initialNotes(scenario, key, images);
            books.set(key, found);
        }
        return found;
    };
    return {
        book,
        /** As the store's `project_only`: the Inbox has no order nor statuses of its own. */
        projectBook: (key: string) => {
            if (key === INBOX_BOOK) throw failure('unknown');
            return book(key);
        },
        /** A project removed takes its notes, as the backend's `remove_project`. */
        drop: (key: string) => {
            books.delete(key);
        },
    };
}

/** A book's notes: read, written, given a status, in order. */
function noteCommands({ book, projectBook }: FixtureBooks) {
    return {
        getNotes: async (key) => snapshot(book(key)),
        addNote: async (key, text, status, subtasks) => ({
            ...addedNote(book(key), text, status, subtasks),
        }),
        setNoteText: async (key, part, text) => {
            const b = book(key);
            if (contentIn(b, part).text === text) return { ...noteOf(b, part.note) };
            return changeContent(b, part, () => ({ text }));
        },
        setNoteStatus: async (key, id, status) => {
            const found = noteOf(projectBook(key), id);
            found.statuses = withStatus(found.statuses, status, Date.now());
            return { ...found };
        },
        undoNoteStatus: async (key, id, since) => {
            const found = noteOf(projectBook(key), id);
            found.statuses = withoutStatus(found.statuses, since);
            return { ...found };
        },
        // as the backend, without renumbering: positions here never run out of room
        placeNote: async (key, id, after) => {
            const b = projectBook(key);
            const moved = noteOf(b, id);
            if (after !== null) noteOf(b, after);
            moved.position = positionAfter(b.notes, id, after);
            return [{ ...moved }];
        },
        restoreNote: async (key, was) => {
            const b = book(key);
            return changed(b, withNoteBack(b.notes, was, Date.now()));
        },
        deleteNote: async (key, id) => {
            const b = book(key);
            noteOf(b, id);
            takeOut(b, id);
        },
        // as the backend's `NoteBook::count`
        countNotes: async (key) => {
            const { notes } = book(key);
            const open = notes.filter(isOpen).length;
            return { open, done: notes.length - open };
        },
        // as if saved where the dialog first offers
        exportNotes: async (projectId) => {
            projectBook(projectId);
            return '/Users/dev/Documents/notes.md';
        },
    } satisfies Partial<NotesPort>;
}

/** Gives the book the notes a change made; those it changed, as the backend answers. */
function changed(book: Book, notes: Note[]): Note[] {
    const before = new Set(book.notes);
    book.notes = notes;
    return notes.filter((note) => !before.has(note)).map((note) => ({ ...note }));
}

/** The sub-tasks of a book's notes: the page's own rules, once what they name is found. */
function subtaskCommands({ book }: FixtureBooks) {
    return {
        addSubtask: async (key, note, text) => {
            const b = book(key);
            noteOf(b, note);
            const added = newSubtask({ text, status: 'todo' });
            return changed(b, withSubtask(b.notes, note, added, Date.now()));
        },
        setSubtaskStatus: async (key, note, id, status) => {
            const b = book(key);
            subtaskOf(b, note, id);
            return changed(b, withSubtaskStatus(b.notes, note, id, status, Date.now()));
        },
        placeSubtask: async (key, note, id, into, after) => {
            const b = book(key);
            subtaskOf(b, note, id);
            noteOf(b, into);
            if (after !== null) subtaskOf(b, into, after);
            return changed(b, withSubtaskPlaced(b.notes, note, id, into, after, Date.now()));
        },
        nestNote: async (key, id, into) => {
            const b = book(key);
            const note = noteOf(b, id);
            noteOf(b, into);
            if (id === into || !canNest(note)) throw failure('unknown');
            return changed(b, withNested(b.notes, note, into, Date.now()));
        },
        takeSubtaskOut: async (key, note, id, status, after) => {
            const b = book(key);
            const was = subtaskOf(b, note, id);
            if (after !== null) noteOf(b, after);
            const begun = begunIn(key, status);
            return changed(b, withTakenOut(b.notes, note, was, begun, after, Date.now()));
        },
        deleteSubtask: async (key, note, id) => {
            const b = book(key);
            subtaskOf(b, note, id);
            return changed(b, withoutSubtask(b.notes, note, id, Date.now()));
        },
        restoreSubtask: async (key, note, was, index) => {
            const b = book(key);
            noteOf(b, note);
            return changed(b, withSubtaskBack(b.notes, note, was, index, Date.now()));
        },
    } satisfies Partial<NotesPort>;
}

/** Notes and whole books going to another book, and back. */
function moveCommands({ book, projectBook, drop }: FixtureBooks) {
    return {
        /** A project merged into another moves its notes there, as the backend's `merge_book`. */
        merge: (from, into) => {
            putBelow(projectBook(into), projectBook(from).notes);
            drop(from);
        },
        moveNote: async (from, id, key) => {
            const source = book(from);
            const dest = book(key);
            const moved = entering(dest, noteOf(source, id));
            const placed = { ...moved, position: positionAfter(dest.notes, id, null) };
            takeOut(source, id);
            replace(dest, placed);
            return { to: key, note: { ...placed } };
        },
        unmoveNote: async (at, original, home) => {
            const giving = book(at);
            const back = book(home);
            const taken = takenBack(giving.notes, original, hasStatuses(at), Date.now());
            giving.notes = taken.rest;
            const note = entering(back, taken.note);
            replace(back, note);
            return { ...note };
        },
    } satisfies Partial<FixtureNotes>;
}
