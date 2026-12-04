//! What more than one module uses: how a command reaches its work and what crosses without being
//! JSON (`interfaces`), the files the app writes, the settings file, the log (`infrastructure`),
//! and the backend's texts (`texts`). Names no module.

pub(crate) mod infrastructure;
pub(crate) mod interfaces;
pub(crate) mod texts;
