# Marks on images

The letters, texts and arrows drawn on an image of a note or of a sub-task, so that the text beside it
can name a spot of it: how they are placed, the image they make. Images in notes: `note-images.md`.
The capture window marks its crops with the same stage and the same keys: `capture-window.md`.

## Behaviour

- "Annotate" in the viewer shows the image as given with its marks, editable. Done keeps them: the
  marked image takes the original's place in the note, thumbnail, copy, "Copy image" and export
  included; no marks left gives the original back. Cancel or `Esc` leaves without keeping what
  the session changed, as `Esc` cancels everywhere in the app; with changes, it asks first.
- One object, a label (a letter or a text) with an optional tail ending in an arrowhead; a tail
  without text is a plain arrow.
- A click places the next letter, a drag from a spot places it at the release with its tail pointing
  back; a mark drags; the selected one's handle (its tail's tip, or the label's right side) moves the
  tip, dropped on the label the tail goes; a double click or `↵` writes its text (`↵` or a click
  elsewhere keeps it, `Esc` leaves the one before); `⌫` takes it out; `⌘Z`/`⇧⌘Z`
  (`Ctrl+Z`/`Ctrl+Y`).
- A label stays whole inside the image, moved in from an edge, so the PNG never cuts it; at most
  100 marks of 200 characters, the backend's limits.
- A letter placed never changes, since the text names it: the next is the one after the highest on
  any image beside the same text (B deleted, D after C; A, B on the first image, C next on the
  second); past Z, the first free one. A card and each of its sub-tasks count their own: each has a
  text of its own, which a copy, an export and an agent give with its own images.

## How it is built

- Marked image: a PNG drawn in the webview (`draw-marks.ts`, the editor's own drawing code at
  the image's size, the app's font loaded first) over the original as PNG (`note_image_png`),
  sent with the marks (`mark_note_image`: a line of JSON, then the PNG raw). The backend checks
  it (a PNG as large as the original, marks inside it, within the limits), gives it a
  new id and a thumbnail, and keeps the original's id, kind and size and the marks in
  `marked: { source, marks }`, null without marks: the original's files stay with the note (sweep,
  move, `note-image:`).
- Points in the image's pixels, whole; the label's size follows the image's longest side
  (`markSize`), the color is `--ui-mark`, the same in both themes.
- `interfaces/mark-editor/`: `MarkEditor` (Annotate: header, Done, Cancel) over `MarkStage` (marks
  over the image fitted, a canvas at its size on screen, shared with the capture window); geometry in
  `domain/marks.ts`.

## Decisions

- KISS, more on felt need: one object, one color; no rectangle, highlight, blur or crop. A secret, if
  ever, an opaque box: pixelated text can be recovered.
- Drawn in the webview, not in Rust: the editor's code and font, so what is copied is what was seen.
  WKWebView, `.local/note-thumbnails/` (`mode=flatten`): 2560x1664 in 130-210 ms, 5K in 400-600 ms
  with a transient peak of ~310 MB in WebContent and ~250 MB in the GPU process; once, on Done.
