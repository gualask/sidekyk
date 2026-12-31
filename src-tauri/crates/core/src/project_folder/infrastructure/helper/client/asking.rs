//! A request to the helper and the wait for its reply; a helper that no longer answers is killed
//! by the request waiting on it.

use std::sync::atomic::Ordering;
use std::sync::mpsc::RecvTimeoutError;
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde_json::value::RawValue;

use super::super::protocol::Request;
use super::connection::{Connection, Incoming};
use super::{helper_failed, AgentFolders};
use crate::project_folder::domain::search::ContentFile;
use crate::shared::sync::lock;

/// A request waiting this long with nothing from the helper asks whether it still answers (a
/// `Ping`): a request may last, a search in contents or a switch running hooks, a helper may not
/// stop reading. Only while a request waits: an idle helper is never asked.
const PROBE_AFTER: Duration = Duration::from_secs(30);

/// A helper that answers no ping in this long is stuck (a WSL distro frozen): killed, the requests
/// waiting on it fail, and the next starts another. Generous: a busy machine answers in far less.
const PROBE_WAIT: Duration = Duration::from_secs(30);

/// When a request asks whether its helper still answers, and how long it waits for the answer:
/// shorter in a test.
#[derive(Clone, Copy)]
pub(super) struct Probe {
    pub(super) after: Duration,
    pub(super) wait: Duration,
}

impl Default for Probe {
    fn default() -> Self {
        Self {
            after: PROBE_AFTER,
            wait: PROBE_WAIT,
        }
    }
}

/// What a request is answered with: a value as JSON, or bytes as they are (an image).
enum Answer {
    Value(Box<RawValue>),
    Bytes(Vec<u8>),
}

impl AgentFolders {
    /// Sends `request` and waits for its reply, giving `contents` the files a search in contents
    /// finds meanwhile. Starts a helper if none runs.
    pub(super) fn call<T: DeserializeOwned>(
        &self,
        request: Request,
        contents: &dyn Fn(Vec<ContentFile>),
    ) -> anyhow::Result<T> {
        match self.answer(request, contents)? {
            Answer::Value(value) => Ok(serde_json::from_str(value.get())?),
            Answer::Bytes(_) => anyhow::bail!("the helper answered with bytes"),
        }
    }

    /// As `call`, for a request answered with bytes.
    pub(super) fn call_bytes(&self, request: Request) -> anyhow::Result<Vec<u8>> {
        match self.answer(request, &nothing)? {
            Answer::Bytes(bytes) => Ok(bytes),
            Answer::Value(_) => anyhow::bail!("the helper answered without bytes"),
        }
    }

    fn answer(
        &self,
        request: Request,
        contents: &dyn Fn(Vec<ContentFile>),
    ) -> anyhow::Result<Answer> {
        lock(&self.idle.state).busy += 1;
        let result = self.ask(request, contents);
        self.idle.touch(|state| state.busy -= 1);
        result
    }

    fn ask(&self, request: Request, contents: &dyn Fn(Vec<ContentFile>)) -> anyhow::Result<Answer> {
        let connection = match self.running() {
            Some(connection) => connection,
            None => self.start()?,
        };
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let waiting = connection.send(id, request).map_err(helper_failed)?;
        loop {
            match waiting.next(self.probe.after) {
                Ok(Incoming::Contents(files)) => contents(files),
                Ok(Incoming::Reply(Ok(value))) => return Ok(Answer::Value(value)),
                Ok(Incoming::Bytes(bytes)) => return Ok(Answer::Bytes(bytes)),
                Ok(Incoming::Reply(Err(error))) => return Err(error.into()),
                Err(RecvTimeoutError::Timeout) => self.ensure_answers(&connection)?,
                Err(RecvTimeoutError::Disconnected) => {
                    return Err(helper_failed(anyhow::anyhow!("the helper stopped")));
                }
            }
        }
    }

    /// Fails, its helper killed, when `connection` no longer reads and answers: a `Ping`, answered
    /// as it is read.
    fn ensure_answers(&self, connection: &Connection) -> anyhow::Result<()> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let answers = connection
            .send(id, Request::Ping)
            .is_ok_and(|ping| matches!(ping.next(self.probe.wait), Ok(Incoming::Reply(Ok(_)))));
        if answers {
            return Ok(());
        }
        tracing::warn!("the helper does not answer: stopping it");
        connection.kill();
        Err(helper_failed(anyhow::anyhow!("the helper does not answer")))
    }

    /// Sends `request` to the helper running without waiting, and starts none: what a helper
    /// must know is in `Kept`, told to the next one first.
    pub(super) fn tell(&self, request: Request) {
        let Some(connection) = self.running() else {
            return;
        };
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        if let Err(error) = connection.write(id, request) {
            tracing::debug!(error = %format!("{error:#}"), "the helper was not told");
        }
    }
}

/// For a request that streams nothing before its reply.
pub(super) fn nothing(_: Vec<ContentFile>) {}
