//! The settings' commands (`desktop/application/settings.rs`).

use crate::desktop::application::settings;
use crate::shared::interfaces::blocking::blocking;
use sidekyk_core::settings::domain::Settings;
use sidekyk_core::shared::error::AppError;
use tauri::Manager;

#[tauri::command]
/// Every setting, as in effect. Async, so off the main thread: a change of the settings holds
/// them while it waits on the main thread (the shortcuts it registers, the tray's text, the
/// theme), and a read there would wait for it in turn.
pub(crate) async fn get_settings(app: tauri::AppHandle) -> Settings {
    app.state::<settings::AppliedSettings>().current()
}

#[tauri::command]
/// Applies what changed of the settings at once and stores them; the same settings again do
/// nothing. A global shortcut the system turns down fails before anything changes; a failure to
/// store them leaves ordinary preferences applied for this session. MCP access must persist.
pub(crate) async fn set_settings(
    app: tauri::AppHandle,
    settings: Settings,
) -> Result<Settings, AppError> {
    blocking("set_settings", app, move |app| {
        settings::change(app, settings)
    })
    .await
}

#[tauri::command]
pub(crate) async fn agent_executable() -> Option<String> {
    settings::agent_executable()
}
