# Files

The one panel of a folder's files: a sidebar of two views, Files, the tree (`files-tree.md`), and a
repository's Git (`changes.md`, `history.md`) or any other folder's Recent (`without-git.md`); the
viewer beside it.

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

## How it is built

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
