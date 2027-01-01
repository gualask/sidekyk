//! One typed operation per private connection, one at a time.
use serde::{Deserialize, Serialize};
use sidekyk_core::notes::domain::{
    agents::{Operation, Outcome},
    MAX_NOTE_JSON_BYTES,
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

/// Room for the longest text of a note and the request envelope.
pub(crate) const REQUEST_LIMIT: usize = MAX_NOTE_JSON_BYTES + 64 * 1024;

/// A client targets its launch directory unless a call selects a project. Clients send several
/// calls at once, above all those that only read: each waits its turn, and leaves it if cancelled.
pub(crate) struct Bridge<F> {
    directory: Option<PathBuf>,
    call: F,
    turns: Mutex<()>,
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
            turns: Mutex::new(()),
        }
    }

    pub(crate) async fn invoke(&self, project_id: Option<String>, operation: Operation) -> Outcome {
        let _turn = self.turns.lock().await;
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
    use std::cell::{Cell, RefCell};

    use super::*;
    use sidekyk_core::notes::domain::agents::Reply;

    fn projects() -> Operation {
        Operation::ListProjects { cursor: None }
    }

    #[tokio::test]
    async fn overlapping_calls_are_served_one_at_a_time_in_their_order() {
        let (busy, served) = (Cell::new(false), RefCell::new(Vec::new()));
        let bridge = Bridge::new(None, |request: Request| {
            let (busy, served) = (&busy, &served);
            async move {
                assert!(!busy.replace(true), "two calls at once");
                tokio::task::yield_now().await;
                busy.set(false);
                served.borrow_mut().push(request.project_id.unwrap());
                Ok(Reply::Text(String::new()))
            }
        });
        let call = |project: &str| bridge.invoke(Some(project.into()), projects());
        let (a, b, c) = tokio::join!(call("a"), call("b"), call("c"));
        assert!([a, b, c].iter().all(Result::is_ok));
        assert_eq!(*served.borrow(), ["a", "b", "c"]);
    }

    #[tokio::test]
    async fn a_call_cancelled_while_served_or_waiting_leaves_its_turn() {
        let bridge = Bridge::new(None, |request: Request| async move {
            if request.project_id.is_none() {
                std::future::pending::<()>().await;
            }
            Ok(Reply::Text("ready".into()))
        });
        let ready = || bridge.invoke(Some("shop".into()), projects());
        {
            let mut served = std::pin::pin!(bridge.invoke(None, projects()));
            let mut waiting = std::pin::pin!(ready());
            tokio::select! {
                biased;
                _ = &mut served => panic!("it never ends"),
                _ = &mut waiting => panic!("it waits for its turn"),
                () = tokio::task::yield_now() => {}
            }
        }
        let next = tokio::time::timeout(std::time::Duration::from_secs(3), ready());
        assert!(matches!(next.await.unwrap(), Ok(Reply::Text(text)) if text == "ready"));
    }
}
