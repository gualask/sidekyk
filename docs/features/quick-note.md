# Quick note

A note written from any app, for the Inbox unless another place is chosen: a global shortcut
shrinks Sidekyk's window to a field, `↵` adds the note and the window goes back as it was (macOS;
Windows and Linux in `../../ROADMAP.md`). The window shrunk and back: `compact-window.md`. The Inbox,
and the field that says where a note goes: `notes.md`. The box that writes a card inside the app:
`note-box.md`.

## Behaviour

- Entries: the global shortcut "Write a quick note for the Inbox" (Settings, default `⌃⌥N`,
  provisional; `background.md`) and the tray's New Note. Pressed again while the note is open,
  it closes it as `Esc`.
- 560x168 pt, centered on the display under the pointer, a quarter down. The field fills it (15 px);
  below it, on the left, where the note goes, and the keys on the right (`↵` add, `⇧↵` new line,
  `Tab` where, `Esc` close). The field keeps its height and scrolls.
- Where it goes: Move's field (`notes.md`), starting on "Inbox", its suggestions above it. `Tab` goes
  there, `⇧Tab` comes back. There `↵` on a suggestion chosen makes it a chip, as `Tab` (the
  maintainer: a choice is a choice, not the note sent); without one it adds the note, or with no
  note written returns to it. `Esc` puts the destination back as it was and returns to the note.
- `↵` in the note adds it and closes. A paste into the empty field adds at once and closes, as the
  Inbox's field does; images pasted or dropped after text wait below it as chips until `↵`.
- The next note starts for the Inbox again. `Esc`, a click outside or the shortcut again close
  without adding; what was typed and where it goes come back at the next note, for the session.
  Closing ends a choice in progress, as leaving the field does (a field hidden with the focus
  may never say it lost it).
- A capture (`⌃⌥C`) closes it as `Esc`; while the capture window is open (`capture-window.md`) the
  note's shortcut does nothing.

## How it is built

- `QuickNote` (`notes/interfaces/note-box/`) shares the Inbox field's logic (`useNoteDraft`), the
  drops (`useImageDrops`) and Move's destination field (`DestinationField`, `useDestination`,
  `domain/destination.ts`: subject `new`, `settled` when the field is left). It stays mounted while
  closed: its draft is its own state.
- The note goes into the Inbox, then where its chips say through the Inbox's `moveNote` with the
  `Move` they make (`moveOf`): a list to make, the images and the toast with Undo are Move's, the
  toast saying "Added to …", with the list when one is named. Undo puts it back into the Inbox, and
  a move that failed leaves it there: a note written from another app is never lost.

## Decisions

- The Inbox unless chosen (the maintainer): a note
  whose place is known goes there without a later Move. Not the project last on screen. The
  destination is a second field below the note, not chips inside it nor `#list` in its text:
  writing comes first and the Inbox costs no key; the field is Move's own, one way to choose a
  place everywhere.
- Added to the Inbox, then moved: no second path for new lists, images and
  failures; the cost is one write more (about 5 ms).
- The field alone, no header nor bordered box: a header would repeat the Inbox's, a box
  inside a box. Fixed height: notes are short, and a growing window
  resizes at each line. No capture icon: capture has its own shortcut.
- The draft kept on `Esc` and a click outside: a click by mistake loses nothing.
