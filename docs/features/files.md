# Files

The one panel of a folder's files: a sidebar, a repository's changes as a list (`changes.md`) or
its tree, any other folder's tree or Recent (`recent.md`), and the viewer beside it.

## Behaviour

- Sidebar header: a title ("8 changed" in the list and the filtered tree, a file in two groups
  counted once; "Files" in the whole tree; "Recent"), the view switch as icons, in a repository's
  tree the filter (on/off), in the tree collapse-all; switch and filter hidden while a commit is
  open (`history.md`). One width for every view, in a tile and full screen.
- A repository's view (list or tree) and filter: one choice for the app, in the settings
  (`repositoryView`, `onlyChanged`), changed only from the panel; first run the list, the filter
  on. A folder without git: tree or Recent per project for the session.
- Tree as VS Code's: folders first, compact folders, change colors (amber, green new; a file takes
  its working tree's change, a folder the strongest inside) with words in the tooltip, never a
  horizontal scrollbar; collapse-all. No staging mark: the list tells the area.
- Deleted files in their folder, struck through in red; a folder deleted whole shows as a folder
  holding them; a folder holding only deletions takes the modified color.
- Filter on: only the changed files and the folders above them, compacted as in the whole tree;
  ignored entries and a large folder's count of the rest hidden; a clean repository says "No
  changes". The folders holding changes open as the project's tree first shows in the session and
  as the filter turns on; otherwise each keeps its state across the filter.
- What the rules hide shows dimmed, as in VS Code (`--ui-text-muted`, "ignored" in the tooltip).
  An opened ignored folder lists what it holds, all dimmed, no compact folders (that would read
  every folder listed). Ignored files open in the viewer; the palette, Recent and the searches
  leave them out, as VS Code's search does.
- A repository's Files is the main tile, sidebar and viewer; a folder without git's tile is the
  tree alone, a file picked opening Files full screen (click, `Space`, `↵`; `j`/`k` move the file
  `↵` opens). In a tile a file moved to is the one shown; full screen `↵` opens it.
- One selection across views, as VS Code's explorer follows the editor: the list selects the file,
  the tree reveals it (a deleted one too), Recent selects it; switching view keeps it. A file
  picked in the tree opens its working tree's diff when staged and changed again. The filter
  turned on with an untouched file open keeps it in the viewer, no row selected, `j`/`k` from the
  top. "Show in tree" on the open file of the list: the tree, the file revealed (the filter off
  for an untouched one). A commit's file leaves the tree alone.
- Viewer: a change in the diff's view (`changes.md`), an untouched file as its text ("Unchanged"
  in a repository): files of the tree, ignored ones included, the first 2 MiB, notices for binary,
  link and submodule, links never followed; the same rows and copy as diffs. Markdown, SVG and images
  show as they read too (`previews.md`).
- A folder without git: no change colors. Dimmed: what `.gitignore` and `.ignore`
  files say (each for its folder and below, `.ignore` first) and git's global excludes. VCS
  folders and OS files never show, with or without git (Decisions). Dot files show. After a
  `git init` the tree is git's, so what only `.ignore` hid shows undimmed, and a tracked file an
  ignore rule matches is in git's tree undimmed but dimmed in the walk's.
- Changes under ignored paths show only where the tree shows them: in an opened ignored folder,
  an ignored file edited, an ignored entry coming or going. A build writing a closed `target/`
  costs nothing.

## How it is built

- List: `git ls-files -z --cached --others --exclude-standard` minus `--deleted`, and the ignored
  entries, `--others --ignored --exclude-standard --directory` (an ignored folder as one entry),
  the three in parallel. Without git,
  `FolderBackend::walk` (`project_folder/infrastructure/folder_walk.rs`, `ignore`'s parallel `WalkBuilder`,
  8 threads at most), links listed, not followed; each folder entered is also read, and what it
  holds that the walk left out is ignored (`ignore`'s matcher is not meant for a walk), none past
  the limit. At most 200,000 files; past that a walk may keep different files each time.
  The kind is read at each tree read.
- An ignored folder (`FileTree::in_ignored_folder`): `FolderBackend::entries` read at each
  `get_directory`, never kept, not through a link (`project_folder/domain/tree/ignored.rs`); recorded as opened
  while the tree is kept, and on Linux watched (`WatchedFolders::add_opened`).
- `FileTree` (Rust) sorts as VS Code (folders first, case ignored, numbers by value) and resolves
  compact folders; `get_directory` serves one folder from memory, at most 10,000 entries plus a
  count, with the deleted paths below it that the list's snapshot has laid in (`FileTree::directory`:
  order, compaction and limit as any entry's; a path the tree has, or under an ignored folder,
  skipped). A folder's query is keyed by those paths: a deletion coming or going reads again only
  the folders above it, the newest read shown meanwhile. The filter reads nothing: it hides rows
  by the change marks (`treeRows`). The tree reads only while it shows. Measured (release, warm cache): a 4,365-file Rust repository 49 ms with git, walked
  22 ms; a folder 3 µs; Sidekyk 18 ms with git, walked 6 ms. The ignored list runs beside the
  others, in parallel.
- Only the tree of the project on screen is cached, read on first request, never at level 0. A
  batch drops it when the git dir changed, a path not ignored appeared or disappeared
  (`may_have_changed`: `stat` against the tree) or an ignored entry did where the tree shows
  (`FileTree::ignored_changes`, no git run); a batch marked while hidden and a project switch
  too. Changes to ignored paths alone go as `ignored: true` (`architecture.md`, Data flow). A read
  racing a change is not kept. Without git the same: walked again, not patched from batches.
- `get_file_content`: files of the tree, ignored ones included (`FileTree::shows_file`).
  `read_entry` refuses a path through a linked folder, gives a link's target unfollowed, a
  submodule as a folder, a file's first 2 MiB cut at a whole line (binary by NUL).
- Selection (`domain/selection.ts`, one per project, kept for the session): a changed file by key,
  or a path shown as a change while it is one, the first in the list's order (`changeOf`).

## Decisions

- Tree from `git ls-files`, what `.gitignore` hides dimmed as VS Code's explorer
  (`explorer.excludeGitIgnore` off); deleted tracked files laid in from the snapshot at each
  folder's read, so tree and list agree by construction, with no git run more. Ignored
  entries at their top only, read further when opened, as Zed loads ignored folders: a
  `node_modules/` costs one entry until opened. A read-only tree on the virtualizer, no tree
  library. The backend keeps the list and serves the open folders, so the payload is what is open.
- Without git: `ignore` 0.4 (ripgrep's walker and matcher), chosen by the maintainer
  over `walkdir` plus our own parser, `jwalk`, `gix`'s dirwalk. Found paths go to one list under a
  lock: as fast as per-thread lists merged at the end; a channel to a collector (ripgrep's
  `--files`) 10-25% slower; one thread 3-13x slower.
- A folder without git walked again on a file added or removed, as `ls-files` runs
  again: one path for both kinds, until a measure asks otherwise.
- Rules as Zed (every `.gitignore` it meets); never shown (`project_folder::domain::ALWAYS_HIDDEN`): version
  control's own folders (`.git`, `.hg`, `.svn`, `.jj`, `.sl`, `.repo`, `CVS`) and the files the
  OS leaves (`.DS_Store`, `Thumbs.db`).
