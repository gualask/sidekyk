//! The system's code more than one module uses: a child process within limits.

pub(crate) mod process;

pub use process::run_hidden;
