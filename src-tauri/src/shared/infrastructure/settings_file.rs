//! The app's one JSON file in its data folder (`settings.json`), each value under its key: the
//! settings (`settings::infrastructure`), the projects (`projects::infrastructure`).

use std::fmt::Display;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{de::DeserializeOwned, Serialize};
use serde_json::{Map, Value};

use sidekyk_core::shared::sync::lock;

use crate::shared::infrastructure::files::{read_within, write_whole};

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
    values: Map<String, Value>,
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
            Ok(None) => Contents::none(true),
            Ok(Some(bytes)) => match serde_json::from_slice(&bytes) {
                Ok(values) => Contents {
                    values,
                    writable: true,
                },
                Err(error) => Contents::none(set_aside(&path, error)),
            },
            Err(error) => {
                tracing::error!(
                    error = %format!("{error:#}"),
                    "the settings could not be read: the defaults in use, not written this session"
                );
                Contents::none(false)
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

    /// The value stored under `key`, its default when nothing is. One that does not read sets the
    /// whole file aside, as text that is not JSON does (`open`): nothing in it is lost, and the
    /// app starting from the defaults shows it.
    pub(crate) fn read<T: DeserializeOwned + Default>(&self, key: &str) -> T {
        let mut contents = lock(&self.contents);
        match contents.values.get(key).map(T::deserialize) {
            None => T::default(),
            Some(Ok(value)) => value,
            Some(Err(error)) => {
                *contents = Contents::none(set_aside(&self.path, format!("{key}: {error}")));
                T::default()
            }
        }
    }

    /// Commit the changed key only once the file is saved. Otherwise a rejected project
    /// or MCP change could reach disk through a later, unrelated save.
    pub(crate) fn write(&self, key: &str, value: &impl Serialize) -> anyhow::Result<()> {
        let value = serde_json::to_value(value)?;
        let mut contents = lock(&self.contents);
        anyhow::ensure!(
            contents.writable,
            "{} could not be read: not written over",
            self.path.display()
        );
        let bytes = contents.encoded(key, &value)?;
        write_whole(&self.path, &bytes)?;
        contents.values.insert(key.to_string(), value);
        Ok(())
    }
}

impl Contents {
    /// Nothing stored: every value at its default.
    fn none(writable: bool) -> Self {
        Self {
            values: Map::new(),
            writable,
        }
    }

    /// The file's text with `value` under `key`.
    fn encoded(&self, key: &str, value: &Value) -> anyhow::Result<Vec<u8>> {
        // Borrow the other keys. Saving a setting need not copy the whole project list.
        let mut next: std::collections::BTreeMap<&str, &Value> = self
            .values
            .iter()
            .map(|(name, value)| (name.as_str(), value))
            .collect();
        next.insert(key, value);
        let bytes = serde_json::to_vec_pretty(&next)?;
        anyhow::ensure!(bytes.len() as u64 <= MAX_BYTES, "settings file too large");
        Ok(bytes)
    }
}

/// Moves a file that does not read aside; whether the place is free to be written.
fn set_aside(path: &Path, error: impl Display) -> bool {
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
        let file = SettingsFile::open(dir.path());
        assert_eq!(file.get("settings"), None);
        assert!(file.read::<Vec<u32>>("projects").is_empty());
        file.write("settings", &serde_json::json!({ "theme": "light" }))
            .unwrap();
        file.write("projects", &[1, 2]).unwrap();
        let again = SettingsFile::open(dir.path());
        assert_eq!(
            again.get("settings"),
            Some(serde_json::json!({ "theme": "light" }))
        );
        assert_eq!(again.read::<Vec<u32>>("projects"), [1, 2]);
    }

    /// Text that is not JSON, or a value of another form: the file goes beside as it was, every
    /// value is at its default, and the next change writes a new file.
    #[test]
    fn a_file_that_does_not_read_is_set_aside_not_written_over() {
        for text in [
            r#"{ "projects": [ { "id""#,
            r#"{ "projects": [1, "two"], "settings": { "theme": "light" } }"#,
        ] {
            let dir = tempfile::tempdir().unwrap();
            fs::write(dir.path().join(STORE_FILE), text).unwrap();
            let file = SettingsFile::open(dir.path());
            assert!(file.read::<Vec<u32>>("projects").is_empty());
            assert_eq!(file.get("settings"), None);
            let aside = fs::read_to_string(dir.path().join(UNREADABLE_FILE)).unwrap();
            assert_eq!(aside, text);
            assert!(!dir.path().join(STORE_FILE).exists());
            file.write("projects", &[3]).unwrap();
            assert_eq!(stored(dir.path()), serde_json::json!({ "projects": [3] }));
        }
    }

    #[test]
    fn a_file_the_disk_does_not_give_stays_and_is_never_written() {
        let dir = tempfile::tempdir().unwrap();
        // a folder where the file is: opening or reading it fails on every system
        let path = dir.path().join(STORE_FILE);
        fs::create_dir(&path).unwrap();
        let file = SettingsFile::open(dir.path());
        assert!(file.write("settings", &serde_json::json!({})).is_err());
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
        assert!(file.write("settings", &serde_json::json!({})).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "not json");
    }
}
