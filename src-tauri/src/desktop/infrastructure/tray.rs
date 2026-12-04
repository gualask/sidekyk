//! The tray icon and its menu: show the window, start a capture or open a quick note (where they
//! are built), quit. What an item or a click does is the caller's; the labels come as values, in
//! the language in effect.

use crate::shared::texts::Texts;
use std::panic::{catch_unwind, AssertUnwindSafe};

use tauri::image::Image;
use tauri::menu::{IsMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::desktop::infrastructure::capture::CAPTURE_BUILT;
use crate::desktop::infrastructure::window::QUICK_NOTE_BUILT;

/// An item of the tray's menu.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TrayItem {
    Show,
    Capture,
    Note,
    Quit,
}

impl TrayItem {
    const ALL: [Self; 4] = [Self::Show, Self::Capture, Self::Note, Self::Quit];

    /// The item named by a menu event's id.
    fn with_id(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|candidate| candidate.id() == id)
    }

    fn id(self) -> &'static str {
        match self {
            Self::Show => "show",
            Self::Capture => "capture",
            Self::Note => "note",
            Self::Quit => "quit",
        }
    }
}

/// The menu's labels, in the language in effect.
#[derive(Clone, Copy)]
pub(crate) struct TrayLabels {
    pub(crate) show: &'static str,
    pub(crate) capture: &'static str,
    pub(crate) note: &'static str,
    pub(crate) quit: &'static str,
}

impl TrayLabels {
    /// The tray menu's labels among the backend's texts.
    pub(crate) fn of_texts(texts: &Texts) -> Self {
        Self {
            show: texts.show,
            capture: texts.capture,
            note: texts.note,
            quit: texts.quit,
        }
    }

    fn of(self, item: TrayItem) -> &'static str {
        match item {
            TrayItem::Show => self.show,
            TrayItem::Capture => self.capture,
            TrayItem::Note => self.note,
            TrayItem::Quit => self.quit,
        }
    }
}

/// What each item chosen, or a click on the icon, does.
pub(crate) struct TrayActions {
    pub(crate) show: fn(&AppHandle),
    pub(crate) capture: fn(&AppHandle),
    pub(crate) note: fn(&AppHandle),
    pub(crate) quit: fn(&AppHandle),
    pub(crate) click: fn(&AppHandle),
}

impl TrayActions {
    fn of(&self, item: TrayItem) -> fn(&AppHandle) {
        match item {
            TrayItem::Show => self.show,
            TrayItem::Capture => self.capture,
            TrayItem::Note => self.note,
            TrayItem::Quit => self.quit,
        }
    }
}

/// Managed once the icon is in the tray, which Tauri keeps until the app exits: its menu's items,
/// to speak another language.
struct Tray(Vec<(TrayItem, MenuItem<tauri::Wry>)>);

/// Puts the icon in the tray. On Linux, Tauri loads libayatana-appindicator3 (or
/// libappindicator3) at runtime and panics without it: the app then goes on with no tray.
pub(crate) fn start(app: &AppHandle, labels: TrayLabels, actions: TrayActions) {
    match catch_unwind(AssertUnwindSafe(|| build(app, labels, actions))) {
        Ok(Ok(tray)) => {
            app.manage(tray);
        }
        Ok(Err(error)) => tracing::warn!(error = %format!("{error:#}"), "no tray icon"),
        Err(_) => tracing::warn!("no tray icon: the system has no tray library"),
    }
}

/// Whether the icon is in the tray, to bring the window back once closed.
pub(crate) fn is_up(app: &AppHandle) -> bool {
    app.try_state::<Tray>().is_some()
}

/// Whether this system's menu has the item.
fn built(item: TrayItem) -> bool {
    match item {
        TrayItem::Show | TrayItem::Quit => true,
        TrayItem::Capture => CAPTURE_BUILT,
        TrayItem::Note => QUICK_NOTE_BUILT,
    }
}

fn build(app: &AppHandle, labels: TrayLabels, actions: TrayActions) -> tauri::Result<Tray> {
    let items = menu_items(app, labels)?;
    let menu = menu(app, &items)?;
    let click = actions.click;
    TrayIconBuilder::new()
        .icon(icon(app))
        // drawn by macOS in the menu bar's colors; elsewhere the app's icon, in color
        .icon_as_template(cfg!(target_os = "macos"))
        .tooltip("Sidekyk")
        .menu(&menu)
        // a click shows the window and the right button opens the menu, on macOS and Windows; on
        // Linux the appindicator reports no clicks, so every click opens the menu
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| {
            if let Some(chosen) = TrayItem::with_id(event.id.as_ref()) {
                actions.of(chosen)(app);
            }
        })
        .on_tray_icon_event(move |tray, event| {
            if is_left_click(&event) {
                click(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(Tray(items))
}

/// The menu's items this system builds, in the language of `labels`.
fn menu_items(
    app: &AppHandle,
    labels: TrayLabels,
) -> tauri::Result<Vec<(TrayItem, MenuItem<tauri::Wry>)>> {
    TrayItem::ALL
        .into_iter()
        .filter(|item| built(*item))
        .map(|item| {
            let entry = MenuItem::with_id(app, item.id(), labels.of(item), true, None::<&str>)?;
            Ok((item, entry))
        })
        .collect()
}

fn menu(
    app: &AppHandle,
    items: &[(TrayItem, MenuItem<tauri::Wry>)],
) -> tauri::Result<Menu<tauri::Wry>> {
    let entries: Vec<&dyn IsMenuItem<tauri::Wry>> = items
        .iter()
        .map(|(_, entry)| entry as &dyn IsMenuItem<tauri::Wry>)
        .collect();
    Menu::with_items(app, &entries)
}

/// A click of the left button, once released.
fn is_left_click(event: &TrayIconEvent) -> bool {
    matches!(
        event,
        TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        }
    )
}

/// A monochrome glyph on macOS, where the menu bar wants a template; the app's icon elsewhere.
fn icon(app: &AppHandle) -> Image<'static> {
    let glyph = tauri::include_image!("icons/tray-template.png");
    if cfg!(target_os = "macos") {
        return glyph;
    }
    app.default_window_icon()
        .cloned()
        .map(Image::to_owned)
        .unwrap_or(glyph)
}

/// The menu in another language: queued on the main thread, where Tauri changes it anyway, so the
/// caller does not wait.
pub(crate) fn speak(app: &AppHandle, labels: TrayLabels) {
    if !is_up(app) {
        return;
    }
    let handle = app.clone();
    let queued = app.run_on_main_thread(move || {
        let tray = handle.state::<Tray>();
        let result = tray
            .0
            .iter()
            .try_for_each(|(item, entry)| entry.set_text(labels.of(*item)));
        if let Err(error) = result {
            tracing::warn!(%error, "could not update the tray menu");
        }
    });
    if let Err(error) = queued {
        tracing::warn!(%error, "could not queue the tray menu's update");
    }
}
