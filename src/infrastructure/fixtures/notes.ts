import {
    INBOX_BOOK,
    type MovedList,
    type Note,
    type NotesPort,
    openNotes,
    type ProjectNotes,
    positionAt,
} from '@/modules/notes';
import { type FixtureCapturePort, fixtureCapture } from './capture.fixture';
import {
    absorb,
    addedNote,
    type Book,
    listOf,
    noteOf,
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
import { failure, newId, type Scenario } from './scenario';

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
 * or a project in the list, not its repository: a moved one's notes stay. `onTaken` opens the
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
        ...fixtureAgent(projects, book, commands.addNote),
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
function fixtureAgent(
    projects: FixtureProjects,
    book: FixtureBooks['book'],
    addNote: NotesPort['addNote'],
) {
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
            await addNote(project.id, book(project.id).openList, text);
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
        /** As the store's `project_only`: the Inbox has one list, never changed, and no done. */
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

/** A book's notes: read, written, done, in order. */
function noteCommands({ book, projectBook }: FixtureBooks) {
    return {
        getNotes: async (key) => snapshot(book(key)),
        addNote: async (key, listId, text) => ({ ...addedNote(book(key), listId, text) }),
        // as the backend, without renumbering: positions here never run out of room
        setNoteText: async (key, id, text) => {
            const found = noteOf(book(key), id);
            if (found.text !== text) {
                found.text = text;
                found.edited = Date.now();
            }
            return { ...found };
        },
        setNoteDone: async (key, id, done) => {
            const found = noteOf(projectBook(key), id);
            if ((found.done !== null) !== done) found.done = done ? Date.now() : null;
            return { ...found };
        },
        placeNote: async (key, id, listId, index) => {
            const b = projectBook(key);
            listOf(b, listId);
            const moved = noteOf(b, id);
            moved.position = positionAt(openNotes(b.notes, listId), id, index);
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
            const open = notes.filter((n) => n.done === null).length;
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
         * each list with notes, named after the project merged (`label`) when the other has its
         * name; then its book goes.
         */
        merge: (from, into, label) => {
            const source = projectBook(from);
            const dest = projectBook(into);
            for (const list of source.lists) {
                const notes = source.notes.filter((n) => n.list === list.id);
                if (notes.length === 0) continue;
                const lower = list.name.toLowerCase();
                const taken = dest.lists.some((l) => l.name.toLowerCase() === lower);
                absorb(dest, taken ? `${list.name} (${label})` : list.name, notes);
            }
            drop(from);
        },
        moveNote: async (from, id, key, target) => {
            const inbox = key === INBOX_BOOK;
            if (inbox && target.kind !== 'open') throw failure('unknown');
            const source = book(from);
            const dest = book(key);
            const moved = noteOf(source, id);
            const listId = targetList(dest, target);
            const placed: Note = {
                ...moved,
                list: listId,
                position: positionAt(openNotes(dest.notes, listId), id, 0),
                done: inbox ? null : moved.done,
            };
            takeOut(source, id);
            replace(dest, placed);
            return { to: key, note: { ...placed } };
        },
        unmoveNote: async (at, original, home) => {
            const giving = book(at);
            const back = book(home);
            listOf(back, original.list);
            const note = sentBack(giving, original, at === INBOX_BOOK);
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
            const notes = moved.left.notes.map((was) => sentBack(dest, was, false));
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
            const added = { id: newId(), name: name.trim() };
            b.lists.push(added);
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
