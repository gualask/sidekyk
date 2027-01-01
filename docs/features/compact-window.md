# The compact window

Sidekyk's window shrunk to one small view over any app, then back as it was: what the quick note
(`quick-note.md`) and the capture window (`capture-window.md`) share. Built on macOS; Windows and
Linux: `../../ROADMAP.md`.

## Behaviour

- The window takes the view's size and place, without its traffic lights. Where it cannot shrink
  (native full screen) the view is a box in the middle of the app's background, in Sidekyk's Space.
- The view closed, the window goes back as it was: in front stays in front; on screen behind another
  app stays behind, and the app that was in front gets the focus back; hidden or minimized goes hidden
  (a minimized window is not in the Dock after a view).
- Any other way of showing the window (its shortcut, the tray's Show, the Dock) closes the quick note
  and leaves the layout in front; the capture window stays, in front. `⌘W` closes the quick note, and
  is the capture window's `Esc`.
- The layout under a view keeps its state (level, project, scroll) and none of its keys act.

## How it is built

- One window, one WebView: the page switches between the view and the layout, kept mounted and hidden
  (`app/CompactHost.tsx`). One owner for the views and their policies
  (`desktop/application/compact_window/`): where the window stands, `Off | Open { view, before,
  painted } | Restoring` (`stage.rs`), its sizes and places (`frame.rs`), what the page is told and
  paints (`page.rs`). In the page each view is in a `CompactFrame`, as large as the size it is told
  (`notes/interfaces/compact-window/`).
- A hidden webview never paints, and a window shown before its page painted shows the frame
  before it. So the backend turns the window transparent (`NSWindow.alphaValue` 0), changes its frame
  and shows it, then tells the page (`compact-window`: `open`, the view and its size); the page, two
  animation frames later, says it painted (`compact_shown`) and the window turns opaque. Closing is
  the same the other way (`close_compact`, `close`, `compact_restored`); a layout put back while the
  window is hidden paints and turns opaque at its next show.
- Before the view: shown, focused, frame, the app in front (`NSWorkspace.frontmostApplication`);
  where the window goes back is a pure function of them (`back_to`, tested). Behind another app:
  that app is activated again (`NSRunningApplication`); hidden: `NSApp.hide`. Frames are in
  points, which macOS's displays share: Tauri's pixels are those of the display the window is on,
  wrong on another of a different density.
- A page loaded again (a crashed webview) forgets the view: frame back, opaque (`forget`), so the
  window never stays unseen.
- A page that never says it painted (broken, its crash notice showing, or hung)
  leaves the window opaque 1.5 s after the view opened or closed (`PAINT_DEADLINE`, its own
  thread for that moment only): the page answers in 35-600 ms, and a window on screen and unseen
  could not even show the crash notice's Reload. Closed with the window hidden, the time counts
  from its next focus: its page paints only then. Each open or close has its own deadline, which a
  later one or the page's answer makes moot.
- Nothing waits for the main thread while holding the state's lock, which that thread takes too (a
  press, the page's answers): what it answers, the window's frame and the displays, is asked for
  before.
- System parts in `desktop/infrastructure/window/` (opacity, traffic lights, the app in front, the
  display under the pointer or a capture's), over `objc2-app-kit`.
- The display is found by global points on macOS (`NSEvent.mouseLocation`, `CGDisplayBounds`):
  Tauri's `monitor_from_point` takes points there, its `cursor_position` gives physical pixels,
  which on a Retina display land past it (measured: (500, 612) pt finds the display, (1001, 1224)
  none).
- A view's keys stop at its root: the layout's window listeners, which skip fields but not
  `⌘K`, `⌘,`, `⌘N`, never see them. Only what listens ahead of everything does, for a composition and
  for `↵` held down (`ui-conventions.md`).

## Measures

- Prototype on macOS 27, debug build with Vite (`.local/quick-note/`, `drive.py` drives the cases
  through the single instance): from the shortcut to the note opaque 60-155 ms, the first after
  launch ~600 ms; the layout opaque again 35-49 ms after it shows. From minimized ~590 ms: the
  system's animation out of the Dock.

## Decisions

- The main window's WebView, not a second window (the maintainer): a WebView made on
  the spot takes 250-320 ms and 200-300 MB, one kept ready ~90 MB (`capture.md`, Measures); the
  main one costs nothing more, and there is one `NSWindow` and one frame to go back to. Not the full
  window with the field focused: it would cover what the user was looking at.
- Minimized: the system's animation accepted: only the first view after a manual
  minimize, no public API skips it.
- Native full screen: the box centered in Sidekyk's Space, over leaving full screen
  (about a second each way) or showing the full window (moves the user off their project).
