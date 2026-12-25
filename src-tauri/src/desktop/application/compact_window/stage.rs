//! Where the compact window stands: the view open and the window before it, to go back to, or its
//! layout still to paint.

use std::sync::Mutex;
use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, LogicalRect, Manager};

use crate::desktop::infrastructure::window::AppId;
use sidekyk_core::shared::sync::lock;

/// What the compact window shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum View {
    QuickNote,
    /// The captures of a note in the making, their marks, its text and where it goes.
    Capture,
}

/// Where the window stands.
#[derive(Default)]
pub(super) enum Stage {
    #[default]
    Off,
    /// A view is open, and this is what the window was before it; `painted` once the page said
    /// so, the window opaque.
    Open {
        view: View,
        before: Before,
        painted: bool,
    },
    /// Back to its frame since then, transparent until its page painted the layout.
    Restoring(Instant),
}

impl Stage {
    /// The view open closes at `closed`: the window before it, to go back to. None with no view
    /// open, the stage left as it is: a layout still to paint stays awaited.
    pub(super) fn close(&mut self, closed: Instant) -> Option<Before> {
        match std::mem::replace(self, Self::Restoring(closed)) {
            Self::Open { before, .. } => Some(before),
            other => {
                *self = other;
                None
            }
        }
    }
}

/// Whether the page has still not painted what started at `since`.
pub(super) fn late(stage: &Stage, since: Instant) -> bool {
    match stage {
        Stage::Open {
            before, painted, ..
        } => !painted && before.opened == since,
        Stage::Restoring(closed) => *closed == since,
        Stage::Off => false,
    }
}

/// The window before the view, to go back to.
pub(super) struct Before {
    pub(super) shown: bool,
    pub(super) focused: bool,
    /// The app in front when the view opened, given the focus back when Sidekyk was behind it.
    pub(super) front: Option<AppId>,
    pub(super) frame: LogicalRect<f64, f64>,
    pub(super) opened: Instant,
}

/// The main thread takes the lock too (a shortcut, the page's answers, the focus): whoever holds
/// it never waits for that thread, or neither would go on. What the system answers from there (the
/// window's frame, the displays) is asked for before.
#[derive(Default)]
pub(crate) struct CompactWindow(pub(super) Mutex<Stage>);

/// The view open, if any.
pub(super) fn view_open(app: &AppHandle) -> Option<View> {
    match *lock(&app.state::<CompactWindow>().0) {
        Stage::Open { view, .. } => Some(view),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    /// The quick note, open since `opened`.
    fn open_since(opened: Instant, painted: bool) -> Stage {
        Stage::Open {
            view: View::QuickNote,
            before: Before {
                shown: false,
                focused: false,
                front: None,
                frame: LogicalRect::default(),
                opened,
            },
            painted,
        }
    }

    #[test]
    fn a_view_closed_twice_leaves_its_layout_awaited() {
        let closed = Instant::now();
        let mut stage = open_since(closed, true);
        assert!(stage.close(closed).is_some());
        // `Esc` again before the page painted its layout: transparent, the window still waits
        assert!(stage.close(closed + Duration::from_millis(30)).is_none());
        assert!(late(&stage, closed));

        let mut off = Stage::Off;
        assert!(off.close(closed).is_none());
        assert!(matches!(off, Stage::Off));
    }

    #[test]
    fn the_deadline_counts_only_while_the_page_has_not_painted_what_it_waits_for() {
        let opened = Instant::now();
        let open = |painted| open_since(opened, painted);
        assert!(late(&open(false), opened));
        assert!(!late(&open(true), opened));
        let closed = Instant::now() + Duration::from_millis(1);
        assert!(late(&Stage::Restoring(closed), closed));
        // another open or close since, which has a deadline of its own
        assert!(!late(&open(false), closed));
        assert!(!late(&Stage::Restoring(closed), opened));
        assert!(!late(&Stage::Off, opened));
    }
}
