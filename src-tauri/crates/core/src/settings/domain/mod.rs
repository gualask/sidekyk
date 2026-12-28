//! The user's settings: what they hold and their defaults, and the global shortcuts (the window's,
//! capture's, the quick note's). Storing them and reaching the system belong to the layers around
//! it.

mod contracts;
mod global_shortcut;
mod mcp;
pub mod shortcut_keys;

pub use contracts::{
    take_sidebars_gone, GlobalShortcut, GlobalShortcutStatus, GlobalShortcutStatuses, Language,
    Settings, Theme,
};
pub use global_shortcut::{GlobalShortcuts, RegisterError, ShortcutAction, ShortcutRegistrar};
pub use mcp::{McpClient, McpClientStatus};
pub use shortcut_keys::ShortcutKeys;

#[cfg(test)]
mod frontend;
