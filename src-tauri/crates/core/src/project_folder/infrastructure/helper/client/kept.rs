//! What outlives one helper: what the next is told first, who gets the changes, and when the next
//! may start.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::project_folder::application::reader::{OnChange, SharedOnChange};
use crate::project_folder::domain::{DiskChange, FolderInfo};
use crate::shared::error::{UserFacingError, UserFacingErrorCode};
use crate::shared::sync::lock;

/// A helper that stops, or cannot start, sooner than this is not started again before this long:
/// one failing at once would otherwise be started at every request. One that ran longer makes
/// the app read the folder on screen again, which starts the next.
const STABLE_RUN: Duration = Duration::from_secs(10);

#[derive(Default)]
pub(super) struct Kept {
    /// Told to each helper first.
    pub(super) watched: Mutex<Option<(FolderInfo, SharedOnChange)>>,
    pub(super) hidden: AtomicBool,
    /// A helper stopped while the window was hidden: the folder on screen is read again when it
    /// shows.
    read_again: AtomicBool,
    /// No helper starts before then; meanwhile a request fails as the last start did.
    not_before: Mutex<Option<(Instant, UserFacingErrorCode)>>,
}

impl Kept {
    /// No helper starts for `STABLE_RUN`: the last one failed with `code`.
    pub(super) fn back_off(&self, code: UserFacingErrorCode) {
        *lock(&self.not_before) = Some((Instant::now() + STABLE_RUN, code));
    }

    /// Fails as the last helper did while the next one waits to start.
    pub(super) fn ensure_may_start(&self) -> anyhow::Result<()> {
        let waiting = *lock(&self.not_before);
        if let Some((at, code)) = waiting.filter(|(at, _)| Instant::now() < *at) {
            let error = anyhow::anyhow!("the helper starts again in {:?}", at - Instant::now());
            return Err(error.context(UserFacingError::new(code)));
        }
        Ok(())
    }

    /// The helper started at `started` stopped by itself: whether it ran long enough to read again
    /// what it watched, else the next one waits. Told before it shows as stopped, so no request
    /// starts the next one too soon.
    pub(super) fn stopped_after(&self, started: Instant) -> bool {
        let stable = started.elapsed() >= STABLE_RUN;
        if !stable {
            self.back_off(UserFacingErrorCode::HelperFailed);
        }
        stable
    }

    /// Keeps the folder watched, `None` for none, and what gets its changes. Whether one was
    /// watched before; `None` when it is the one watched already, which keeps its first
    /// `on_change`, as `Folders` says.
    pub(super) fn watch(&self, folder: Option<&FolderInfo>, on_change: OnChange) -> Option<bool> {
        let mut kept = lock(&self.watched);
        let same = |(watched, _): &(FolderInfo, SharedOnChange)| {
            folder.is_some_and(|f| f.root == watched.root)
        };
        if kept.as_ref().is_some_and(same) {
            return None;
        }
        let watched = folder.map(|f| (f.clone(), SharedOnChange::from(on_change)));
        Some(std::mem::replace(&mut *kept, watched).is_some())
    }

    /// A change of the folder at `change.root` to whom watches it: one of a folder the helper sent
    /// before it took the next watch goes to nobody.
    pub(super) fn hand_change(&self, change: DiskChange) {
        let watching = lock(&self.watched)
            .as_ref()
            .filter(|(folder, _)| folder.root == change.root)
            .map(|(_, on_change)| on_change.clone());
        if let Some(on_change) = watching {
            on_change(change);
        }
    }

    /// What the helper that stopped watched may have changed meanwhile: the app reads it again,
    /// which starts the next helper; once the window shows, when it does not.
    pub(super) fn read_again(&self) {
        if self.hidden.load(Ordering::Relaxed) {
            self.read_again.store(true, Ordering::Relaxed);
        } else {
            self.anything_changed();
        }
    }

    /// The window shows again: what waited for it is read.
    pub(super) fn read_if_missed(&self) {
        if self.read_again.swap(false, Ordering::Relaxed) {
            self.anything_changed();
        }
    }

    fn anything_changed(&self) {
        let watched = lock(&self.watched).clone();
        if let Some((folder, on_change)) = watched {
            on_change(DiskChange::anything(folder.root));
        }
    }
}
