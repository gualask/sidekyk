//! `FolderBackend::disk_usage`: ripgrep's parallel walker (`ignore`) with every filter off, so
//! it reads what is on disk whatever ignore rules say, each file's size from its own metadata, a
//! link's never followed.

use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::OnceLock;
use std::time::Instant;

use ignore::{DirEntry, WalkBuilder, WalkState};

use crate::project_folder::domain::{FolderSize, SizeCut, SizeLimits};
use crate::shared::threads::threads;

/// Sums the sizes of the files under `root`, stopping past `limits` or once `cancelled`.
pub fn disk_usage(
    root: &Path,
    limits: &SizeLimits,
    cancelled: &(dyn Fn() -> bool + Sync),
) -> FolderSize {
    let summed = Summed {
        limits: *limits,
        started: Instant::now(),
        cancelled,
        bytes: AtomicU64::new(0),
        folders: AtomicUsize::new(0),
        unreadable: AtomicUsize::new(0),
        cut: OnceLock::new(),
    };
    WalkBuilder::new(root)
        .standard_filters(false)
        .follow_links(false)
        .threads(threads())
        .build_parallel()
        .run(|| Box::new(|entry| summed.visit(entry)));
    FolderSize {
        bytes: summed.bytes.into_inner(),
        folders: u32::try_from(summed.folders.into_inner()).unwrap_or(u32::MAX),
        unreadable: u32::try_from(summed.unreadable.into_inner()).unwrap_or(u32::MAX),
        cut: summed.cut.get().copied(),
        millis: u64::try_from(summed.started.elapsed().as_millis()).unwrap_or(u64::MAX),
    }
}

/// What the walk's threads sum, and when they stop.
struct Summed<'a> {
    limits: SizeLimits,
    started: Instant,
    cancelled: &'a (dyn Fn() -> bool + Sync),
    bytes: AtomicU64,
    folders: AtomicUsize,
    unreadable: AtomicUsize,
    /// The first reason to stop, which every thread then quits on.
    cut: OnceLock<SizeCut>,
}

impl Summed<'_> {
    fn visit(&self, entry: Result<DirEntry, ignore::Error>) -> WalkState {
        if let Some(cut) = self.stop() {
            let _ = self.cut.set(cut);
            return WalkState::Quit;
        }
        // a folder that could not be listed, or an entry gone meanwhile
        let Ok(entry) = entry else {
            self.unreadable.fetch_add(1, Ordering::Relaxed);
            return WalkState::Continue;
        };
        let Some(kind) = entry.file_type() else {
            return WalkState::Continue;
        };
        if kind.is_dir() {
            return self.count_folder();
        }
        // a link is not followed, and counts as nothing: what it points to is counted where it is
        if !kind.is_file() {
            return WalkState::Continue;
        }
        match entry.metadata() {
            Ok(metadata) => {
                self.bytes.fetch_add(metadata.len(), Ordering::Relaxed);
            }
            Err(_) => {
                self.unreadable.fetch_add(1, Ordering::Relaxed);
            }
        }
        WalkState::Continue
    }

    /// A folder read, counted against the most a walk may read.
    fn count_folder(&self) -> WalkState {
        if self.folders.fetch_add(1, Ordering::Relaxed) < self.limits.folders {
            return WalkState::Continue;
        }
        let _ = self.cut.set(SizeCut::FolderLimit);
        WalkState::Quit
    }

    /// Why the walk stops now, if it does: a reason found by any thread, the time past, or the
    /// caller's word.
    fn stop(&self) -> Option<SizeCut> {
        if let Some(cut) = self.cut.get() {
            return Some(*cut);
        }
        if (self.cancelled)() {
            return Some(SizeCut::Cancelled);
        }
        (self.started.elapsed() > self.limits.time).then_some(SizeCut::TimeLimit)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::time::Duration;

    use super::*;

    const NO_LIMITS: SizeLimits = SizeLimits {
        time: Duration::from_secs(60),
        folders: usize::MAX,
    };

    fn folder() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::create_dir_all(root.join("src/deep")).unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::write(root.join(".gitignore"), "node_modules/\n").unwrap();
        fs::write(root.join("src/a.rs"), vec![b'a'; 100]).unwrap();
        fs::write(root.join("src/deep/b.rs"), vec![b'b'; 20]).unwrap();
        fs::write(root.join("node_modules/pkg/index.js"), vec![b'c'; 300]).unwrap();
        fs::write(root.join(".git/HEAD"), vec![b'd'; 4]).unwrap();
        dir
    }

    #[test]
    fn every_file_is_summed_whatever_the_ignore_rules_say() {
        let dir = folder();
        let usage = disk_usage(dir.path(), &NO_LIMITS, &|| false);
        // `.gitignore` (14 bytes) and the files it hides, `.git` too
        assert_eq!(usage.bytes, 14 + 100 + 20 + 300 + 4);
        // the root, src, src/deep, node_modules, node_modules/pkg, .git
        assert_eq!(usage.folders, 6);
        assert_eq!((usage.unreadable, usage.cut), (0, None));
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_never_followed_nor_counted() {
        let dir = folder();
        let root = dir.path();
        std::os::unix::fs::symlink(root.join("node_modules"), root.join("linked")).unwrap();
        std::os::unix::fs::symlink(root.join("src/a.rs"), root.join("a-link.rs")).unwrap();
        let usage = disk_usage(root, &NO_LIMITS, &|| false);
        assert_eq!(usage.bytes, 14 + 100 + 20 + 300 + 4);
        assert_eq!(usage.folders, 6);
    }

    #[test]
    fn past_the_folders_it_may_read_the_walk_stops_and_says_so() {
        let dir = folder();
        let limits = SizeLimits {
            folders: 2,
            ..NO_LIMITS
        };
        let usage = disk_usage(dir.path(), &limits, &|| false);
        assert_eq!(usage.cut, Some(SizeCut::FolderLimit));
        assert!(usage.bytes < 14 + 100 + 20 + 300 + 4);
    }

    #[test]
    fn a_walk_cancelled_or_out_of_time_stops_and_says_why() {
        let dir = folder();
        let cancelled = disk_usage(dir.path(), &NO_LIMITS, &|| true);
        assert_eq!(
            (cancelled.bytes, cancelled.cut),
            (0, Some(SizeCut::Cancelled))
        );
        let no_time = SizeLimits {
            time: Duration::ZERO,
            ..NO_LIMITS
        };
        let late = disk_usage(dir.path(), &no_time, &|| false);
        assert_eq!(late.cut, Some(SizeCut::TimeLimit));
    }
}
