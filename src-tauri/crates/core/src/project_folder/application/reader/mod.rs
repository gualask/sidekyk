//! The folders this process reads, repositories or not, as the app shows them: each one's reads
//! shared while in flight, its files kept until they may have changed, the one on screen watched.
//! The app runs it for its local projects; the helper runs it inside a WSL distro, answering over
//! a pipe (`docs/features/wsl.md`). The caller checks that a repository is one the user added
//! before naming it.

mod contents;
mod per_repository;
mod port;
mod repositories;
mod sizes;
mod trees;
mod visibility;
mod watch;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, Weak};

use crate::project_folder::domain::repository::{
    ChangedFile, RepositorySnapshot, RepositorySummary,
};
use crate::project_folder::domain::syntax::ColorCache;
use crate::project_folder::domain::{FileTree, FolderBackend, FolderWatcher, WatchedFolders};

use contents::LastContents;
use per_repository::PerRepository;
pub use port::{ContentRun, Folders, OnChange, WatchTurn};
use sizes::SizeRuns;
use trees::CachedTree;
use visibility::Visibility;
use watch::Watched;

pub struct LocalFolders {
    /// Itself, for the watcher it starts to reach back without keeping it alive.
    this: Weak<Self>,
    backend: Arc<dyn FolderBackend>,
    watcher: Arc<dyn FolderWatcher>,
    colors: ColorCache,
    /// Only the repository on screen is watched. Kept apart from the rest, since starting a
    /// watcher can take a while (on Linux it walks the tree) and must not hold up reads.
    watched: Mutex<Option<Watched>>,
    /// Counts the repositories put on screen: a batch of a watcher replaced since is dropped.
    generation: AtomicU64,
    /// Counts the watches asked for (`next_watch`), and the last one done, changed under
    /// `watched`'s lock: an older one coming late is dropped.
    watch_turns: AtomicU64,
    watch_done: AtomicU64,
    /// The folder on screen has no watch: it could not start (the folder missing, no git there),
    /// or may have gone with the folder. Tried again by `watch_again`.
    unwatched: AtomicBool,
    /// Kept apart from `watched`, which is held while a watcher starts: the app reports the
    /// window's visibility on its main thread, which must not wait for that.
    visibility: Mutex<Visibility>,
    /// The folders watched where the system watches one folder at a time (inotify).
    folders: Mutex<Option<WatchedFolders>>,
    snapshots: PerRepository<RepositorySnapshot>,
    /// Every project on screen asks for its summary at once.
    summaries: PerRepository<RepositorySummary>,
    /// The changed files of each repository's last snapshot, which the palette searches without
    /// running git. Only the repository on screen has snapshots.
    changed: Mutex<HashMap<String, Arc<[ChangedFile]>>>,
    /// The files of the folder on screen: read when first asked for, and again only after its
    /// watcher saw a file added or removed, or the git dir change.
    trees: Mutex<HashMap<String, CachedTree>>,
    tree_reads: PerRepository<Arc<FileTree>>,
    /// The last search in contents that read every file it was given, for the next one to read
    /// only the files it found when the text grew. Dropped at any change the watcher sees.
    contents: Mutex<Option<LastContents>>,
    /// Counts the searches in contents started or stopped: a search goes on while it is the last.
    content_runs: AtomicU64,
    /// The walk summing a folder's size, one at a time.
    sizes: SizeRuns,
}

impl LocalFolders {
    pub fn new(backend: Arc<dyn FolderBackend>, watcher: Arc<dyn FolderWatcher>) -> Arc<Self> {
        Arc::new_cyclic(|this| Self {
            this: this.clone(),
            backend,
            watcher,
            colors: ColorCache::default(),
            watched: Mutex::default(),
            generation: AtomicU64::new(0),
            watch_turns: AtomicU64::new(0),
            watch_done: AtomicU64::new(0),
            unwatched: AtomicBool::new(false),
            visibility: Mutex::default(),
            folders: Mutex::default(),
            snapshots: PerRepository::default(),
            summaries: PerRepository::default(),
            changed: Mutex::default(),
            trees: Mutex::default(),
            tree_reads: PerRepository::default(),
            contents: Mutex::default(),
            content_runs: AtomicU64::new(0),
            sizes: SizeRuns::default(),
        })
    }

    /// Takes the next watch's turn, in the order watches were asked for, before any of them runs:
    /// two in a row end on the last.
    pub fn next_watch(&self) -> WatchTurn {
        WatchTurn(self.watch_turns.fetch_add(1, Ordering::Relaxed) + 1)
    }

    /// Runs `work` on a thread of its own, `name`d, while these repositories last: for a caller
    /// that must not wait (the app's main thread, a watcher's). `lost` is logged when no thread
    /// starts.
    fn on_own_thread(
        &self,
        name: &str,
        lost: &'static str,
        work: impl FnOnce(&Self) + Send + 'static,
    ) {
        let this = self.this.clone();
        let spawned = std::thread::Builder::new()
            .name(name.to_string())
            .spawn(move || {
                if let Some(this) = this.upgrade() {
                    work(&this);
                }
            });
        if let Err(error) = spawned {
            tracing::warn!(%error, "{lost}");
        }
    }
}
