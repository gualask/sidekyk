//! This host's files a note is given and an export writes.

use std::fs;
use std::io::Read;
use std::path::Path;

use anyhow::Context;

use sidekyk_core::notes::application::ExportFiles;
use sidekyk_core::notes::domain::GivenFiles;

use crate::shared::infrastructure::files::{temp_path, write_whole};

/// This host's files: an export writes them (`write_whole`), a note reads those given it.
pub(crate) struct HostFiles;

impl ExportFiles for HostFiles {
    /// An export goes in a folder the user chose: a file already where its copy beside goes is
    /// theirs, never written over nor removed.
    fn write_whole(&self, path: &Path, bytes: &[u8]) -> anyhow::Result<()> {
        let temp = temp_path(path);
        anyhow::ensure!(!temp.exists(), "{} is in the way", temp.display());
        write_whole(path, bytes)
    }
}

impl GivenFiles for HostFiles {
    fn regular_file_size(&self, path: &Path) -> anyhow::Result<Option<u64>> {
        let metadata = fs::metadata(path).with_context(|| format!("reading {}", path.display()))?;
        Ok(metadata.is_file().then_some(metadata.len()))
    }

    fn read(&self, path: &Path, limit: u64) -> anyhow::Result<Vec<u8>> {
        let mut bytes = Vec::new();
        fs::File::open(path)
            .and_then(|file| file.take(limit + 1).read_to_end(&mut bytes))
            .with_context(|| format!("reading {}", path.display()))?;
        Ok(bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_given_file_is_read_with_one_byte_past_the_limit() {
        let data = tempfile::tempdir().unwrap();
        let file = data.path().join("shot.png");
        fs::write(&file, b"12345").unwrap();
        assert_eq!(HostFiles.regular_file_size(&file).unwrap(), Some(5));
        assert_eq!(HostFiles.regular_file_size(data.path()).unwrap(), None);
        assert!(HostFiles
            .regular_file_size(&data.path().join("gone.png"))
            .is_err());
        assert_eq!(HostFiles.read(&file, 5).unwrap(), b"12345");
        assert_eq!(HostFiles.read(&file, 3).unwrap(), b"1234");
    }

    #[test]
    fn an_export_leaves_a_file_where_its_copy_goes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.md");
        fs::write(temp_path(&path), b"mine").unwrap();
        assert!(HostFiles.write_whole(&path, b"notes").is_err());
        assert_eq!(fs::read(temp_path(&path)).unwrap(), b"mine");
        assert!(!path.exists());
    }
}
