//! Sidekyk's native backend (Tauri): each capability's entry points and system adapters
//! (`project_folder`, `projects`, `notes`, `search`, `settings`), the window's session (`desktop`),
//! what they share (`shared`), and the composition root (`bootstrap`), the only place that names
//! both adapters and entry points.

mod bootstrap;
mod desktop;
mod notes;
mod project_folder;
mod projects;
mod search;
mod settings;
mod shared;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Boots the Tauri application through the composition root.
pub fn run() {
    bootstrap::run();
}
