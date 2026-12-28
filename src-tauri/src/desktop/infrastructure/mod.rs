//! Everything of the window's session that differs by system: the tray, the global shortcuts,
//! capture, the window as each system shows it. Never reaches `application` nor `interfaces`:
//! what a tray item, a click or a press does comes as a callback from `bootstrap`.

pub(crate) mod capture;
pub(crate) mod global_shortcuts;
pub(crate) mod mcp_clients;
pub(crate) mod tray;
pub(crate) mod window;

/// The executable another process can launch again, even after an AppImage unmounts.
pub(crate) fn launch_executable() -> Option<std::path::PathBuf> {
    #[cfg(target_os = "linux")]
    if let Some(path) = std::env::var_os("APPIMAGE").filter(|p| !p.is_empty()) {
        return Some(path.into());
    }
    std::env::current_exe().ok()
}
