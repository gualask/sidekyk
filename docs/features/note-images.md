# Images in notes

A note holds text and, below it, images: pasted or dropped, shown as thumbnails, copied out as
paths for an agent. So does a sub-task (`sub-tasks.md`). The notes themselves: `notes.md`; the letters
and arrows drawn on an image: `note-marks.md`. What comes next (capture on every system):
`../../.cflow/plans/capture.md`.

## Behaviour

- Below the text, thumbnails 72 px high, as wide as the image's shape gives (40-200 px, cropped to
  the middle beyond), in the order they came in. A note may be images alone: its card reads
  "Add a title…" and closing it empty keeps it; without images an empty note still goes (Undo).
- In, pasted or dropped:
  - On a card, its sub-tasks' rows included, or in the box of one already there (`note-box.md`): they
    join it at once. In a sub-task's box they are the sub-task's; its row on the card shows none.
  - In a new card's box: they wait with its text (a pasted image's preview, else the names, × leaves
    one out).
  - Off the cards of a board: a card of them alone on top of To do, lit up while they pass, whose
    box opens for its title. In the Inbox, into its field when empty or off the cards: the same, a
    note; with text in the field they wait below it until `↵`.
  - Where they wait, what fails to be added goes on waiting, the text's note made. Several files at
    once: one note; pasted, one refused (a PDF) stays out alone; dropped, all or none.
- Formats: PNG, JPEG, GIF, WebP, told by their bytes, never by a name; others (and folders) are
  refused with a toast (`image_unsupported`). At most 25 MiB and 64 Mi pixels (`image_too_large`).
  Bytes kept as given.
- A click on a thumbnail opens the image large over the app, never scaled up: size and weight, `←`
  `→` through the note's images, "Copy image" (PNG), `Esc` or a click outside closes. On hover a
  × takes an image out; its Undo puts back the image alone, the text as it is by then.
- Copy (`notes.md`): under the text they are of, each image's absolute path on a line of its own, so
  an agent reads the file (Claude Code and Codex read it pasted bare, `Application Support`'s space
  included, outside their folder). A WSL project's note gives the paths as its distro names them.
- Export: a project with images exports a folder, named in the dialog: the Markdown file named
  after it, the images in `images/`, linked below the text they are of (`![](images/<file>)`).

## How it is built

- Files beside the notes, in the book's folder (`note-storage.md`, Storage): `<image>.<ext>` as given,
  `<image>.thumb.png` its thumbnail; the note's JSON holds only `images: [{ id, kind, width,
  height, bytes, marked }]` (`marked`: `note-marks.md`), its sub-tasks' too, so the books in memory
  hold no pixels. Every walk over a note's images is one, its sub-tasks' included
  (`Note::every_image`): one left out would lose its files at the next start.
  Ids are 16 hex digits, as notes'.
- `notes/domain/images.rs` (core, `image` crate): the kind from the bytes, a decode bounded by
  `Limits` (the declared size checked before any pixel), the orientation the file states applied,
  a thumbnail of 480 px on its longest side (Triangle), 8 bits, alpha kept, PNG. Runs in the
  command's blocking thread, outside the store's lock; the store then writes the files, then the
  note.
- A note leaving a book (deleted, an image taken out, moved) leaves its files: the first read of
  the book in the next session removes those no note names (`swept`, once a session, so an undo
  finds them); a book refused loses none. A move writes copies into the taking
  book before the note (`carry_images`, inside `exchange`).
- In: a paste gives the webview a `File` (WKWebView: a screenshot's data and a file copied in
  Finder alike, `.local/note-paste/`); its bytes cross raw (`add_note_image`, book and target in
  headers). A drop never reaches the webview: Tauri's handler takes every file drop on the three
  systems, so `onDragDropEvent` gives paths and a position: physical pixels on Windows only,
  whatever its type says (wry 0.58.2, `drag_drop.rs`), elsewhere the page's (`cssPoint`). Each
  thing that takes them (the board, the Inbox's notes, a box, the quick note) follows the window's
  drags for itself (`useImageDrops`) and takes those over it, on a card (`elementFromPoint`,
  `data-card`) or off them; the backend reads the files (`add_note_image_files`, `given_images`: a
  regular file within the limit, all or none, read through the `GivenFiles` port).
- Out: `note-image://localhost/<book>/<file>` (`http://note-image.localhost/…` on Windows), the
  book and the file encoded as `project-file:`'s (`previews.md`); only a file a note of the book
  names, `immutable` (an id names its bytes). CSP `img-src` lists it. `Notes::copy` composes the
  copy; each image's path as the project's machine names it (`Machine::host_path`; for WSL,
  `wslpath -u` of its folder, run by the distro's helper, once per distro, folder and session:
  a `wsl.exe` measured 384 ms on Windows, a request to the running helper starts none).
  `note_image_png` gives a non-PNG image as PNG for the clipboard (`ClipboardItem`).
- Frontend: `interfaces/note-images/`: `NoteImages` (thumbnails), `ImageViewer` (the image large),
  `PendingList` (those waiting). Images on their way to a note are `PendingImages`
  (`application/pending-images.ts`), of no book until added, since where a new note goes may still
  change; what becomes of those waiting in a draft, their object URLs revoked once added or left
  out, is `waitingImages`, the same for a card's box, the Inbox's field and the quick note.
  Thumbnails have their box before they load (`thumbBox`): a card's measured height never moves.

## Decisions

- Thumbnails made in Rust with `image` (the maintainer; `.local/note-thumbnails/`):
  10 cards showing 5K screenshots whole hold 1.1 GB in WebContent. A canvas in one step skips
  pixels (text unreadable); by halving it peaks ~250 MB in WebContent and ~195 MB in the GPU
  process and keeps part. `image`: a 5K screenshot in 115 ms, 84 MB peak, the same on every
  system. `fast_image_resize` gains nothing on RGBA screenshots; `jpeg-decoder`'s reduced decode
  (12 MP: 26 ms, 5 MB against 88 ms, 64 MB) is in maintenance mode and our JPEGs are rare: later,
  if photos matter.
- Thumbnails PNG, not JPEG: a window's screenshot has a transparent shadow.
- Images below the text, not inside it: no rich editor; a note stays plain text.
- A copy gives paths, not image bytes (the maintainer): one copy serves an agent in a
  terminal; "Copy image" serves a colleague.
- A copy may ask the backend after the click: WKWebView writes the clipboard 0-3,000 ms after it
  (`.local/note-paste/`).
