//! What the page is told to show, and what it says it painted.
//!
//! A hidden webview never paints, and a window shown before its page painted shows the frame
//! before. So the window turns transparent, changes and shows, and turns opaque once the page
//! says it painted (`compact_shown`, `compact_restored`); a layout restored while the window is
//! hidden turns opaque at its next show (`.local/quick-note/README.md`). A page that never says
//! so (broken, hung) leaves it opaque by a deadline, counted from when the window is on screen:
//! never there and unseen.

use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Window, WindowEvent};

use super::frame;
use super::stage::{late, CompactWindow, Stage, View};
use crate::desktop::infrastructure::window as system;
use sidekyk_core::shared::sync::lock;

/// The event telling the page to show a view, or its layout again.
const EVENT: &str = "compact-window";

/// How long the page may take to say it painted, before the window turns opaque anyway: it
/// answers in 35-600 ms (`docs/features/compact-window.md`, Measures), so this is only for a page that
/// broke or hangs, which would leave the window on screen and unseen.
const PAINT_DEADLINE: Duration = Duration::from_millis(1500);

/// What the page is asked to show (`shared/platform/compact-window.ts`).
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub(super) enum Phase {
    /// Show the view, in a box of `width` x `height` points (the window's, unless it cannot
    /// shrink), then call `compact_shown`.
    Open { view: View, width: f64, height: f64 },
    /// Show the layout again, then call `compact_restored`.
    Close,
    /// The window asked to close (`⌘W`): the view ends as at `Esc`.
    CloseAsked,
}

pub(super) fn tell(app: &AppHandle, phase: Phase) {
    if let Err(error) = app.emit(EVENT, phase) {
        tracing::warn!(%error, ?phase, "could not tell the page about the compact view");
        // the page never answers: the window, shown, must not stay unseen
        forget(app);
    }
}

/// The page painted the view: it shows.
pub(crate) fn shown(app: &AppHandle) {
    let state = app.state::<CompactWindow>();
    let mut stage = lock(&state.0);
    if let (
        Stage::Open {
            before, painted, ..
        },
        Some(window),
    ) = (&mut *stage, system::main_window(app))
    {
        *painted = true;
        system::set_opacity(&window, 1.0);
        tracing::debug!(
            ms = before.opened.elapsed().as_millis(),
            "compact view shown"
        );
    }
}

/// The page painted its layout again: the window shows it. A view opened meanwhile is left alone.
pub(crate) fn restored(app: &AppHandle) {
    let state = app.state::<CompactWindow>();
    let mut stage = lock(&state.0);
    if !matches!(*stage, Stage::Restoring(_)) {
        return;
    }
    *stage = Stage::Off;
    if let Some(window) = system::main_window(app) {
        system::set_opacity(&window, 1.0);
    }
}

/// The window gets the focus, as at every show, the app's or the system's own (`⌘Tab`): a layout
/// put back while it was hidden paints now, and its deadline starts.
pub(crate) fn on_focus(window: &Window, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Focused(true)) {
        return;
    }
    let app = window.app_handle();
    let closed = match *lock(&app.state::<CompactWindow>().0) {
        Stage::Restoring(closed) => closed,
        _ => return,
    };
    opaque_by_deadline(app, closed);
}

/// Turns the window opaque at the deadline if the page has not said it painted what `since`
/// started (the view opened, or closed) by then; a later open or close has its own.
pub(super) fn opaque_by_deadline(app: &AppHandle, since: Instant) {
    let handle = app.clone();
    let spawned = std::thread::Builder::new()
        .name("compact-paint".to_string())
        .spawn(move || {
            std::thread::sleep(PAINT_DEADLINE);
            let state = handle.state::<CompactWindow>();
            let mut stage = lock(&state.0);
            if !late(&stage, since) {
                return;
            }
            if matches!(*stage, Stage::Restoring(_)) {
                *stage = Stage::Off;
            }
            if let Some(window) = system::main_window(&handle) {
                system::set_opacity(&window, 1.0);
            }
            tracing::warn!("the page did not paint in time: the window turned opaque anyway");
        });
    if let Err(error) = spawned {
        tracing::warn!(%error, "no deadline for the compact view: it waits for its page");
    }
}

/// A page loaded again (a crashed webview) knows no view: the window goes back to its frame,
/// opaque, so it never stays unseen.
pub(crate) fn forget(app: &AppHandle) {
    let state = app.state::<CompactWindow>();
    let mut stage = lock(&state.0);
    let Some(window) = system::main_window(app) else {
        return;
    };
    match std::mem::take(&mut *stage) {
        Stage::Off => return,
        Stage::Open { before, .. } => frame::restore(app, &window, before.frame),
        Stage::Restoring(_) => {}
    }
    system::set_opacity(&window, 1.0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_reads_what_it_is_asked_to_show() {
        let json = |phase| serde_json::to_string(&phase).unwrap();
        assert_eq!(
            json(Phase::Open {
                view: View::Capture,
                width: 732.0,
                height: 532.5,
            }),
            r#"{"kind":"open","view":"capture","width":732.0,"height":532.5}"#
        );
        assert_eq!(
            json(Phase::Open {
                view: View::QuickNote,
                width: 560.0,
                height: 168.0,
            }),
            r#"{"kind":"open","view":"quickNote","width":560.0,"height":168.0}"#
        );
        assert_eq!(json(Phase::Close), r#"{"kind":"close"}"#);
        assert_eq!(json(Phase::CloseAsked), r#"{"kind":"closeAsked"}"#);
    }
}
