//! The commands and the URI scheme reading a project's folder by its id, each through the core's
//! `Reads`, which decides whether it may start the machine holding the folder.

pub(crate) mod diagram;
pub(crate) mod file_scheme;
pub(crate) mod links;
pub(crate) mod reading;
pub(crate) mod reads;
