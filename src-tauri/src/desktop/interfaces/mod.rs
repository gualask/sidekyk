//! The window session's entry points: the window's and the compact window's commands, capture's
//! commands and scheme, the settings' commands, what the tray's items and the global shortcuts do,
//! the command line, the app's events, the update and diagnostics. No entry point imports another.

pub(crate) mod capture;
pub(crate) mod cli;
pub(crate) mod compact_window;
pub(crate) mod diagnostics;
pub(crate) mod launch;
pub(crate) mod lifecycle;
pub(crate) mod settings;
pub(crate) mod shortcuts;
pub(crate) mod tray;
pub(crate) mod update;
pub(crate) mod window;
