# Files

The one panel of a folder's files: a sidebar of two views, Files, the tree, and a repository's
Git (`changes.md`, `history.md`) or any other folder's Recent (`without-git.md`); the viewer beside
it.

## Behaviour

- The sidebar runs the panel's whole height; the viewer's header (the file shown, its view, copy)
  is over the viewer only, as an editor's tabs beside its sidebar.
- Two views, as VS Code's Source Control and Explorer and Zed's git and project panels, switched
  by segments at the start of the sidebar's head, which name it; Files' buttons at the head's end
  (a repository's filter, on/off, and collapse-all), Git's none. A view changes the context;
  inside one nothing comes or goes. "Git", not "Changes": the viewer's "Changes | Full file" sits
  beside it. One width for every view; at the least (160 px) the segments and the buttons still
  fit.
- A repository's view and filter: one choice for the app, in the settings (`repositoryView`:
  `list` for Git, `tree` for Files; `onlyChanged`), changed only from the panel; first run Files,
  the whole tree (the filter off: the changes have their view). A folder without git: its own view
  for the session, Files first.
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
- In the list a file moved to (`j`/`k`) is the one shown; in the tree and Recent a click, `Space`
  or `↵` opens it.
- Only the user changes the file shown, whatever an agent does meanwhile: one picked stays as it
  is staged, in its view and on the place read, and once committed, then an untouched file. Until
  one is picked it is the first change, which stays as others come before it. The row selected
  stays in view as rows come and go around it; a list scrolled away from it stays where it is.
- One selection across views, as VS Code's explorer follows the editor: the list selects the
  file, the tree reveals it (a deleted one too), Recent selects it; switching view keeps it,
  revealed in the view switched to. A file picked in the tree opens its working tree's diff when staged and
  changed again. The filter turned on with an untouched file open keeps it in the viewer, no row
  selected, `j`/`k` from the top. The viewer's header has no way to the tree. A commit is the Git
  view's: Files shows the working tree, the commit kept for Git until `×`/`Esc` there.
- Viewer: a change in the diff's view (`changes.md`), an untouched file as its text ("Unchanged"
  in a repository), notices for binary, link and submodule; the same rows and copy as diffs.
  Markdown, SVG and images show as they read too (`previews.md`). Long lines, the scrollbar, find
  and the lines selected: `viewer.md`.
- A folder without git: its tree walked, dimmed by its ignore files, no change colors
  (`without-git.md`). VCS folders and OS files never show, with or without git (Decisions).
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
- `get_file_content`: files of the tree, ignored ones included (`FileTree::shows_file`).
  `read_entry` refuses a path through a linked folder, gives a link's target unfollowed, a
  submodule as a folder, a file's first 2 MiB cut at a whole line (binary by NUL).
- The viewer's header is Files' own row, the panes' `FileHeader` put in it through a portal; it
  shows only while a file is shown (`:empty` hides it). The sidebar's head and it share a height
  (`HEAD_ROW`), so they line up. The segments are `shared/ui/Segments.tsx`, the viewer's too.
- Selection (`domain/selection.ts`, one per folder, kept for the session): none picked yet
  (`first`, with the change shown so far), a change in its area, or a path, shown as a change while
  it is one. A change that left its area shows in the one it is in, the first in the list's order
  (`changeOf`), under the key it was picked with (`changeKey`), which its view and the list's
  scroll follow (`useVirtualRows`).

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
