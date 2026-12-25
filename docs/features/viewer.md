# Viewer

The viewer's text, whatever file it shows (a diff, `changes.md`; an untouched file, `files.md`):
long lines and wrapping, the scrollbar and its map of the changes, the find bar, the lines
selected.

## Behaviour

- Scrollbar as a map: a mark per hunk where its changed lines are, in the gutter's
  colors, under a translucent thumb as VS Code's. A mark has 12 px of click room at least
  (overlapping ones join), a click on the track centers there; the map widens under the pointer
  (12→36 px, wide 20→48). `diffScrollbar` narrow (12 px) or wide (20 px). Native scrollbars hidden
  (`scrollbar-width` cannot hide one axis), so a thin horizontal bar of ours shows while lines run
  past the edge.
- Long lines: scroll sideways (default, as VS Code and Zed) or wrap, setting
  `codeLines`, in every viewer. Wrapped by Zed's rule: before a word after a space or before a
  character not of a word; a longer word cut at the edge; no row starts with a character drawn with
  the one before (accents, joiners, flags); following rows at the line's indentation (none past
  half the row); a copy has no break added. A new width keeps the top row in place.
- Find bar: `⌘F` with a file open (a commit's too), empty, matches from the top (`3/12`, `↵`/`⇧↵`,
  `Esc`); `⌘F` in the bar or its icon opens the palette's search in contents with its text. Top
  right as VS Code's find widget; the match read is never under it. The list goes to a match with
  the user (a text typed, a step, a line opened from the palette), not as an agent writes the file.
- The lines selected in the viewer, while some are, in its header before the view's switch: an
  icon and the count, "N lines selected" in the tooltip. A selection ending at the start of a
  line leaves that line out, as selecting whole lines does; one reaching out of the viewer (into
  the sidebar, a note) counts none, its copy not the viewer's text alone. What counts is the text a
  copy gets: gutter and line numbers are not in it.

## How it is built

- Scrollbars (`ScrollMap.tsx`, `scrollbars.ts`): one observer of the scroll element; thumbs and
  marks follow scrolls and resizes without a render; the content's height is the one scale.
  `trackMarks` gives click rooms and joins overlaps. `Pane` owns the layout and the hunk gone to,
  shared by the list and the map.
- Wrapping (`domain/text/soft-wrap/`, `interfaces/viewer/text/code-wrap.ts`): breaks chosen in JS, so every line's height
  is known before it renders and the list keeps fixed-height rows (`diffLayout`). Columns: the
  width less the gutter over the width of `0` (canvas); other characters measured once each per
  session (CJK ~1.5 columns, emoji 2.3 in SF Mono). One `LineWrapper` per column count gives rows
  and breaks; it wraps only lines wider than the row, ASCII ones by a probe at the row's end. A
  break is an empty `.soft-break` whose `::after` is `"\A"` plus the indentation: generated text,
  left out of `Selection.toString()`. Rows are `memo`; a new layout calls the virtualizer's
  `measure()` and puts back the top row. A viewer opened with lines wrapped mounts its rows once
  the width is measured, in the same frame: laid out unwrapped first, the list would be too short
  for the place it opens on.
- Wrapping measured 2026-10-19, files up to 2 MiB: once per text 3-8 ms; per column count under
  1 ms for code and prose, 8-12 ms for 2 MiB of CJK; a screen 1-5 ms wrapped against 1-145 ms on
  one row (WKWebView); the `large` fixture (6.7 MiB) ~28 ms per resize in Chromium.
- Find bar (`FindBar`, 300 px): works on its file, named by its path, until closed or another file
  shows (`application/find.ts`); while open the list leaves `FIND_BAR_SPACE` above its rows
  (virtualizer `scrollMargin`, scroll anchoring off) and a match under the bar counts as off
  screen. A commit's file has its own bar.
- Lines selected: `SelectedLines` in `FileHeader`, the document's `selectionchange` (no timer),
  counted while both ends lie in the viewer's content (`ViewerBox`, a context from Files): the rows
  a copy of them takes, on screen or not (`selectedSpan`; `changes.md`); in a preview,
  `selection.toString()` split as a text's lines (`splitLines`, a trailing `\n` ending the last
  line).

## Decisions

- Map: marks under a translucent thumb, not strong colors (too loud); nothing marks the
  change gone to, no tooltip (too much).
- Long lines a setting only, no shortcut: VS Code's `⌥Z` and Zed's `⌘K Z` are per
  editor. Breaks in JS rather than CSS `pre-wrap`: a height known before rendering keeps the list
  virtualized and the map exact.
