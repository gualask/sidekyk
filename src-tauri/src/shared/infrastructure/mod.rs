//! The system's code more than one module uses: files written whole and read within a limit, the
//! one settings file, the log.

pub(crate) mod files;
pub(crate) mod logging;
pub(crate) mod settings_file;
pub(crate) mod stored_json;
