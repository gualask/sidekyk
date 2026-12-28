//! Preferences and access in `desktop/application/settings.rs`, client registration in
//! `desktop/application/mcp_clients.rs`.

use crate::desktop::application::{mcp_clients::McpClients, settings};
use crate::shared::interfaces::blocking::blocking;
use sidekyk_core::settings::domain::{McpClient, McpClientStatus, Settings};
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

#[tauri::command]
pub(crate) async fn mcp_client_status(
    app: tauri::AppHandle,
    client: McpClient,
) -> Result<McpClientStatus, AppError> {
    blocking("mcp_client_status", app, move |app| {
        app.state::<McpClients>().status(client)
    })
    .await
}

#[tauri::command]
pub(crate) async fn set_mcp_client(
    app: tauri::AppHandle,
    client: McpClient,
    installed: bool,
) -> Result<McpClientStatus, AppError> {
    blocking("set_mcp_client", app, move |app| {
        app.state::<McpClients>()
            .set_installed(client, installed, || {
                app.state::<settings::AppliedSettings>().mcp_enabled()
            })
    })
    .await
}
