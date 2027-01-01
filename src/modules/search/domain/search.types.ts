import type { Highlight } from '@/shared/format/highlight-parts';
import type { ChangeMark } from '@/shared/git/change-mark';
import type { ProjectInfo } from '@/shared/projects/project-info';

/**
 * Wire contracts with the Rust backend (`src-tauri/crates/core/src/search/domain/contracts.rs`).
 * Change both sides together.
 */

/** What the command palette asks for, at every key typed. */
export interface SearchRequest {
    query: string;
    /** The project whose files are searched: the one on screen, none when all projects show. */
    projectId: string | null;
}

/** A project as the projects' list has it: its folders tell two of one name apart. */
interface ProjectMatch extends ProjectInfo {
    /** How well it matched, comparable with the query's other matches: the palette mixes them. */
    score: number;
    /** In the name. */
    highlights: Highlight[];
}

/** A file of the project searched: one git lists, or one deleted that the list has. */
interface FileMatch {
    path: string;
    /** Null when it did not change. */
    mark: ChangeMark | null;
    /** As `ProjectMatch.score`. */
    score: number;
    /** In the path. */
    highlights: Highlight[];
}

/** The files of a folder that matched best, and how many more did: what a note's `@` suggests. */
export interface FileMatches {
    files: FileMatch[];
    more: number;
}

/** Part of a note around the text found in it, on one line, `…` where cut. */
interface Snippet {
    text: string;
    highlights: Highlight[];
}

/**
 * A note of the project searched, or of any book at all projects, or a sub-task of one, holding
 * every word typed.
 */
interface NoteMatch {
    /** Its book: its project's id, or the Inbox's. */
    book: string;
    /** The note, or the one the sub-task found is in. */
    id: string;
    /** The sub-task found; null for the note itself. */
    subtask: FoundSubtask | null;
    /** The first line that is not blank of what was found. */
    title: string;
    /** As `ProjectMatch.score`. */
    score: number;
    /** In the title; none when the words are not all in it. */
    highlights: Highlight[];
    /** Where the first word is in the text, when they are not all in the title. */
    snippet: Snippet | null;
}

/** Which sub-task of a note was found, and that note's title, which its row says. */
interface FoundSubtask {
    id: string;
    noteTitle: string;
}

/**
 * The matches, best first in each group. Typed: the projects, with the notes of every book, when no
 * project is searched; a project's own files and notes when one is, no other project. With nothing
 * typed: every project, inside one too (where to go), no files or notes.
 */
export interface SearchResults {
    projects: ProjectMatch[];
    files: FileMatch[];
    /** The files that matched past the ones sent. */
    moreFiles: number;
    notes: NoteMatch[];
}

/** A line where the text searched is: its number, its text (cut around the first match when long,
 * `…` marking a cut) and where the text is in it. */
interface ContentLine {
    number: number;
    text: string;
    highlights: Highlight[];
}

/** A file's lines where the text searched is, in order. */
export interface ContentFile {
    path: string;
    lines: ContentLine[];
}

/** How a search in contents ended, once its files were all sent. */
export interface ContentEnd {
    /** More lines matched than were sent: the search stopped there. */
    more: boolean;
    /** A newer search, or the palette closing, stopped this one. */
    cancelled: boolean;
}
