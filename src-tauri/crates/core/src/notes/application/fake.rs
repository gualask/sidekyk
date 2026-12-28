//! The notes' storage in memory, for the notes' tests.

use std::collections::BTreeMap;
use std::sync::Mutex;

use crate::notes::domain::NotesStorage;
use crate::shared::sync::lock;

/// Notes' files in memory, by folder and name; `refuse_removal` makes removing a folder fail.
#[derive(Default)]
pub(crate) struct Shelf {
    files: Mutex<BTreeMap<(String, String), Vec<u8>>>,
    pub(crate) refuse_removal: Mutex<bool>,
}

impl NotesStorage for Shelf {
    fn folders(&self) -> anyhow::Result<Vec<String>> {
        let mut folders: Vec<String> = lock(&self.files).keys().map(|(f, _)| f.clone()).collect();
        folders.dedup();
        Ok(folders)
    }
    fn files(&self, folder: &str) -> anyhow::Result<Vec<String>> {
        Ok(lock(&self.files)
            .keys()
            .filter(|(f, _)| f == folder)
            .map(|(_, name)| name.clone())
            .collect())
    }
    fn read(&self, folder: &str, file: &str, limit: u64) -> anyhow::Result<Option<Vec<u8>>> {
        let files = lock(&self.files);
        let bytes = files.get(&(folder.into(), file.into()));
        if bytes.is_some_and(|b| b.len() as u64 > limit) {
            return Err(crate::shared::error::ReadLimitExceeded(limit).into());
        }
        Ok(bytes.cloned())
    }
    fn write(&self, folder: &str, file: &str, bytes: &[u8]) -> anyhow::Result<()> {
        lock(&self.files).insert((folder.into(), file.into()), bytes.to_vec());
        Ok(())
    }
    fn remove(&self, folder: &str, file: &str) -> anyhow::Result<()> {
        lock(&self.files).remove(&(folder.into(), file.into()));
        Ok(())
    }
    fn remove_folder(&self, folder: &str) -> anyhow::Result<()> {
        anyhow::ensure!(!*lock(&self.refuse_removal), "the folder is in use");
        lock(&self.files).retain(|(f, _), _| f != folder);
        Ok(())
    }
    fn location(&self, folder: &str, file: &str) -> anyhow::Result<String> {
        Ok(format!("/data/notes/{folder}/{file}"))
    }
}
