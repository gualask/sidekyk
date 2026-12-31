//! `sidekyk-agent`: runs where the projects' folders are (a WSL distro) and answers the app over
//! its stdin and stdout (`docs/features/wsl-helper.md`). `version` prints its version: the app runs
//! it to know the helper runs before it starts one; `serve` removes the other builds installed
//! beside it and answers until the app closes stdin. It logs on stderr, which the app writes to
//! its own log.

mod other_helpers;

use std::process::ExitCode;
use std::sync::Arc;

use sidekyk_core::project_folder::application::reader::LocalFolders;
use sidekyk_core::project_folder::infrastructure::git_cli::LocalFolderBackend;
use sidekyk_core::project_folder::infrastructure::helper::{SERVE_COMMAND, VERSION_COMMAND};
use sidekyk_core::project_folder::infrastructure::watcher::LocalFolderWatcher;
use sidekyk_core::project_folder::interfaces::helper_server::serve;

fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        Some(VERSION_COMMAND) => {
            println!("{}", env!("CARGO_PKG_VERSION"));
            ExitCode::SUCCESS
        }
        Some(SERVE_COMMAND) => serve_app(),
        _ => {
            eprintln!("usage: sidekyk-agent {VERSION_COMMAND} | {SERVE_COMMAND}");
            ExitCode::from(2)
        }
    }
}

/// `serve`: logs on stderr, removes the other helpers, then answers the app until it closes stdin.
fn serve_app() -> ExitCode {
    log_to_stderr();
    let this = std::env::current_exe();
    if let Err(error) = this.and_then(|this| other_helpers::remove_other_helpers(&this)) {
        tracing::warn!(%error, "could not remove the other helpers");
    }
    let folders = LocalFolders::new(
        Arc::new(LocalFolderBackend::default()),
        Arc::new(LocalFolderWatcher::default()),
    );
    match serve(folders, std::io::stdin(), std::io::stdout()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            tracing::error!(error = %format!("{error:#}"), "stopped serving");
            ExitCode::FAILURE
        }
    }
}

/// Every event from `debug` on stderr, which the app writes to its own log.
fn log_to_stderr() {
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        // the app's log has the time; the level comes first, for the app to read it
        .without_time()
        .with_target(false)
        .with_max_level(tracing::Level::DEBUG)
        .init();
}
