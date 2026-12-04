//! How the commands reach a project's folder: by its id, through the core's `Reads`.

use tauri::{AppHandle, Manager};

use crate::shared::interfaces::blocking::blocking;
use sidekyk_core::project_folder::application::ports::FolderLookup;
use sidekyk_core::project_folder::application::reads::Reads;
use sidekyk_core::shared::error::AppError;

/// Runs `work` off the async runtime on the reads of the folders of the projects the user added,
/// by their ids; each read decides whether it may start the machine holding its folder.
pub(crate) async fn reading<T: Send + 'static>(
    command: &'static str,
    app: AppHandle,
    work: impl FnOnce(Reads<'_>) -> anyhow::Result<T> + Send + 'static,
) -> Result<T, AppError> {
    blocking(command, app, move |app| {
        work(Reads(&**app.state::<Box<dyn FolderLookup>>()))
    })
    .await
}
