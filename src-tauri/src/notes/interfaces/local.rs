//! The desktop end of an agent call, invoked on a blocking worker.
use std::path::{Path, PathBuf};

use super::access::notes;
use crate::notes::application::Request;
use sidekyk_core::notes::application::agents::Answer;

pub(crate) fn handle(
    app: &tauri::AppHandle,
    request: Request,
    resolve: impl Fn(&Path) -> Option<PathBuf>,
    cancelled: &dyn Fn() -> bool,
) -> Answer {
    notes(app).for_agent(
        request.directory.as_deref(),
        request.project_id.as_deref(),
        request.operation,
        resolve,
        cancelled,
    )
}
