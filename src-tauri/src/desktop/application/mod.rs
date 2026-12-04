//! The window's session: its first show, showing and hiding it, the compact window's stages and
//! frames, the capture going on and the areas waiting, the settings in effect, what a launch
//! opened, the app's own update. Inside it, `window -> compact_window -> compact_frame`,
//! `capture -> compact_window, window`, `settings -> window`.

pub(crate) mod capture;
mod compact_frame;
pub(crate) mod compact_window;
pub(crate) mod launch;
pub(crate) mod settings;
pub(crate) mod update;
pub(crate) mod window;
