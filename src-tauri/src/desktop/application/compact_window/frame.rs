//! The window's frame for each compact view, in points: the quick note's size and its place on the
//! display under the pointer, the capture window's fitted to its image on the display it was taken
//! on, and the frame it had before, back.

use tauri::{AppHandle, LogicalPosition, LogicalRect, LogicalSize, Size, WebviewWindow};

use crate::desktop::infrastructure::window::{self as system, Display};

/// The quick note's size; the page's box has it too (`QuickNote.tsx`), for a window that cannot
/// shrink.
const QUICK_NOTE: LogicalSize<f64> = LogicalSize::new(560.0, 168.0);

/// The capture window's share of its display at most, each way.
const CAPTURE_SHARE: f64 = 0.7;
/// The capture window's least size, which keeps its fields usable.
const CAPTURE_MIN: LogicalSize<f64> = LogicalSize::new(560.0, 400.0);
/// The capture window's room around its image: the strip of images, the text, the destination
/// and the keys below, the margins around (`CaptureWindow.tsx`).
const CAPTURE_AROUND: LogicalSize<f64> = LogicalSize::new(32.0, 232.0);

/// A compact view's frame: its size, and its place unless no display was found, where the window
/// stays where it is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Frame {
    pub(super) size: LogicalSize<f64>,
    place: Option<LogicalPosition<f64>>,
}

/// The quick note's frame: centered on `display`, a quarter down.
pub(super) fn quick_note_frame(display: Option<Display>) -> Frame {
    let place = display.map(|Display { room, .. }| {
        LogicalPosition::new(
            centered(room.position.x, room.size.width, QUICK_NOTE.width),
            (room.position.y + room.size.height / 4.0).round(),
        )
    });
    Frame {
        size: QUICK_NOTE,
        place,
    }
}

/// The capture window's frame: fitted to an image of `image` pixels and centered on `display`,
/// where it was taken, at its scale.
pub(super) fn capture_frame(display: Option<Display>, image: (u32, u32)) -> Frame {
    let Some(Display { room, scale }) = display else {
        return Frame {
            size: CAPTURE_MIN,
            place: None,
        };
    };
    let image = LogicalSize::new(f64::from(image.0) / scale, f64::from(image.1) / scale);
    let size = capture_size(room.size, image);
    let place = LogicalPosition::new(
        centered(room.position.x, room.size.width, size.width),
        centered(room.position.y, room.size.height, size.height),
    );
    Frame {
        size,
        place: Some(place),
    }
}

/// The capture window's size in a display's `room`: the image and the room around it, within
/// `CAPTURE_SHARE` of the display, at least `CAPTURE_MIN` (the display's, if smaller).
fn capture_size(room: LogicalSize<f64>, image: LogicalSize<f64>) -> LogicalSize<f64> {
    let side = |image: f64, around: f64, room: f64, least: f64| {
        let most = (room * CAPTURE_SHARE).round();
        (image + around).clamp(least.min(room), most.max(least.min(room)))
    };
    LogicalSize::new(
        side(
            image.width,
            CAPTURE_AROUND.width,
            room.width,
            CAPTURE_MIN.width,
        ),
        side(
            image.height,
            CAPTURE_AROUND.height,
            room.height,
            CAPTURE_MIN.height,
        ),
    )
}

/// Where a side `length` long starts, centered in a room of `room` from `start`.
fn centered(start: f64, room: f64, length: f64) -> f64 {
    (start + (room - length) / 2.0).round()
}

/// Gives the window a compact view's `frame`, without a least size nor its buttons.
pub(super) fn shrink(window: &WebviewWindow, frame: Frame) {
    let _ = window.set_min_size(None::<Size>);
    system::set_frame(window, frame.size, frame.place);
    system::set_buttons_hidden(window, true);
}

/// Gives the window the frame it had `before` the view, its least size and its buttons.
pub(super) fn restore(app: &AppHandle, window: &WebviewWindow, before: LogicalRect<f64, f64>) {
    system::set_frame(window, before.size, Some(before.position));
    let _ = window.set_min_size(min_size(app));
    system::set_buttons_hidden(window, false);
}

/// The window's least size, as configured (`tauri.conf.json`).
fn min_size(app: &AppHandle) -> Option<Size> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == system::MAIN_WINDOW)?;
    let (width, height) = (config.min_width?, config.min_height?);
    Some(LogicalSize::new(width, height).into())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A display of 1470x923 points below its menu bar, two pixels to a point.
    const RETINA: Display = Display {
        room: LogicalRect {
            position: LogicalPosition::new(0.0, 33.0),
            size: LogicalSize::new(1470.0, 923.0),
        },
        scale: 2.0,
    };
    /// A display at its left, a pixel to a point.
    const LEFT: Display = Display {
        room: LogicalRect {
            position: LogicalPosition::new(-1920.0, -100.0),
            size: LogicalSize::new(1920.0, 1080.0),
        },
        scale: 1.0,
    };

    #[test]
    fn the_note_sits_centered_a_quarter_down_its_display() {
        let place = |display| quick_note_frame(display).place;
        assert_eq!(
            place(Some(RETINA)),
            Some(LogicalPosition::new(455.0, 264.0))
        );
        assert_eq!(
            place(Some(LEFT)),
            Some(LogicalPosition::new(-1240.0, 170.0))
        );
        assert_eq!(place(None), None);
    }

    #[test]
    fn the_capture_window_fits_its_image_within_its_share_of_the_display() {
        let size = |w, h| capture_size(RETINA.room.size, LogicalSize::new(w, h));
        // a small area: the least size
        assert_eq!(size(120.0, 80.0), LogicalSize::new(560.0, 400.0));
        // a middle one: the image and the room around it
        assert_eq!(size(700.0, 300.0), LogicalSize::new(732.0, 532.0));
        // the whole display: 70% of it
        assert_eq!(size(1470.0, 923.0), LogicalSize::new(1029.0, 646.0));
        // a display smaller than the least size: the display
        let tiny = capture_size(
            LogicalSize::new(500.0, 300.0),
            LogicalSize::new(400.0, 200.0),
        );
        assert_eq!(tiny, LogicalSize::new(500.0, 300.0));
    }

    #[test]
    fn the_capture_window_sits_centered_on_its_display_as_large_as_the_image_looks_there() {
        let frame = |display, image| capture_frame(Some(display), image);
        let expected = |x, y| Frame {
            size: LogicalSize::new(732.0, 532.0),
            place: Some(LogicalPosition::new(x, y)),
        };
        // 700x300 points on each, whatever their pixels
        assert_eq!(frame(RETINA, (1400, 600)), expected(369.0, 229.0));
        assert_eq!(frame(LEFT, (700, 300)), expected(-1326.0, 174.0));
    }
}
