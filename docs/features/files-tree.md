# The tree

A folder's files as Files shows them (`files.md`): what the tree lists and how it looks, a repository's
filter, how it is read and kept. A folder without git: `without-git.md`.

## Behaviour

- Tree as VS Code's: folders first, compact folders, change colors (amber, green new; a file takes
  its working tree's change, a folder the strongest inside) with words in the tooltip, never a
  horizontal scrollbar; collapse-all. No staging mark: the list tells the area.
- Deleted files in their folder, struck through in red; a folder deleted whole shows as a folder
  holding them; a folder holding only deletions takes the modified color.
- Filter on: only the changed files and the folders above them, compacted as in the whole tree;
  ignored entries and a large folder's count of the rest hidden; a clean repository says "No
  changes". The folders holding changes open as the folder's tree first shows in the session and
  as the filter turns on; otherwise each keeps its state across the filter.
- What the rules hide shows dimmed, as in VS Code (`--ui-text-muted`, "ignored" in the tooltip).
  An opened ignored folder lists what it holds, all dimmed, no compact folders (that would read
  every folder listed). Ignored files open in the viewer; the palette, Recent and the searches
  leave them out, as VS Code's search does.
- Changes under ignored paths show only where the tree shows them: in an opened ignored folder,
  an ignored file edited, an ignored entry coming or going. A build writing a closed `target/`
  costs nothing.

## How it is built

- List: `git ls-files -z --cached --others --exclude-standard` minus `--deleted`, and the ignored
  entries, `--others --ignored --exclude-standard --directory` (an ignored folder as one entry),
  the three in parallel; without git a walk (`without-git.md`). At most 200,000 files. The kind
  is read at each tree read.
- An ignored folder (`FileTree::in_ignored_folder`): `FolderBackend::entries` read at each
  `get_directory`, never kept, not through a link (`project_folder/domain/tree/ignored.rs`);
  recorded as opened while the tree is kept, and on Linux watched (`WatchedFolders::add_opened`).
- `FileTree` (Rust) sorts as VS Code (folders first, case ignored, numbers by value) and resolves
  compact folders; `get_directory` serves one folder from memory, at most 10,000 entries plus a
  count, with the deleted paths below it that the list's snapshot has laid in (`FileTree::directory`:
  order, compaction and limit as any entry's; a path the tree has, or under an ignored folder,
  skipped). A folder's query is keyed by those paths: a deletion coming or going reads again only
  the folders above it, the newest read shown meanwhile. The filter reads nothing: it hides rows
  by the change marks (`treeRows`). The tree reads only while it shows. Measured (release, warm
  cache): a 4,365-file Rust repository 49 ms with git, walked 22 ms; a folder 3 µs; Sidekyk 18 ms
  with git, walked 6 ms.
- Only the tree of the project on screen is cached, read on first request, never at level 0. A
  batch drops it when the git dir changed, a path not ignored appeared or disappeared
  (`may_have_changed`: `stat` against the tree) or an ignored entry did where the tree shows
  (`FileTree::ignored_changes`, no git run); a batch marked while hidden and a project switch
  too. Changes to ignored paths alone go as `ignored: true` (`../architecture.md`, Data flow). A read
  racing a change is not kept. Without git the same: walked again, not patched from batches.

## Decisions

- Tree from `git ls-files`, what `.gitignore` hides dimmed as VS Code's explorer
  (`explorer.excludeGitIgnore` off); deleted tracked files laid in from the snapshot at each
  folder's read, so tree and list agree by construction, with no git run more. Ignored
  entries at their top only, read further when opened, as Zed loads ignored folders: a
  `node_modules/` costs one entry until opened. A read-only tree on the virtualizer, no tree
  library. The backend keeps the list and serves the open folders, so the payload is what is open.
- Never shown, with or without git (`project_folder::domain::ALWAYS_HIDDEN`): version control's
  own folders (`.git`, `.hg`, `.svn`, `.jj`, `.sl`, `.repo`, `CVS`) and the files the OS leaves
  (`.DS_Store`, `Thumbs.db`).
