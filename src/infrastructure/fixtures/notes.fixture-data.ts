import { INBOX_BOOK, type Note, type NoteStatus, type Subtask } from '@/modules/notes';
import { REPOSITORY_IMAGES } from './fixture-files';
import { newId } from './new-id';
import type { Book } from './note-books.fixture';
import type { FixtureNoteImages } from './note-images.fixture';
import { TOPIC_PROJECT } from './projects.fixture-data';
import { FIXTURE_REPOSITORY } from './review.fixture-data';
import { type Scenario, scenarioData } from './scenario';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const LONG_ANSWER = `Here is how I would restructure the watcher, step by step.

1. Keep one watcher per repository, but coalesce events per directory instead of per file. During a checkout of 2,000 files that is a few dozen events instead of thousands.
2. Drop events for ignored paths before they reach the coalescer: today they are filtered after, so they still wake the thread.
3. Debounce at 120 ms, not 300: the snapshot itself takes 40 ms on the large fixture, so the user waits less and the CPU cost is the same.
4. On macOS, FSEvents already batches; the extra timer only matters on Linux and Windows.

What I would not change:
- the snapshot itself, it is already bounded;
- the lock-free status calls (GIT_OPTIONAL_LOCKS=0).

If you want, I can measure steps 1 and 2 with backend_timings before touching anything.`;

/** Taller than the window in a column of the board: whole, it scrolls inside its card. */
const LONG_REPORT = `Where the time goes, from an edit to the screen

${LONG_ANSWER}

What I measured, on the large fixture, ten runs each:
- one file saved: 41 ms from the event to the snapshot, 12 ms more to the screen;
- a checkout of 2,000 files: 1,900 events, 31 wakeups, 0.9 s of CPU;
- the same with the events coalesced per directory: 44 events, 3 wakeups, 0.2 s of CPU;
- a build writing to an ignored folder: 600 wakeups that end in nothing.

What each step would change:
1. The watcher alone: nothing else reads its events, so its tests are enough.
2. The order of two filters. The ignored folders open in Files still need theirs, so that list has to be asked before an event is dropped, not after.
3. One number, and its two tests.

What could go wrong: a network share that reports a directory once for many files. The snapshot reads the whole tree anyway, so nothing would be missed, only seen a little later.

The next thing to look at is the build: 600 wakeups for nothing are most of what the app costs while an agent works.`;

const HERO = { ...REPOSITORY_IMAGES['public/hero.png'], width: 640, height: 360 };
const LOGO = { ...REPOSITORY_IMAGES['public/logo.png'], width: 128, height: 128 };

/** A note of the mock. */
interface NoteRow {
    text: string;
    /** To do, unless it says so. */
    status?: NoteStatus;
    /** How long ago its text last changed. */
    age: number;
    /** How long ago its status began, when not with its text. */
    began?: number;
    images?: readonly (typeof HERO)[];
    subtasks?: readonly SubtaskRow[];
}

/** A sub-task of one: its text alone, to do, or with the rest of what it has. */
type SubtaskRow =
    string | { text: string; status?: Subtask['status']; images?: readonly (typeof HERO)[] };

const done = (text: string): SubtaskRow => ({ text, status: 'done' });

/** The notes of the scenario's project: some in each column of its board, To do past its height. */
const REVIEW_NOTES: readonly NoteRow[] = [
    {
        text: 'Palette with 10k files: does it stay under 16 ms per keystroke?',
        age: 20 * MINUTE,
    },
    {
        text: `Shipping is added twice when a coupon is used
src/cart/total.ts:12 adds it to the total, then src/cart/shipping.ts adds it again for an order over the free limit. Seen with the coupon of the README (@README.md), not without. The rule is written at https://example.com/shop/shipping-rules.`,
        age: 2 * HOUR,
    },
    {
        text: 'Esc inside a note should leave the note, not zoom out',
        age: 26 * HOUR,
        images: [HERO],
    },
    {
        text: 'Golden rule: measure before and after, nothing runs while idle, every dependency is discussed first, no work for what nobody sees',
        age: 2 * DAY,
    },
    {
        text: `Wide scrollbar setting
Read the setting once, at the first paint, and again only as it changes. The width goes in a variable on the root, so no list has to know about it.`,
        age: 3 * DAY,
        status: 'in_progress',
        began: 35 * MINUTE,
    },
    {
        text: 'Coalesce the events of the watcher per directory',
        age: 4 * DAY,
        status: 'in_progress',
        began: 2 * DAY,
        subtasks: [
            done('Count the wakeups of a checkout of 2,000 files'),
            done('macOS: FSEvents already batches'),
            {
                text: `Linux: one timer per watched root, not one per directory
inotify tells of every file on its own. The timer starts with the first event and ends 120 ms later, whatever comes meanwhile: @src/cart/total.ts saved twice is one event.`,
                status: 'in_progress',
                images: [HERO],
            },
            'Windows: the same timer, tried on a network share that reports a directory once for many files',
            'The numbers in the docs',
        ],
    },
    {
        text: `Which folder opens first?
Both work: the one left open, as now, or the first of the project. The first is steadier for an agent, which never sees what is open; the one left open is what you expect coming back to a project after a week. I would keep it as it is. Do you agree?`,
        age: 50 * MINUTE,
        status: 'question',
    },
    {
        text: `Order of the search's results
Changed: a file whose name starts with the query comes before one that has it inside.
Checked: the 12 cases of the palette's tests, and by hand with "total" and "cart".`,
        age: 3 * HOUR,
        status: 'to_confirm',
        images: [LOGO, HERO],
    },
    {
        text: 'Remember the width of the sidebar',
        age: 3 * DAY,
        status: 'done',
        began: DAY,
    },
    {
        text: 'Try `[`/`]` against the overview for switching',
        age: 4 * DAY,
        status: 'done',
        began: 2 * DAY,
        subtasks: [done('On an Italian keyboard'), done('On a US one'), 'With the overview open'],
    },
    {
        text: '"Coalescing events per directory instead of per file would cut wakeups during a large checkout, at the cost of one extra status call."',
        age: 3 * HOUR,
    },
    { text: LONG_ANSWER, age: 5 * HOUR },
    {
        text: 'Panels as modules behind one contract: app composes them, modules never import each other',
        age: 6 * DAY,
        subtasks: [
            done('The contract'),
            done('Overview'),
            done('Changes'),
            done('Files'),
            done('Search'),
            done('Notes'),
            done('Branches'),
            { text: 'Preview', status: 'in_progress' },
            'History',
            'Settings',
            'The check that no module imports another',
            'The docs',
        ],
    },
    { text: LONG_REPORT, age: 2 * HOUR, status: 'to_confirm' },
    {
        text: 'Log the snapshot duration at debug, not info: it runs on every change',
        age: 40 * MINUTE,
    },
    {
        text: 'One span per git command, with its exit code and how long it took',
        age: 2 * HOUR,
    },
    {
        text: 'Bump the version in Cargo.toml and package.json together',
        age: DAY,
    },
    { text: 'A first-run hint for the palette, once', age: 2 * DAY },
    {
        text: 'Level 0 within one frame on 40 projects',
        age: 3 * DAY,
        subtasks: ['macOS', 'Linux', 'Windows'],
    },
    {
        text: 'A dimmed row for a project not opened in a month',
        age: 5 * DAY,
    },
    { text: 'Check the splitter cursor on WebView2', age: 6 * DAY },
];

/** The Inbox's notes in `review` and `clean`, newest first. */
const INBOX_NOTES: readonly NoteRow[] = [
    {
        text: 'Ask whether the WSL helper needs its own log file',
        age: 15 * MINUTE,
        images: [LOGO, HERO],
    },
    { text: 'Dentist on Thursday, 9:30: move the standup', age: 3 * HOUR },
    {
        text: '"Keep the watcher per repository and coalesce per directory" (from the agent, to try on the large fixture)',
        age: 28 * HOUR,
    },
    {
        text: "For Saturday's dinner",
        age: 3 * DAY,
        subtasks: [done('Olive oil'), 'Bread', 'Four lemons', 'Ice, on the way back'],
    },
];

/** The notes of a project without folder, on a topic. */
const TOPIC_NOTES: readonly NoteRow[] = [
    {
        text: 'Reread the section on related work: too long',
        age: 26 * HOUR,
    },
    { text: 'Ask Prof. Rossi about the second dataset', age: 2 * DAY },
    {
        text: 'Fix the figure numbering',
        age: 5 * DAY,
        status: 'done',
        began: 3 * DAY,
    },
    {
        text: 'Lamport, "Time, Clocks, and the Ordering of Events"',
        age: 4 * DAY,
    },
    {
        text: 'Kleppmann, chapter 9',
        age: 9 * DAY,
        status: 'done',
        began: 6 * DAY,
    },
    {
        text: 'Brewer, "CAP twelve years later"',
        age: 12 * DAY,
        status: 'done',
        began: 8 * DAY,
    },
];

/** A book filled from rows of the mock, in their order from the top. */
function bookOf(key: string, rows: readonly NoteRow[], images: FixtureNoteImages): Book {
    const now = Date.now();
    const subtaskOf = (row: SubtaskRow): Subtask => {
        const {
            text,
            status = 'todo',
            images: files = [],
        } = typeof row === 'string' ? { text: row } : row;
        return { id: newId(), text, status, images: files.map(images.served) };
    };
    const notes = rows.map(
        (row, index): Note => ({
            id: newId(),
            position: index,
            text: row.text,
            edited: now - row.age,
            statuses: [{ status: row.status ?? 'todo', since: now - (row.began ?? row.age) }],
            images: (row.images ?? []).map(images.served),
            subtasks: (row.subtasks ?? []).map(subtaskOf),
        }),
    );
    return { key, notes };
}

const LARGE_STATUSES = ['todo', 'todo', 'question', 'in_progress', 'done'] as const;

/** In `large`, a thousand notes on the board: its columns need their cards virtualized. */
function largeRows(): readonly NoteRow[] {
    return Array.from(
        { length: 1000 },
        (_, n): NoteRow => ({
            text:
                n % 7 === 0
                    ? `${n}: ${LONG_ANSWER}`
                    : `Note ${n}: try the change on the large fixture`,
            age: n * MINUTE,
            status: LARGE_STATUSES[n % LARGE_STATUSES.length],
        }),
    );
}

/** The mock's rows for a book in `scenario`. */
function rowsFor(scenario: Scenario, book: string): readonly NoteRow[] {
    if (book === INBOX_BOOK) {
        return scenario === 'review' || scenario === 'clean' ? INBOX_NOTES : [];
    }
    if (book === TOPIC_PROJECT.id) return TOPIC_NOTES;
    const data = book === FIXTURE_REPOSITORY.id ? scenarioData(scenario) : null;
    if (data === null) return [];
    return data === 'large' ? largeRows() : REVIEW_NOTES;
}

/**
 * The notes a book starts with in `scenario`: the scenario's project with the mock's notes, the
 * Inbox with a few in `review` and `clean`, the project without folder with its topic's, any other
 * book with none. Their images are kept in `images`.
 */
export function initialNotes(scenario: Scenario, book: string, images: FixtureNoteImages): Book {
    return bookOf(book, rowsFor(scenario, book), images);
}
