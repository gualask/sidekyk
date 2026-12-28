//! The app's one JSON file in its data folder (`settings.json`), each value under its key read on
//! its own: the settings (`settings::infrastructure`), the projects (`projects::infrastructure`).
//! Each is read for what reads and written back with only what changed (`stored_json`), so another
//! version's values stay.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use serde_json::{Map, Value};

use sidekyk_core::shared::sync::lock;

use crate::shared::infrastructure::files::{read_within, write_whole};
use crate::shared::infrastructure::stored_json::with_changes;

pub(crate) const STORE_FILE: &str = "settings.json";
/// Where a file that cannot be read is set aside, replacing one set aside before.
const UNREADABLE_FILE: &str = "settings.unreadable.json";
/// Bounds the read: the file holds settings and a list of projects, a few KiB.
const MAX_BYTES: u64 = 4 * 1024 * 1024;

/// The file as last read or written, its values by key. Each change writes it whole, under the
/// lock, so changes reach the disk in their order.
pub(crate) struct SettingsFile {
    path: PathBuf,
    contents: Mutex<Contents>,
}

struct Contents {
    /// As stored, each value as another version may have written it.
    values: Map<String, Value>,
    /// What this version read of each value, or wrote last: a write stores the changes from it.
    read: Map<String, Value>,
    /// False when the file could be neither read nor set aside: it is never written over, so
    /// nothing the user had is lost to the defaults of one session.
    writable: bool,
}

impl SettingsFile {
    /// Reads the file in the app's data folder `data`: none yet, nothing stored. One whose text
    /// does not read (edited by hand) is set aside, beside it, and the app starts from the
    /// defaults; one the disk does not give (a lock, a permission) stays where it is, never
    /// written over this session.
    pub(crate) fn open(data: &Path) -> Self {
        let path = data.join(STORE_FILE);
        let contents = match read_within(&path, MAX_BYTES) {
            Ok(None) => Contents::new(Map::new(), true),
            Ok(Some(bytes)) => match serde_json::from_slice(&bytes) {
                Ok(values) => Contents::new(values, true),
                Err(error) => Contents::new(Map::new(), set_aside(&path, &error)),
            },
            Err(error) => {
                tracing::error!(
                    error = %format!("{error:#}"),
                    "the settings could not be read: the defaults in use, not written this session"
                );
                Contents::new(Map::new(), false)
            }
        };
        Self {
            path,
            contents: Mutex::new(contents),
        }
    }

    /// The value stored under `key`, as stored.
    pub(crate) fn get(&self, key: &str) -> Option<Value> {
        lock(&self.contents).values.get(key).cloned()
    }

    /// The value stored under `key` as `read` makes it, none when nothing is stored: what it
    /// made is what the next write of `key` stores the changes from.
    pub(crate) fn read<T: Serialize>(
        &self,
        key: &str,
        read: impl FnOnce(&Value) -> T,
    ) -> Option<T> {
        let mut contents = lock(&self.contents);
        let value = read(contents.values.get(key)?);
        if let Ok(read) = serde_json::to_value(&value) {
            contents.read.insert(key.to_string(), read);
        }
        Some(value)
    }

    /// Commit the changed key only once the file is saved. Otherwise a rejected project
    /// or MCP change could reach disk through a later, unrelated save.
    pub(crate) fn write(
        &self,
        key: &str,
        value: &impl Serialize,
        removed: &[&str],
    ) -> anyhow::Result<()> {
        let written = serde_json::to_value(value)?;
        let mut contents = lock(&self.contents);
        anyhow::ensure!(
            contents.writable,
            "{} could not be read: not written over",
            self.path.display()
        );
        let stored = with_changes(
            contents.values.get(key).cloned(),
            contents.read.get(key),
            &written,
        );
        let bytes = contents.encoded(key, &stored, removed)?;
        write_whole(&self.path, &bytes)?;
        contents.values.insert(key.to_string(), stored);
        contents.read.insert(key.to_string(), written);
        for key in removed {
            contents.values.remove(*key);
            contents.read.remove(*key);
        }
        Ok(())
    }

    /// Changes what was read of the value under `key`, given the value as stored: what reading
    /// made instead of what is stored leaves the read, so the next write of `key` stores it.
    pub(crate) fn amend_read(&self, key: &str, amend: impl FnOnce(&Value, &mut Value)) {
        let mut contents = lock(&self.contents);
        let Contents { values, read, .. } = &mut *contents;
        if let (Some(stored), Some(read)) = (values.get(key), read.get_mut(key)) {
            amend(stored, read);
        }
    }
}

impl Contents {
    fn encoded(&self, key: &str, stored: &Value, removed: &[&str]) -> anyhow::Result<Vec<u8>> {
        // Borrow the other keys. Saving a setting need not copy the whole project list.
        let mut next: std::collections::BTreeMap<&str, &Value> = self
            .values
            .iter()
            .map(|(name, value)| (name.as_str(), value))
            .filter(|(name, _)| !removed.contains(name))
            .collect();
        next.insert(key, stored);
        let bytes = serde_json::to_vec_pretty(&next)?;
        anyhow::ensure!(bytes.len() as u64 <= MAX_BYTES, "settings file too large");
        Ok(bytes)
    }

    fn new(values: Map<String, Value>, writable: bool) -> Self {
        Self {
            values,
            read: Map::new(),
            writable,
        }
    }
}

/// Moves a file whose text does not read aside; whether the place is free to be written.
fn set_aside(path: &Path, error: &serde_json::Error) -> bool {
    let aside = path.with_file_name(UNREADABLE_FILE);
    match fs::rename(path, &aside) {
        Ok(()) => {
            tracing::warn!(
                %error,
                aside = %aside.display(),
                "the settings could not be read: set aside, the defaults in use"
            );
            true
        }
        Err(moved) => {
            tracing::error!(
                %error,
                %moved,
                path = %path.display(),
                "the settings could not be read nor set aside: not written this session"
            );
            false
        }
    }
}

/// The file in `dir` as JSON, for tests.
#[cfg(test)]
pub(crate) fn stored(dir: &Path) -> Value {
    serde_json::from_slice(&fs::read(dir.join(STORE_FILE)).unwrap()).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_are_written_and_read_back() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(SettingsFile::open(dir.path()).get("settings"), None);
        let file = SettingsFile::open(dir.path());
        file.write("lastRepository", &"/dev/shop", &[]).unwrap();
        file.write("settings", &serde_json::json!({ "theme": "light" }), &[])
            .unwrap();
        file.write("projects", &serde_json::json!([]), &["lastRepository"])
            .unwrap();
        let again = SettingsFile::open(dir.path());
        assert_eq!(
            again.get("settings"),
            Some(serde_json::json!({ "theme": "light" }))
        );
        assert_eq!(again.get("projects"), Some(serde_json::json!([])));
        assert_eq!(again.get("lastRepository"), None);
    }

    /// The form the store plugin wrote, read as it was.
    #[test]
    fn the_file_of_earlier_versions_is_read() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join(STORE_FILE),
            "{\n  \"settings\": { \"theme\": \"light\" },\n  \"lastRepository\": \"/dev/shop\"\n}",
        )
        .unwrap();
        let file = SettingsFile::open(dir.path());
        assert_eq!(file.get("lastRepository"), Some(Value::from("/dev/shop")));
        assert_eq!(
            file.get("settings"),
            Some(serde_json::json!({ "theme": "light" }))
        );
    }

    #[test]
    fn an_unreadable_file_is_set_aside_not_written_over() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(STORE_FILE);
        fs::write(&path, "{ \"projects\": [ { \"id\"").unwrap();
        let file = SettingsFile::open(dir.path());
        assert_eq!(file.get("projects"), None);
        assert_eq!(
            fs::read_to_string(dir.path().join(UNREADABLE_FILE)).unwrap(),
            "{ \"projects\": [ { \"id\""
        );
        file.write("settings", &serde_json::json!({}), &[]).unwrap();
        assert_eq!(
            SettingsFile::open(dir.path()).get("settings"),
            Some(serde_json::json!({}))
        );
    }

    #[test]
    fn a_file_the_disk_does_not_give_stays_and_is_never_written() {
        let dir = tempfile::tempdir().unwrap();
        // a folder where the file is: opening or reading it fails on every system
        let path = dir.path().join(STORE_FILE);
        fs::create_dir(&path).unwrap();
        let file = SettingsFile::open(dir.path());
        assert!(file.write("settings", &serde_json::json!({}), &[]).is_err());
        assert!(path.is_dir());
        assert!(!dir.path().join(UNREADABLE_FILE).exists());
    }

    #[test]
    fn a_file_that_cannot_be_set_aside_is_never_written() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(STORE_FILE);
        fs::write(&path, "not json").unwrap();
        // the place to set it aside is taken by a folder that is not empty
        fs::create_dir(dir.path().join(UNREADABLE_FILE)).unwrap();
        fs::write(dir.path().join(UNREADABLE_FILE).join("x"), "").unwrap();
        let file = SettingsFile::open(dir.path());
        assert!(file.write("settings", &serde_json::json!({}), &[]).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "not json");
    }
}
