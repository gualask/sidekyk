//! Everything of the window's session that differs by system: the tray, the global shortcuts,
//! capture, the window as each system shows it. Never reaches `application` nor `interfaces`:
//! what a tray item, a click or a press does comes as a callback from `bootstrap`.

pub(crate) mod capture;
pub(crate) mod global_shortcuts;
pub(crate) mod tray;
pub(crate) mod window;
