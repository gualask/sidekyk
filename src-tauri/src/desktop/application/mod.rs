//! The window's session: its first show, showing and hiding it, the compact window's stages and
//! frames, capture, settings in effect, MCP client registrations, what a launch opened and
//! the app's update. Internal dependencies are `window -> compact_window`,
//! `capture -> compact_window, window`, `mcp_clients -> settings` and `settings -> window`.

pub(crate) mod capture;
pub(crate) mod compact_window;
pub(crate) mod launch;
pub(crate) mod mcp_clients;
pub(crate) mod note_session;
pub(crate) mod settings;
pub(crate) mod update;
pub(crate) mod window;
