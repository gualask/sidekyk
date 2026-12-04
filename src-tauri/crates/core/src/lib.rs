//! Sidekyk without Tauri: its capabilities as modules, each with the layers it needs (`domain`,
//! `application`, `infrastructure`, `interfaces`), and what more than one of them uses (`shared`).
//! The app runs all of it; the helper runs `project_folder`, which reads a project's folder on the
//! machine holding it.

pub mod notes;
pub mod project_folder;
pub mod projects;
pub mod search;
pub mod settings;
pub mod shared;
