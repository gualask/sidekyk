# Projects

A project is a name, its notes and none, one or several folders, each a repository or a folder
without git, one on screen (`project-folders.md`). Several projects, one on screen; how level 0
shows them: `overview.md`.

## Behaviour

- New project: the button over the projects at level 0 opens one dialog for everyone: Name and
  Folders (optional; "None" until Add folder…), Create disabled while the name is blank. A folder
  inside a repository becomes the repository's root, any other is taken as it is; the
  first one's name fills an empty name. Another project's folder is said under them, with Open; a
  folder above repositories asks what it becomes (`project-folders.md`). Create opens the new
  project at level 1; one without folder, its row with a new card's box over it (`note-box.md`).
- Edit from the ⋯ of the project's notes' header (`notes.md`): name, avatar and folders (`project-folders.md`); two projects may share
  a name.
- Avatar, at level 0 and in the palette: one or two letters on one of 10 colors, the same in both
  themes, each 4.6:1 at least under its white letters. A new project takes the color fewest
  projects have, the first on a tie, so none repeats while one is free. The letters come from the
  name: the first of its first and last words (`my-shop-api` MA), else a word's first letter and
  the capital of its second hump (`SideKyk` SK), else its first letter (`shop` S). Edit changes the
  color (10 swatches) and writes one or two letters or digits in place of the name's (blank: the
  name's again), as `SW` for the WSL clone of `shop`.
  Remove from the same ⋯: the folder is untouched, the notes are exported or deleted first
  (`note-storage.md`).
- `sidekyk <folder>` opens the project of that folder, showing it, adding one named after it if
  none (above repositories it asks: `project-folders.md`); one that cannot be opened is
  told in a toast ("Could not open shop"), with why, as the New project dialog tells it.
- What a folder is: a repository when a `.git` (folder, or file for worktrees and
  submodules) is at its root, else a folder without git. Never stored: `git init` or `.git`
  removed changes the panel and the row while the app runs (`workspace.md`). A linked worktree's watch sees
  its own git dir, not the refs it shares with the main one: a fetch or a commit from elsewhere
  shows at its next change.
- A folder moved or deleted: problem `folder_missing` with Locate… (the project follows the
  folder, which keeps its id; the project its name and notes) and Remove. Another project's folder is refused with
  a toast and Open.

## How it is built

- Identity: `{ id, name, folders, avatar }`, the avatar `{ color, letters }` (`letters` null for the
  name's); the folders: `project-folders.md`. Everything of a project (its notes) is keyed by `id`,
  made once (16 random hex digits, `shared/id.rs`), whose form the frontend never reads. Stored in
  this same form in app data beside the settings, read whole (one that does not read:
  `../backend.md`); changes run in one mutation scope, in order.
- A folder is one project's: `ProjectList::at` finds a project by place (`Location::same_place`:
  roots by component, case ignored on macOS and Windows, the distro too). Places are compared only
  in `projects/domain/place.rs`, also for an export inside a project (`holds`).
- Opening a folder (`resolve_folder`, `project_folder/domain/open.rs`): its real path (links resolved on
  Unix, as the watcher reports; as given on Windows); the nearest folder at or above it with a
  `.git` is a repository, its root from `git rev-parse --show-toplevel`, or that folder when git
  fails; no `.git`, the folder itself and no git runs (on macOS without the Command Line Tools
  `/usr/bin/git` asks to install them).
- Kind (`get_folder_kind`, `project_folder::domain::folder_kind`, no git): `folder_missing` for a folder gone,
  else whether `.git` is at the root. One query for the rows and level 1 (`useFolderKind`); a kind that
  cannot be read counts as a repository, its panel and problems telling why. A change of kind
  comes from the watcher (`kind_changed`) and resets the folder's queries.
- Dialogs (`NewProjectDialog` in the overview, `EditProjectDialog` from the app, lazy):
  `choose_project_folder` picks a folder and says what it is (`FolderChoice`: `Usable { path,
  name, location, repositories }`, `InProject { id, name }`), changing nothing; `create_project`
  checks the folders again; `edit_project` stores the name and the avatar only (`Avatar::checked`,
  as `writtenLetters` in the projects module). Failures show in the dialog.
- Locate… (`relocate_folder`): the folder resolves as a new project's and replaces the folder's
  place, its id kept; another project's is `FolderChange::InProject`. The frontend reads the folder
  again (`useReadFolderAgain`).
- Without folder: no folder to name, never routed, watched or summarized. A folder without git is routed and watched, never
  asked for a snapshot, summary, diff or commits.

## Decisions

- One container, the project: not global notes beside projects (two navigations, two
  places for a note); lists are topics inside it, the Inbox the one place outside. The panel
  comes from what a project has, never from a template the user picks.
- Id made once and kept, not made from the location: a project without folder
  has no location, one with several no single one. A folder is one project's, found by place.
- Locate… onto another project's folder refused, not a merge: it changes a folder
  only.
- Avatar colors given, not from the id's hash: six colors by hash put two projects in one color
  at 4 projects 72% of the time, always from 7. Letters at most two: three only fit the 32 px
  avatar with smaller letters, and not the palette's 24 px; the color tells clones apart, the
  letters written confirm it.
- Kind by its own query, not from the summary: at level 1 the summary comes with the
  snapshot, so reading it first would run `git status` twice.
