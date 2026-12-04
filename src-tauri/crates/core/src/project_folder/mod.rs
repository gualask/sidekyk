//! A project's folder on the machine holding it, with or without git: its tree and files, what
//! changed in it (`domain::repository`, git only), its previews, colors and searches, as the app
//! reads it here or through the helper, which serves this module on another machine.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod interfaces;
