//! macOS: the window's opacity and buttons through its `NSWindow`, the app in front through
//! `NSWorkspace`, the points `monitor_from_point` takes.

use objc2_app_kit::{
    NSApplicationActivationOptions, NSEvent, NSRunningApplication, NSWindow, NSWindowButton,
    NSWorkspace,
};
use objc2_core_graphics::{CGDisplayBounds, CGMainDisplayID};
use tauri::WebviewWindow;

/// An app running, by its process.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct AppId(i32);

/// Changes the window's `NSWindow` on the main thread, after the calls queued before it (Tauri
/// queues its own there too, such as a resize or a show). Never waits for that thread: the
/// `NSWindow` too is asked for there.
fn on_window(window: &WebviewWindow, change: impl FnOnce(&NSWindow) + Send + 'static) {
    let target = window.clone();
    let queued = window.run_on_main_thread(move || {
        let Ok(ns_window) = target.ns_window() else {
            return;
        };
        // SAFETY: Tauri's `NSWindow` of a window that lives as long as the app, on the main thread
        change(unsafe { &*ns_window.cast::<NSWindow>() });
    });
    if let Err(error) = queued {
        tracing::warn!(%error, "could not reach the window");
    }
}

/// 0 leaves the window on screen but unseen, 1 opaque.
pub(crate) fn set_opacity(window: &WebviewWindow, opacity: f64) {
    on_window(window, move |ns_window| ns_window.setAlphaValue(opacity));
}

/// The traffic lights, which the quick note has none of.
pub(crate) fn set_buttons_hidden(window: &WebviewWindow, hidden: bool) {
    on_window(window, move |ns_window| {
        for kind in [
            NSWindowButton::CloseButton,
            NSWindowButton::MiniaturizeButton,
            NSWindowButton::ZoomButton,
        ] {
            if let Some(button) = ns_window.standardWindowButton(kind) {
                button.setHidden(hidden);
            }
        }
    });
}

/// The app in front now.
pub(crate) fn front_app() -> Option<AppId> {
    let app = NSWorkspace::sharedWorkspace().frontmostApplication()?;
    Some(AppId(app.processIdentifier()))
}

/// Brings an app to the front, if it still runs; whether it was asked to.
pub(crate) fn activate(app: AppId) -> bool {
    NSRunningApplication::runningApplicationWithProcessIdentifier(app.0)
        .is_some_and(|running| running.activateWithOptions(NSApplicationActivationOptions::empty()))
}

/// The pointer, in the space Tauri's `monitor_from_point` takes here: the displays' global points,
/// from the main display's top left (`CGDisplayBounds`). Tauri's `cursor_position` gives physical
/// pixels instead, which on a Retina display land past it.
pub(super) fn pointer() -> (f64, f64) {
    let point = NSEvent::mouseLocation();
    let main = CGDisplayBounds(CGMainDisplayID());
    // AppKit counts up from the main display's bottom
    (point.x, main.size.height - point.y)
}

/// The middle of the display `display` (its `CGDirectDisplayID`), in `pointer`'s space; none for
/// a display gone.
pub(super) fn display_middle(display: u32) -> Option<(f64, f64)> {
    let bounds = CGDisplayBounds(display);
    (bounds.size.width > 0.0 && bounds.size.height > 0.0).then(|| {
        (
            bounds.origin.x + bounds.size.width / 2.0,
            bounds.origin.y + bounds.size.height / 2.0,
        )
    })
}
