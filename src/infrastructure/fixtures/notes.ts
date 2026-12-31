import {
    hasStatuses,
    INBOX_BOOK,
    isOpen,
    type MovedList,
    type NotesPort,
    type ProjectNotes,
    positionAfter,
} from '@/modules/notes';
import { type FixtureCapturePort, fixtureCapture } from './capture.fixture';
import { failure } from './failure';
import { newId } from './new-id';
import {
    absorb,
    addedNote,
    adopt,
    type Book,
    listOf,
    noteOf,
    offBoard,
    pushList,
    putBelow,
    putList,
    removeList,
    replace,
    sentBack,
    snapshot,
    takeList,
    takeOut,
    targetList,
} from './note-books.fixture';
import { type FixtureNoteImages, fixtureNoteImages, imageCommands } from './note-images.fixture';
import { initialNotes } from './notes.fixture-data';
import type { FixtureProjects } from './projects';
import type { Scenario } from './scenario';

/** The notes port, and what the other fixtures read of it. */
export type FixtureNotes = NotesPort & {
    agentCreate: (name: string, text: string) => Promise<void>;
    peek: (book: string) => ProjectNotes;
    drop: (book: string) => void;
    merge: (from: string, into: string, label: string) => void;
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
        ...moveCommands(books),
        ...listCommands(books),
        ...imageCommands(book, images),
    };
    const capture = fixtureCapture({ ...port, note: (key, id) => noteOf(book(key), id) }, onTaken);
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
            putBelow(b, b.openList, [addedNote(b, b.openList, text)]);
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
        /** As the store's `project_only`: the Inbox has one list, never changed, and no statuses. */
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
        addNote: async (key, listId, text) => ({ ...addedNote(book(key), listId, text) }),
        setNoteText: async (key, id, text) => {
            const found = noteOf(book(key), id);
            if (found.text !== text) {
                found.text = text;
                found.edited = Date.now();
            }
            return { ...found };
        },
        setNoteStatus: async (key, id, status, since) => {
            const found = noteOf(projectBook(key), id);
            if (found.status !== status) {
                found.status = status;
                found.since = since ?? Date.now();
            }
            return { ...found };
        },
        // as the backend, without renumbering: positions here never run out of room
        placeNote: async (key, id, listId, after) => {
            const b = projectBook(key);
            listOf(b, listId);
            const moved = noteOf(b, id);
            if (after !== null) noteOf(b, after);
            moved.position = positionAfter(b.notes, id, listId, after);
            moved.list = listId;
            return [{ ...moved }];
        },
        restoreNote: async (key, restored) => {
            const b = book(key);
            listOf(b, restored.list);
            replace(b, restored);
            return { ...restored };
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

/** Notes, lists and whole books going to another book, and back. */
function moveCommands({ book, projectBook, drop }: FixtureBooks) {
    return {
        /**
         * A project merged into another moves its notes there, as the backend's `merge_book`:
         * each list with notes as a list of its own, `label` the project merged; then its book
         * goes.
         */
        merge: (from, into, label) => {
            const source = projectBook(from);
            const dest = projectBook(into);
            for (const list of source.lists) {
                const notes = source.notes.filter((n) => n.list === list.id);
                if (notes.length > 0) adopt(dest, list.name, notes, label);
            }
            drop(from);
        },
        moveNote: async (from, id, key, target) => {
            if (key === INBOX_BOOK && target.kind !== 'open') throw failure('unknown');
            const source = book(from);
            const dest = book(key);
            const moved = noteOf(source, id);
            const list = targetList(dest, target);
            const position = positionAfter(dest.notes, id, list, null);
            const placed = { ...(hasStatuses(key) ? moved : offBoard(moved)), list, position };
            takeOut(source, id);
            replace(dest, placed);
            return { to: key, note: { ...placed } };
        },
        unmoveNote: async (at, original, home) => {
            const giving = book(at);
            const back = book(home);
            listOf(back, original.list);
            const note = sentBack(giving, original, hasStatuses(at));
            takeOut(giving, original.id);
            replace(back, note);
            return { ...note };
        },
        moveList: async (from, listId, key) => {
            const source = projectBook(from);
            const dest = projectBook(key);
            const left = takeList(source, listId);
            const result: MovedList = {
                from,
                to: key,
                left,
                ...absorb(dest, left.list.name, left.notes),
            };
            return result;
        },
        unmoveList: async (moved) => {
            const source = projectBook(moved.from);
            const dest = projectBook(moved.to);
            const notes = moved.left.notes.map((was) => sentBack(dest, was, true));
            putList(source, { ...moved.left, notes });
            for (const back of moved.left.notes) takeOut(dest, back.id);
            const empty = !dest.notes.some((n) => n.list === moved.into);
            if (!moved.joined && empty && dest.lists.length > 1) removeList(dest, moved.into);
        },
    } satisfies Partial<FixtureNotes>;
}

/** A project's lists. */
function listCommands({ projectBook }: FixtureBooks) {
    return {
        addList: async (key, name) => {
            const b = projectBook(key);
            const added = pushList(b, name);
            b.openList = added.id;
            return { ...added };
        },
        renameList: async (key, id, name) => {
            const found = listOf(projectBook(key), id);
            found.name = name.trim();
            return { ...found };
        },
        deleteList: async (key, id) => takeList(projectBook(key), id),
        restoreList: async (key, deleted) => {
            const b = projectBook(key);
            putList(b, deleted);
            return snapshot(b);
        },
        openList: async (key, id) => {
            const b = projectBook(key);
            listOf(b, id);
            b.openList = id;
        },
    } satisfies Partial<NotesPort>;
}
