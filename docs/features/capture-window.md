# Capture window

The step after an area is captured (`capture.md`): its crops, their marks (`note-marks.md`), a text and
where they go, a new note or a card or a sub-task already there, written in one step on `↵`. macOS,
where capture is built.

## Behaviour

- What a capture is for, most frequent first: a bug for the agent, now; a reminder to sort later;
  material for a card already there.
- Where they start going, by entry:
  - the global shortcut and the tray's Capture: the place last chosen for a capture this session;
    before any, the row selected (`overview.md`), a project or the Inbox;
  - the icon in the Inbox's field: the Inbox; in a new card's box with nothing written: the place the
    box names;
  - "Add capture" in a card's ⋯, the icon in the box of a card or of a sub-task (a new card is added
    first): that one, fixed, its images and text in the window.
- Sidekyk's window becomes the capture window over the app in front (`compact-window.md`), centered
  on the display the area was taken on (the pointer may have left it before `↵`), fitted to the crop
  within about 70% of the display, at least 560x400 pt. Top to bottom: the image selected with its
  marks; the strip of the draft's images (from two on) and the + tile; the text; where it goes
  (Move's field, as the quick note's; for a card or a sub-task already there "Adding to “…”", its
  title, or what it is while it has none) and the keys.
- More crops: `⌃⌥C`, the tray or the + while the window is open starts the overlay over it; the
  crop joins the draft, selected; `Esc` in the overlay goes back to the draft. A crop shows a ×
  on hover that takes it out, but a new note's only one; the images already there stay, and can be
  marked anew.
- Keys: the window opens with the focus on the image. There, the marks' keys (`note-marks.md`),
  `↵` with no mark selected writes the note, `←` `→` change image. In the text, `↵` writes it,
  `⇧↵` breaks the line. `⌘↵` anywhere writes it and copies it for the agent (as a note's copy).
  `Tab` goes image, text, destination; `⇧Tab` back; the destination as in the quick note.
- `↵`: the marks drawn, all of it written in one step, a new note on top of the destination or what was
  there; the window goes back as it was. The place chosen for a new note becomes the session's last
  one. A failure keeps the window and the draft, with a toast.
- `Esc`, or `⌘W`: the draft goes, asked first when it has marks or text; what was there stays as it
  was. A click outside leaves the window open: the + takes the focus to the overlay.
- While the window is open the quick note's shortcut does nothing. `⌃⌥C` while the quick note is open
  closes it (its draft kept) and starts the capture.

## How it is built

- The compact window's capture view, opened on `taken`, its frame from `frame::capture_frame`.
- Crops reach the webview at `capture-image://localhost/<crop>.png` (and
  `.thumb.png`), `note-image` serving only a book's images; `crop_png` gives one to draw marks
  over.
- `write_capture`: what to write as a line of JSON, then each marked image's PNG back to back, their
  lengths in the JSON; `NotesStore::write_capture` writes the crops, the PNGs, the images marked
  anew and the text in one change, files first, so a failure leaves the book as it was. The crops
  go only once written.
- Frontend: the draft lives in the page (`domain/capture-draft.ts`, pure: where it starts, the
  images, the letters across them, what `↵` does, what is written), held for the session apart from
  any view (`application/captures.ts`, with the last place chosen: only the page knows the project on
  screen, and a hidden page still gets the event). `interfaces/compact-window/capture-window/`.

## Decisions

- A compact window, not the full layout (the maintainer): it stands over the app the capture was of.
- Nothing written before `↵`, the draft not kept for the session: a capture is a short task, and
  the crops of one bug go into one note, marked together.
- Where it starts: the last place chosen this session, else the row selected, the window hidden
  or not (an agent's bug captured in the browser belongs to its project), its project or the
  Inbox. Not
  guessed from the app in front. Unlike the quick note (the Inbox): a capture's dominant use is
  a bug for the project at hand.
- Where an entry's capture goes travels with the capture in the backend: a cancel tells the page
  nothing, so a place held there would land on the next capture.
