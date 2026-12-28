//! One typed operation per private connection.
use serde::{Deserialize, Serialize};
use sidekyk_core::notes::domain::{
    agents::{Failure, Operation, Outcome},
    MAX_NOTE_BYTES,
};
use std::future::Future;
use std::path::PathBuf;
use tokio::sync::Mutex;

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Request {
    pub directory: Option<PathBuf>,
    pub project_id: Option<String>,
    pub operation: Operation,
}

/// Room for a note with every byte JSON-escaped and the request envelope.
pub(crate) const REQUEST_LIMIT: usize = MAX_NOTE_BYTES * 6 + 64 * 1024;

/// A client targets its launch directory unless a call selects a project.
/// The held permit is released on completion and cancellation alike.
pub(crate) struct Bridge<F> {
    directory: Option<PathBuf>,
    call: F,
    active: Mutex<()>,
}

impl<F, Fut> Bridge<F>
where
    F: Fn(Request) -> Fut,
    Fut: Future<Output = Outcome>,
{
    pub(crate) fn new(directory: Option<PathBuf>, call: F) -> Self {
        Self {
            directory,
            call,
            active: Mutex::new(()),
        }
    }

    pub(crate) async fn invoke(&self, project_id: Option<String>, operation: Operation) -> Outcome {
        let _active = self.active.try_lock().map_err(|_| Failure::Busy)?;
        (self.call)(Request {
            directory: self.directory.clone(),
            project_id,
            operation,
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sidekyk_core::notes::domain::agents::Reply;

    #[tokio::test]
    async fn cancellation_releases_a_busy_bridge() {
        let entered = tokio::sync::Notify::new();
        let signal = &entered;
        let bridge = Bridge::new(None, |request: Request| async move {
            if request.project_id.is_none() {
                signal.notify_one();
                std::future::pending::<()>().await;
            }
            Ok(Reply::Text("ready".into()))
        });
        let lists = || Operation::ListLists { cursor: None };
        let next = || bridge.invoke(Some("shop".into()), lists());
        let overlap = async {
            entered.notified().await;
            next().await
        };
        let check = async {
            tokio::select! {
                _ = bridge.invoke(None, lists()) => panic!("the first request must still be waiting"),
                result = overlap => assert!(matches!(result, Err(Failure::Busy))),
            }
            assert!(matches!(next().await, Ok(Reply::Text(value)) if value == "ready"));
        };
        tokio::time::timeout(std::time::Duration::from_secs(3), check)
            .await
            .unwrap();
    }
}
