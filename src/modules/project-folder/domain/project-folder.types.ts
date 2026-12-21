/**
 * Wire contracts with the Rust backend
 * (`src-tauri/crates/core/src/project_folder/domain/repository/contracts.rs`). Change both sides together.
 */

import type { ChangeArea } from './change-area';

export type { ChangeArea };

export type ChangeKind =
    | 'added'
    | 'modified'
    | 'deleted'
    | 'renamed'
    | 'copied'
    | 'type-changed'
    | 'untracked'
    | 'conflicted';

export interface BranchStatus {
    /** Branch name, or null when HEAD is detached. */
    head: string | null;
    /** Abbreviated HEAD commit, or null before the first commit. */
    commit: string | null;
    upstream: string | null;
    ahead: number;
    behind: number;
}

/**
 * One changed path and its line counts, whatever compares it: a summary against HEAD (whatever the
 * path's areas), or a commit against its parent. Also how a row or a header shows any file.
 */
export interface FileChange {
    path: string;
    origPath: string | null;
    kind: ChangeKind;
    /**
     * null for binary files, and for files whose lines were not read: new files past the limits,
     * new files in a summary, files past a cut list.
     */
    additions: number | null;
    deletions: number | null;
    binary: boolean;
    /**
     * The git objects of the diff's sides, for an image's: a commit's parent's and its own; for a
     * staged file HEAD's and the index's, for an unstaged one the index's and null (the working
     * tree's file). null where a side has no file, and in a summary.
     */
    oldBlob: string | null;
    newBlob: string | null;
}

/** One file in one area. A file with both staged and unstaged edits appears twice. */
export interface ChangedFile extends FileChange {
    area: ChangeArea;
}

/**
 * Everything that differs from HEAD, staged or not. `files` counts every changed path, new files
 * included; the lines are those of tracked files, since a summary does not read new files.
 */
interface ChangeTotals {
    files: number;
    additions: number;
    deletions: number;
}

/** A repository at a glance: its row, the breadcrumb. */
export interface RepositorySummary {
    branch: BranchStatus;
    totals: ChangeTotals;
    /** git listed more changes than are read (`MAX_CHANGED_PATHS`, as VS Code): the file count stops there. */
    truncated: boolean;
}

/** Everything Files shows of a repository's changes, and the summary of the same git output. */
export interface RepositorySnapshot {
    files: ChangedFile[];
    summary: RepositorySummary;
}

export interface FileDiffRequest {
    path: string;
    origPath: string | null;
    area: ChangeArea;
    /** Every line of the file as context, for the whole-file view; otherwise three, as git's. */
    wholeFile: boolean;
}

/** A unified diff exactly as git prints it, of a changed file or of a file of a commit. */
export interface UnifiedDiff {
    text: string;
    /** Larger than `MAX_DIFF_BYTES`: cut at its last whole line. */
    truncated: boolean;
}

/** The lines one area of a file adds and removes, as `git diff -w` counts them. */
interface AreaLines {
    path: string;
    /** Staged or unstaged: untracked files are new, nothing in them is formatting. */
    area: Exclude<ChangeArea, 'untracked'>;
    additions: number;
    deletions: number;
}

/**
 * The staged and unstaged changes with whitespace and line endings ignored: what is left of each
 * file once its formatting-only lines are taken out. A file whose changes are all formatting is
 * not in `files`, as git leaves it out; nor is a binary file.
 */
export interface ChangesIgnoringWhitespace {
    files: AreaLines[];
    /** A read was cut: a file missing from `files` may be missing because of it. */
    truncated: boolean;
}

/** One commit of the graph: of HEAD's history or of its upstream's. */
export interface Commit {
    /** The full hash. */
    sha: string;
    /**
     * Its parents' full hashes, the first one first: none for a root commit, two or more for a
     * merge. A merge shows what it brought to its first parent, as VS Code does.
     */
    parents: string[];
    author: string;
    /** The author date, in seconds since the Unix epoch. */
    time: number;
    subject: string;
    /** The refs pointing at it the graph names: the branch checked out, its upstream, the tags. */
    refs: CommitRef[];
}

/** A ref the graph draws, on the commit it points at. */
export interface CommitRef {
    /** `main`, `origin/main`, `v1.2`; `HEAD` for a detached HEAD. */
    name: string;
    /** The branch checked out (or a detached HEAD), the branch it tracks, or a tag. */
    kind: 'head' | 'upstream' | 'tag';
}

/**
 * A page of the graph's commits, children before their parents: HEAD's history and its
 * upstream's, as VS Code's graph shows them by default.
 */
export interface RecentCommits {
    commits: Commit[];
    /** Older commits follow: the next page starts after these. */
    more: boolean;
}

/** A branch to switch to: one of the repository's, or a remote one no local branch tracks. */
export interface Branch {
    /** `main`; a remote one with its remote, `origin/feature`. */
    name: string;
    remote: boolean;
    /** HEAD is on it. */
    current: boolean;
}

/** The switch the user asked for; a remote branch makes the local branch that tracks it. */
export interface BranchSwitch {
    name: string;
    remote: boolean;
}

/** When a commit was made (seconds since the Unix epoch), and the lines it added and removed. */
interface CommittedLines {
    time: number;
    additions: number;
    deletions: number;
}

/**
 * The commits of the branch on screen since a time, newest first, merges left out: how much work
 * went into a project, day by day.
 */
export interface CommitActivity {
    commits: CommittedLines[];
    /** More commits were made since then than are read (`MAX_COMMITS`). */
    more: boolean;
}

/** A commit, and the parent it is compared with. */
export interface CommitRequest {
    sha: string;
    parent: string | null;
}

/** The files a commit changed, in git's order. */
export interface CommitFiles {
    files: FileChange[];
    /** The commit changed more files than are read (`MAX_CHANGED_PATHS`, as a snapshot). */
    truncated: boolean;
}

export interface CommitFileDiffRequest {
    commit: CommitRequest;
    path: string;
    origPath: string | null;
    /** Every line of the file as context, for the whole-file view; otherwise three, as git's. */
    wholeFile: boolean;
}

/** One entry of a folder in the Files panel's tree. */
export interface TreeEntry {
    /**
     * The name shown: a folder holding only one folder shares its entry with it, so a folder's
     * name may be several (`modules/changes`).
     */
    name: string;
    /** From the root, with `/` between names; for a shared entry, the deepest folder's. */
    path: string;
    folder: boolean;
    /**
     * Hidden by git's rules (or, without git, by `.gitignore` and `.ignore`): shown dimmed, as in
     * VS Code. Everything inside an ignored folder is ignored too.
     */
    ignored: boolean;
}

/** What a folder holds, folders first, each in the order of VS Code's explorer. */
export interface Directory {
    entries: TreeEntry[];
    /** Entries past the most a folder lists (`MAX_DIRECTORY_ENTRIES`). */
    more: number;
    /** The repository has more files than the tree shows (`MAX_TREE_PATHS`). */
    truncated: boolean;
}

/** One file of the tree and its last change on disk. */
export interface RecentFile {
    path: string;
    /** Milliseconds since the Unix epoch. */
    modified: number;
}

/** The files of a project's tree by their last change, newest first: the Files panel's Recent. */
export interface RecentFiles {
    files: RecentFile[];
    /** Older files past the most the list holds (`MAX_RECENT_FILES`). */
    more: number;
    /** The project has more files than the tree holds (`MAX_TREE_PATHS`). */
    truncated: boolean;
}

/**
 * The room a project's folder takes on disk, every file under it whatever ignore rules say, links
 * not followed (`FolderSize` in `src-tauri/crates/core/src/project_folder/domain/contracts.rs`).
 */
export interface FolderSize {
    bytes: number;
    /** The folders read. */
    folders: number;
    /** The entries that could not be read, left out of the sum. */
    unreadable: number;
    /**
     * Why the walk stopped before the end: at a limit of `SIZE_LIMITS`, or its folder left the
     * screen (another walk asked for); null when it read everything.
     */
    cut: 'timeLimit' | 'folderLimit' | 'cancelled' | null;
    /** How long the walk took. */
    millis: number;
}

/** A file as the Files panel shows it. */
export type FileContent =
    /** `truncated`: larger than `MAX_FILE_BYTES`, cut at its last whole line. */
    | { kind: 'text'; text: string; truncated: boolean }
    | { kind: 'binary' }
    /** A symbolic link, not followed: where it points, as git stores it. */
    | { kind: 'link'; target: string }
    /** A folder git lists as one entry: a submodule. */
    | { kind: 'folder' };

/**
 * A Markdown file as its preview shows it (`src-tauri/crates/core/src/project_folder/domain/preview/`): its
 * blocks, the footnotes last. Every block carries the file's line it starts on, from 1.
 */
/** A Mermaid diagram to draw, in the app's colors (`modules/diagram` in the backend). */
export interface DiagramRequest {
    source: string;
    colors: DiagramColors;
}

/**
 * The app's colors a diagram is drawn in, each a `--ui-*` token's value as the page has it
 * (`#rrggbb`, `rgb()`, `rgba()`); a translucent one is laid over `background`.
 */
export interface DiagramColors {
    dark: boolean;
    background: string;
    node: string;
    nodeBorder: string;
    /** A group of nodes (a subgraph, a composite state). */
    cluster: string;
    clusterBorder: string;
    text: string;
    /** Edges and arrows. */
    line: string;
    note: string;
    noteBorder: string;
    noteText: string;
    accent: string;
    accentSoft: string;
    /** Text on a series color: the light one on a dark color, the dark one on a light color. */
    onDark: string;
    onLight: string;
    /** A mind map's branches, a pie's slices, git branches, in turn. */
    series: string[];
}

/** What a Mermaid source gives: a diagram drawn, or why it does not read. */
export type Diagram = DrawnDiagram | InvalidDiagram;

/** An SVG that holds its font and runs nothing, shown as an image, its size in CSS pixels. */
export interface DrawnDiagram {
    kind: 'drawn';
    svg: string;
    width: number;
    height: number;
}

/** A source Mermaid does not read, `detail` in merman's words; null when no type of diagram. */
export interface InvalidDiagram {
    kind: 'invalid';
    detail: string | null;
}

export interface MarkdownDocument {
    blocks: MarkdownBlock[];
    /** Larger than `MAX_FILE_BYTES`: its first part only. */
    truncated: boolean;
}

export type MarkdownBlock =
    | { kind: 'paragraph'; line: number; content: MarkdownInline[] }
    /** The text of a tight list's item: a paragraph without a paragraph's spacing. */
    | { kind: 'plain'; line: number; content: MarkdownInline[] }
    /** `id`: its element's, prefixed so it is never one of the app's own. */
    | { kind: 'heading'; line: number; level: number; id: string; content: MarkdownInline[] }
    | { kind: 'quote'; line: number; alert: MarkdownAlert | null; blocks: MarkdownBlock[] }
    /** `start`: an ordered list's first number; null for bullets. */
    | { kind: 'list'; line: number; start: number | null; items: MarkdownListItem[] }
    | { kind: 'code'; line: number; language: string | null; lines: MarkdownCodeLine[] }
    /**
     * A ` ```mermaid ` block: its source as CommonMark reads it, which the preview draws; it has no
     * colors of its own, so a source that never draws shows as this text.
     */
    | { kind: 'diagram'; line: number; source: string }
    | {
          kind: 'table';
          line: number;
          align: MarkdownAlign[];
          head: MarkdownInline[][];
          rows: MarkdownInline[][][];
      }
    | { kind: 'rule'; line: number }
    | { kind: 'footnotes'; line: number; notes: MarkdownFootnote[] };

interface MarkdownListItem {
    line: number;
    /** A task list's item: checked or not. */
    task: boolean | null;
    blocks: MarkdownBlock[];
}

/**
 * A code block's line as the file has it, so its syntax colors are the file's own: the code starts
 * after `from` UTF-16 units.
 */
export interface MarkdownCodeLine {
    number: number;
    text: string;
    from: number;
}

interface MarkdownFootnote {
    number: number;
    line: number;
    /** How many times the text refers to it, each with a link back. */
    references: number;
    blocks: MarkdownBlock[];
}

export type MarkdownAlert = 'note' | 'tip' | 'important' | 'warning' | 'caution';

export type MarkdownAlign = 'none' | 'left' | 'center' | 'right';

export type MarkdownInline =
    | { kind: 'text'; text: string }
    | { kind: 'code'; text: string }
    | { kind: 'emphasis'; content: MarkdownInline[] }
    | { kind: 'strong'; content: MarkdownInline[] }
    | { kind: 'strikethrough'; content: MarkdownInline[] }
    /** Without a target (a scheme not allowed), its text alone. */
    | {
          kind: 'link';
          target: MarkdownTarget | null;
          title: string | null;
          content: MarkdownInline[];
      }
    | { kind: 'image'; target: MarkdownTarget | null; alt: string; title: string | null }
    | { kind: 'break' }
    /** The `nth` reference, from 1, to footnote `number`. */
    | { kind: 'footnoteRef'; number: number; nth: number };

/** Where a link or an image leads, resolved by the backend: the frontend never parses a URL. */
export type MarkdownTarget =
    /** An element of the same document, by its id. */
    | { kind: 'anchor'; id: string }
    /** A file of the project's tree, with an element of it to scroll to. */
    | { kind: 'file'; path: string; anchor: string | null }
    /** A path inside the project that is not a file of its tree. */
    | { kind: 'missing'; path: string }
    /** `http`, `https` or `mailto`: opened outside the app; never loaded as an image. */
    | { kind: 'web'; url: string }
    /** An image written into the file. */
    | { kind: 'data'; url: string };

/** A file's size and last change (ms since the epoch): an image's URL carries it. */
export interface FileStamp {
    size: number;
    modified: number;
}

/** Which bytes an image's URL loads: the tree's file as its stamp says, or a git object's. */
export type ImageSource = { kind: 'file'; stamp: FileStamp } | { kind: 'blob'; blob: string };

/** One version of a file: the two sides of a diff, or the file the Files panel shows. */
export type FileVersion =
    | { kind: 'worktree' }
    | { kind: 'index' }
    | { kind: 'head' }
    /** A commit's parent is a commit too. */
    | { kind: 'commit'; sha: string };

/** The syntax colors of some lines of one version of a file. */
export interface SyntaxRequest {
    path: string;
    version: FileVersion;
    /** The first line asked for, from 1. */
    first: number;
    /** At most 2,048. */
    count: number;
}

/** What a part of a line is, for its color (One Dark, One Light). */
export type SyntaxTone =
    | 'comment'
    | 'string'
    | 'escape'
    | 'literal'
    | 'constant'
    | 'keyword'
    | 'operator'
    | 'function'
    | 'type'
    | 'tag'
    | 'attribute'
    | 'property'
    | 'parameter'
    | 'title'
    | 'link'
    | 'inserted'
    | 'deleted';

/**
 * One line's colors: each colored part's start and end (UTF-16 offsets), in order. `check` hashes
 * the line's text (`lineCheck`): a line is colored only when its own text has the same.
 */
export interface LineColors {
    check: number;
    spans: [start: number, end: number, tone: SyntaxTone][];
}

/**
 * The colors of the lines asked for, fewer past the end of the file; none when the file has no
 * grammar, or is binary, missing or too large.
 */
export interface SyntaxColors {
    /** Larger than `MAX_COLORED_BYTES`: shown without colors. */
    tooLarge: boolean;
    lines: LineColors[];
}

/**
 * What a project's folder is, found where it is read and never stored (`FolderKind` in
 * `src-tauri/crates/core/src/project_folder/domain/mod.rs`): a repository, or a folder without git.
 */
export type FolderKind = 'repository' | 'plain';

export const FOLDER_CHANGED_EVENT = 'folder-changed';

export interface FolderChangedEvent {
    /**
     * 6 tells a change only to ignored paths; 5 names the folder by its id; 4 told a change of
     * kind; 3 brought the paths that changed; 2 named the project by its id, 1 by its root.
     */
    version: 6;
    folderId: string;
    /** The index, HEAD or refs changed too: only then may the recent commits have. */
    gitDir: boolean;
    /**
     * The working tree's files or folders that changed, relative to the root with `/`; `null` when
     * any may have (too many, git could not tell which are ignored, or a name is not UTF-8).
     */
    paths: string[] | null;
    /**
     * A `.git` came or went at the root: the folder is now the other kind, and what was read of it
     * is dropped rather than read again.
     */
    kindChanged: boolean;
    /**
     * Only paths git ignores changed, shown in Files (in an ignored folder read, or an ignored
     * file in a folder that shows): only what lists or shows them is read again.
     */
    ignored: boolean;
}
