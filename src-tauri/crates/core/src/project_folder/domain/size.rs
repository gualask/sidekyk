//! The room a project's folder takes on disk, as the top bar shows it: every file under it
//! summed whatever ignore rules say (`node_modules/`, `target/` and `.git/` too, as a disk usage
//! tool counts them), links never followed. One walk, bounded in time and in folders: past either
//! it says what it summed, and that it stopped.

use std::time::Duration;

use super::contracts::{FolderInfo, FolderSize};
use super::open::existing_root;
use super::ports::FolderBackend;

/// How long a walk may take, and how many folders it may read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SizeLimits {
    pub time: Duration,
    pub folders: usize,
}

/// The worst case bounded: past either, a partial sum said so, rather than a disk kept busy for a
/// number nobody waits for.
pub const SIZE_LIMITS: SizeLimits = SizeLimits {
    time: Duration::from_secs(10),
    folders: 50_000,
};

/// The size of the project's folder: its files summed until the walk ends, its limits are
/// reached or `cancelled` says so.
pub fn load_folder_size(
    backend: &dyn FolderBackend,
    repository: &FolderInfo,
    cancelled: &(dyn Fn() -> bool + Sync),
) -> anyhow::Result<FolderSize> {
    let root = existing_root(backend, repository)?;
    Ok(backend.disk_usage(root, &SIZE_LIMITS, cancelled))
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::project_folder::domain::contracts::SizeCut;
    use crate::project_folder::domain::FakeBackend;

    /// A folder there, whose walk sums `size`.
    struct Summed(FolderSize);

    impl FakeBackend for Summed {
        fn is_dir(&self, _path: &Path) -> bool {
            true
        }

        fn disk_usage(
            &self,
            _root: &Path,
            limits: &SizeLimits,
            _cancelled: &(dyn Fn() -> bool + Sync),
        ) -> FolderSize {
            assert_eq!(*limits, SIZE_LIMITS);
            self.0
        }
    }

    #[test]
    fn the_size_is_what_the_walk_summed_within_the_limits() {
        let summed = FolderSize {
            bytes: 1_234,
            folders: 3,
            unreadable: 1,
            cut: Some(SizeCut::TimeLimit),
            millis: 10_000,
        };
        let backend = Summed(summed);
        let info = FolderInfo {
            root: "/repo".into(),
            name: "repo".into(),
        };
        assert_eq!(
            load_folder_size(&backend, &info, &|| false).unwrap(),
            summed
        );
    }
}
