//! The compact window: the main window shrunk to one view over any app (the quick note, the
//! capture window), then back as it was. One window, one WebView: the page switches between the
//! view and its layout, kept mounted. Built where `infrastructure::window::QUICK_NOTE_BUILT`.
//!
//! Where the window stands is `stage`'s; its sizes and places, `frame`'s; what the page is told and
//! paints, `page`'s.

mod frame;
mod page;
mod stage;

use std::time::Instant;

use tauri::{AppHandle, Manager, WebviewWindow};

use crate::desktop::infrastructure::window as system;
use crate::desktop::infrastructure::window::AppId;
use sidekyk_core::shared::sync::lock;

use frame::{capture_frame, quick_note_frame};
pub(crate) use page::{forget, on_focus, restored, shown};
use page::{opaque_by_deadline, tell, Phase};
pub(crate) use stage::CompactWindow;
use stage::{view_open, Before, Stage, View};

/// What a view opens on: the quick note under the pointer, the capture window on a crop of
/// `image` pixels, taken on `display` (the system's id).
#[derive(Clone, Copy, Debug)]
enum Opening {
    QuickNote,
    Capture { image: (u32, u32), display: u32 },
}

impl Opening {
    fn view(self) -> View {
        match self {
            Self::QuickNote => View::QuickNote,
            Self::Capture { .. } => View::Capture,
        }
    }
}

/// Where the window goes once the view closes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Then {
    /// The window as it was: hidden, behind the app in front, or in front.
    AsBefore,
    /// The window in front, as asked by a way of showing it (the window's shortcut, the tray,
    /// the Dock).
    InFront,
}

/// The quick note's global shortcut and the tray's New Note: opens the quick note, or closes it
/// when open, as `Esc`; ignored while the capture window is open.
pub(crate) fn toggle_quick_note(app: &AppHandle) {
    match view_open(app) {
        Some(View::Capture) => tracing::debug!("the capture window is open: no quick note"),
        Some(View::QuickNote) => {
            close(app, Then::AsBefore);
        }
        None => open(app, Opening::QuickNote),
    }
}

/// A way of showing the window (its shortcut, the tray's Show, the Dock) while a view is open:
/// the quick note gives way to the layout, in front; the capture window stays, in front. Says
/// whether a view was open.
pub(crate) fn on_show_request(app: &AppHandle) -> bool {
    match view_open(app) {
        Some(View::Capture) => {
            system::bring_back(app);
            true
        }
        Some(View::QuickNote) => close(app, Then::InFront),
        None => false,
    }
}

/// The window asked to close (`⌘W`) while a view is open: the quick note closes; the capture
/// window is told, and ends as at `Esc`, asking first when its draft has marks or text. Says
/// whether a view was open.
pub(crate) fn on_close_request(app: &AppHandle) -> bool {
    match view_open(app) {
        Some(View::Capture) => {
            tell(app, Phase::CloseAsked);
            true
        }
        Some(View::QuickNote) => close(app, Then::AsBefore),
        None => false,
    }
}

/// A capture starts: the quick note open closes as `Esc` (its draft kept); the capture window
/// stays, for the capture to join its draft.
pub(crate) fn close_for_capture(app: &AppHandle) {
    if view_open(app) == Some(View::QuickNote) {
        close(app, Then::AsBefore);
    }
}

/// An area taken, of `image` pixels on `display`: the capture window opens fitted to it, on that
/// display, unless it is open.
pub(crate) fn open_capture(app: &AppHandle, image: (u32, u32), display: u32) {
    open(app, Opening::Capture { image, display });
}

/// Opens the view of `opening`, unless a view is open.
fn open(app: &AppHandle, opening: Opening) {
    let Some(window) = system::main_window(app) else {
        return;
    };
    let before = before(&window);
    let frame = match opening {
        Opening::QuickNote => quick_note_frame(system::display_under_pointer(app)),
        Opening::Capture { image, display } => {
            capture_frame(system::display_of(app, display), image)
        }
    };
    let state = app.state::<CompactWindow>();
    let mut stage = lock(&state.0);
    if matches!(*stage, Stage::Open { .. }) {
        return;
    }
    system::set_opacity(&window, 0.0);
    frame::shrink(&window, frame);
    let view = opening.view();
    let opened = before.opened;
    *stage = Stage::Open {
        view,
        before,
        painted: false,
    };
    drop(stage);
    // shown at once, transparent: its page paints only once on screen
    system::bring_back(app);
    tell(
        app,
        Phase::Open {
            view,
            width: frame.size.width,
            height: frame.size.height,
        },
    );
    opaque_by_deadline(app, opened);
}

/// The window as it is, opened now.
fn before(window: &WebviewWindow) -> Before {
    let shown = window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false);
    Before {
        shown,
        focused: shown && window.is_focused().unwrap_or(false),
        front: system::front_app(),
        frame: system::frame(window).unwrap_or_default(),
        opened: Instant::now(),
    }
}

/// Closes the view open, if any, and says whether one was.
pub(crate) fn close(app: &AppHandle, then: Then) -> bool {
    let Some(window) = system::main_window(app) else {
        return false;
    };
    let closed = Instant::now();
    let state = app.state::<CompactWindow>();
    let mut stage = lock(&state.0);
    let Some(before) = stage.close(closed) else {
        return false;
    };
    system::set_opacity(&window, 0.0);
    frame::restore(app, &window, before.frame);
    let back = back_to(before.shown, before.focused, before.front, then);
    go_back(app, back);
    drop(stage);
    tracing::debug!(
        ms = before.opened.elapsed().as_millis(),
        ?then,
        "compact view closed"
    );
    tell(app, Phase::Close);
    // hidden, its page paints only at the next show (`on_focus`)
    if !matches!(back, Back::Hidden) {
        opaque_by_deadline(app, closed);
    }
    true
}

/// Where the window goes back to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Back<App> {
    InFront,
    /// On screen behind this app, given the focus back.
    Behind(App),
    Hidden,
}

/// From the window before the view: on screen, in front, and the app in front then.
fn back_to<App>(shown: bool, focused: bool, front: Option<App>, then: Then) -> Back<App> {
    if then == Then::InFront || focused {
        return Back::InFront;
    }
    if !shown {
        return Back::Hidden;
    }
    // with no app known, Sidekyk keeps the focus
    front.map_or(Back::InFront, Back::Behind)
}

/// Puts the window where it goes back to.
fn go_back(app: &AppHandle, back: Back<AppId>) {
    match back {
        Back::InFront => {}
        Back::Behind(front) => {
            if !system::activate(front) {
                tracing::debug!("the app in front before the view did not come back");
            }
        }
        Back::Hidden => system::hide(app),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_goes_back_as_it_was() {
        let terminal = Some("terminal");
        // in front, hidden or minimized, behind another app
        assert_eq!(back_to(true, true, terminal, Then::AsBefore), Back::InFront);
        assert_eq!(
            back_to(false, false, terminal, Then::AsBefore),
            Back::Hidden
        );
        assert_eq!(
            back_to(true, false, terminal, Then::AsBefore),
            Back::Behind("terminal")
        );
        assert_eq!(
            back_to(true, false, None::<&str>, Then::AsBefore),
            Back::InFront
        );
    }

    #[test]
    fn a_way_of_showing_the_window_leaves_it_in_front() {
        assert_eq!(
            back_to(false, false, Some("terminal"), Then::InFront),
            Back::InFront
        );
    }
}
