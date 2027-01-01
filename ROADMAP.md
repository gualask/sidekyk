# Roadmap

What is left to build, by theme; not a timeline. **After:** marks an item that builds on another;
**Next:** the one to build next, nothing left to decide.
A built item leaves this file for `docs/features/` (`docs/README.md`). Every item keeps
repositories read-only (but the branch switch, `docs/features/history.md`) and follows the golden
rule (`AGENTS.md`); out of scope: `docs/product.md`.

## Notes

Built: `docs/features/notes-board.md`, `docs/features/sub-tasks.md`; what is left of the spec, and what
is decided of it: `.cflow/specs/2026-12-31-sub-tasks.md`, Deferred.

- [ ] A map of every project, in a row under the Inbox: Review, In progress and To do at a glance, a
      card's sub-tasks a count that opens; read only
- [ ] A view over time, in a row under the map: the cards that moved in a week or a month, those done in
      each month of a year, from the record of statuses (`docs/features/note-storage.md`). **After:** the
      map
- [ ] Optional Google Drive sync/backup (`.cflow/plans/notes-sync.md`)

## Projects with optional folders

`.cflow/plans/project-folders.md`: a project is notes and zero or more folders, its panel from
what it has. Built: `docs/features/project-folders.md` (several folders, one on screen).

- [ ] Search inside documents (PDF, Office): text extraction, likely an index; decide with measures
      (`.cflow/plans/project-folders.md`)

## Capture

`.cflow/plans/capture.md`.

Built: `docs/features/note-images.md` and `docs/features/note-marks.md` (images in notes, marks),
`docs/features/capture.md` (capture on macOS), `docs/features/capture-window.md` (the note a capture
makes, macOS), `docs/features/quick-note.md` (a note for the Inbox from any app, macOS).

- [ ] Capture on Windows: Windows.Graphics.Capture (GDI as fallback) and a Win32 overlay, tried
      on a machine
- [ ] Capture on Linux: X11 and wlroots with the overlay, `sidekyk --capture` from the
      desktop's shortcut; GNOME and KDE after trying ScreenCast's one frame
- [ ] Quick note on Windows and Linux (`docs/features/compact-window.md`): the window's opacity
      (layered window, GTK), the app in front given the focus back, frames in the unit the
      displays share there (points only on macOS); Linux through `sidekyk --note` from the
      desktop's shortcut

## Remote projects

Built: `docs/features/wsl.md`, `docs/features/wsl-helper.md`; what is left:
`.cflow/plans/remote-projects.md`. The helper is tried as a child process on the Mac and, built for
Linux by `build.yml`, in the container fixture (`docs/container-fixture.md`).

- [ ] WSL projects tried on Windows 11 x64, from `build.yml`'s build
      (`.cflow/plans/remote-projects.md`, Open); later WSL1, ARM64
- [ ] `sidekyk .` from a WSL shell (`$WSL_DISTRO_NAME`). **After:** WSL projects
- [ ] Nice to have: remove the helper from a distro when its last project goes. **After:** WSL
      projects
- [ ] Container projects: the same helper through `docker exec -i` (a `LinuxMachine`, as the
      fixture's test); how the Mac ships it (arm64, amd64 under emulation). **After:** WSL projects

## Platforms and release

- [ ] An update through GitHub Releases on each system, at the next release
      (`docs/features/updates.md`): macOS from an installed 0.1.0; Linux AppImage, `.deb` and
      `.rpm` through `pkexec`; Windows NSIS and MSI
- [ ] Verify on the packaged app and other systems:
  - macOS, capture (`docs/features/capture.md`): on another Space, two displays (the one under
    the pointer), the monthly "bypass the system private window picker" prompt
  - macOS, capture window (`docs/features/capture-window.md`): two displays, the pointer moved
    to another before `↵`; `⌘↵` pasted into Claude Code
  - macOS, quick note (`docs/features/compact-window.md`): on a second display, on another Space, no
    frame of the other layout on the packaged app
  - macOS: pinch in WKWebView, tray glyph light/dark, hidden while full screen (closed or by the
    shortcut) no black Space left, no blank frame at startup; without the Command Line
    Tools, a folder without git picked asks nothing to install
  - Windows: global shortcut; watcher paths (`C:\…`) vs git's (`C:/…`) in the ignored filter and
    git-dir check, case included; a folder without git (`real_path` as given, its walk and
    rules, `git init` and `.git` removed while on screen); snapshot timings (process start, Defender); a repo on `C:\`
    edited from WSL (`/mnt/c`): events reach the watcher, Linux and Windows git on one index
    (stat data, filemode, autocrlf)
  - Linux and Windows: `navigator.languages` gives the system's language at the first start
    (WebKitGTK from `LANG`?, WebView2 from the display language?); the tray menu's text changes
    with the setting (`set_text`)
  - Linux: `--toggle` from a desktop shortcut; tray with/without appindicator; which WebKitGTK
    runs View Transitions
  - Linux and the WSL helper: the watcher one folder at a time (an `inotify` line each in the
    process's `/proc/<pid>/fdinfo/`; a new folder's files told, an ignored folder silent until
    opened in Files, then told); a WSL folder without git through
    the real `wsl.exe` (its row without starting the distro, "Starting …" on opening it)
  - Linux and Windows, Mermaid diagrams (`docs/features/diagrams.md`): labels whole in WebKitGTK
    and WebView2 (the font embedded in an SVG shown as an image, HTML labels in
    `foreignObject`), sharp when zoomed, a pinch zooms the diagram and not the page
  - Linux and Windows: images in the viewer through `project-file:` (WebView2's
    `http://project-file.localhost`), a preview's link opened in the browser; WebKitGTK and AVIF
  - Packaged Linux and Windows [MCP](docs/features/agents-mcp.md) launches, including stdio
    in the Windows GUI build, cross-user refusal and idle costs with one and four clients
  - Linux and Windows, images in notes (`docs/features/note-images.md`): a screenshot and a file
    copied in the file manager pasted (a `File` with its bytes?); a file drop's position on the
    right card (pixels on Windows, the page's own on Linux); a note's copy written after the backend
    answers; "Copy image" (`ClipboardItem`, WebKitGTK?); a WSL note's copy gives `/mnt/c/…` paths
  - Linux and Windows, marks on images (`docs/features/note-marks.md`): how long Done takes on a 5K
    screenshot (WebView2 encodes `toBlob` in idle time; `.local/note-thumbnails/`, `mode=flatten`),
    the labels in the app's font, a label's field over its label
  - Linux and Windows, the notes' board (`docs/features/notes-board.md`): a cut card open whole, by
    the pointer and by the keyboard, over its neighbours and never cut by its column; the wheel over
    it closes it and scrolls the column (with a touchpad Chromium takes a second gesture to scroll);
    a card dragged to another column, past the window's edge too, and `Esc` meanwhile; one held over
    another to go into it, and a sub-task dragged by its row
  - Linux and Windows: tray icon and menu; a never-shown window's page loads and calls back;
    the window's visibility (`docs/testing.md`, Trying it on Windows and Linux; WebView2 may
    need its controller told); `prefers-color-scheme` follows the window theme

## Performance review

No measuring code in the app: a question below is measured with a temporary setup when it
becomes a problem.

- [ ] Hidden window: keep the WebView (instant show) or destroy it (memory)
- [ ] Prefetch neighbouring diffs, if switching shows a wait
