//! The app's side: a helper, a child process talking over its stdin and stdout (`protocol`),
//! asked what `Folders` asks (`requests`, each sent and waited for by `asking`). A helper that
//! stops is started again on the next request that waits for a reply, told first the folder watched
//! and whether the window shows, as they are then (`kept`). Each helper is a `connection`, its
//! output read by `output`; one that watches nothing and was asked nothing for a while is closed by
//! `idle`.

mod asking;
mod connection;
mod idle;
mod kept;
mod output;
mod requests;

use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::protocol::Request;
use crate::project_folder::application::reader::OnChange;
use crate::project_folder::domain::FolderInfo;
use crate::shared::error::{user_facing_code, UserFacingError, UserFacingErrorCode};
use crate::shared::sync::lock;
use asking::{nothing, Probe};
use connection::Connection;
use idle::{close_when_idle, Idle, IDLE_EXIT};
use kept::Kept;

/// How a helper starts: the command, once whatever it needs is ready (installed in a distro).
type Start = Box<dyn Fn() -> anyhow::Result<Command> + Send + Sync>;

/// The helper running, if any. Held only to look: a helper starts under `starting`.
type Slot = Arc<Mutex<Option<Arc<Connection>>>>;

pub struct AgentFolders {
    /// The local binary, or `wsl.exe` running it in a distro.
    start: Start,
    connection: Slot,
    starting: Mutex<()>,
    next_id: Arc<AtomicU64>,
    kept: Arc<Kept>,
    idle: Arc<Idle>,
    probe: Probe,
}

impl AgentFolders {
    /// A client that closes its helper `IDLE_EXIT` after its last request, when it watches nothing.
    pub fn new(start: impl Fn() -> anyhow::Result<Command> + Send + Sync + 'static) -> Self {
        Self::closing_after(IDLE_EXIT, start)
    }

    /// As `new`, closing an idle helper after `after`.
    pub fn closing_after(
        after: Duration,
        start: impl Fn() -> anyhow::Result<Command> + Send + Sync + 'static,
    ) -> Self {
        let this = Self {
            start: Box::new(start),
            connection: Slot::default(),
            starting: Mutex::default(),
            next_id: Arc::new(AtomicU64::new(1)),
            kept: Arc::default(),
            idle: Arc::new(Idle::new(after)),
            probe: Probe::default(),
        };
        let (idle, slot, kept) = (
            this.idle.clone(),
            this.connection.clone(),
            this.kept.clone(),
        );
        std::thread::spawn(move || close_when_idle(&idle, &slot, &kept));
        this
    }

    /// As this client, asking a helper silent for `after` whether it answers, and killing it when
    /// it does not answer within `wait`.
    pub fn probing(mut self, after: Duration, wait: Duration) -> Self {
        self.probe = Probe { after, wait };
        self
    }

    /// Whether a helper runs now: a request would not start one.
    pub fn is_running(&self) -> bool {
        self.running().is_some()
    }

    /// How the helper's WSL distro names `windows`, a path of Windows (`wslpath -u`, run there).
    /// Starts a helper if none runs.
    pub fn linux_path(&self, windows: &str) -> anyhow::Result<String> {
        let windows = windows.to_string();
        self.call(Request::LinuxPath { windows }, &nothing)
    }

    fn running(&self) -> Option<Arc<Connection>> {
        lock(&self.connection)
            .as_ref()
            .filter(|c| c.is_running())
            .cloned()
    }

    /// Starts a helper, unless another caller just did, or one failed too recently.
    fn start(&self) -> anyhow::Result<Arc<Connection>> {
        let _starting = lock(&self.starting);
        if let Some(connection) = self.running() {
            return Ok(connection);
        }
        self.kept.ensure_may_start()?;
        let spawned = (self.start)().and_then(|command| Connection::spawn(command, &self.kept));
        let connection = spawned.map_err(|error| {
            let error = helper_failed(error);
            let code = user_facing_code(&error).unwrap_or(UserFacingErrorCode::HelperFailed);
            self.kept.back_off(code);
            error
        })?;
        // published before it is told anything: what changes meanwhile reaches it either way
        *lock(&self.connection) = Some(connection.clone());
        connection
            .tell_kept(&self.kept, &self.next_id)
            .map_err(helper_failed)?;
        Ok(connection)
    }

    /// `Folders::watch`: kept, to tell each helper first, and told to the one running.
    fn tell_watch(&self, folder: Option<&FolderInfo>, on_change: OnChange) {
        let Some(was_watching) = self.kept.watch(folder, on_change) else {
            return;
        };
        // never waits, nor starts a helper (the caller may be the main thread, and a WSL distro
        // slow to start): the next one is told first, and a read of the folder starts it
        self.tell(Request::Watch {
            folder: folder.cloned(),
        });
        // idle from now once it watches nothing; a switch elsewhere does not keep it alive
        if was_watching || folder.is_some() {
            self.idle.touch(|_| {});
        }
    }

    /// `Folders::set_visible`. Does not wait, as the window's visibility is told on the main
    /// thread: a change missed while hidden comes as a change of the folder watched.
    fn tell_visible(&self, visible: bool) {
        self.kept.hidden.store(!visible, Ordering::Relaxed);
        self.tell(Request::SetVisible { visible });
        if visible {
            self.kept.read_if_missed();
        }
    }
}

impl Drop for AgentFolders {
    fn drop(&mut self) {
        self.idle.touch(|state| state.gone = true);
        if let Some(connection) = lock(&self.connection).take() {
            connection.close();
        }
    }
}

/// A helper that could not start, or stopped, as the user is told it (`helper_failed`); a failure
/// with a code of its own, such as a WSL distro gone, keeps it.
fn helper_failed(error: anyhow::Error) -> anyhow::Error {
    if user_facing_code(&error).is_some() {
        return error;
    }
    error.context(UserFacingError::new(UserFacingErrorCode::HelperFailed))
}
