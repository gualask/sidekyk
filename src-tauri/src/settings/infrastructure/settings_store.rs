//! The settings, stored under `settings` in the settings file (`SettingsFile`).

use std::sync::Arc;

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::Manager;

use sidekyk_core::settings::domain::Settings;

use crate::shared::infrastructure::settings_file::SettingsFile;

const SETTINGS_KEY: &str = "settings";

/// The stored settings, each one never stored or unreadable its default.
pub(crate) fn load_settings(app: &tauri::AppHandle) -> Settings {
    settings_in(&app.state::<Arc<SettingsFile>>())
}

pub(crate) fn save_settings(app: &tauri::AppHandle, settings: &Settings) -> anyhow::Result<()> {
    save_in(&app.state::<Arc<SettingsFile>>(), settings)
}

/// The settings stored, each read on its own first: one that does not read (a typo in the file)
/// costs itself alone, its default in use until the next change of any setting writes over it.
fn settings_in(file: &SettingsFile) -> Settings {
    let mut stored = file.get(SETTINGS_KEY).unwrap_or_else(|| json!({}));
    if let Value::Object(settings) = &mut stored {
        settings.retain(|name, value| read(name, json!({ (name): value })).is_some());
    }
    read(SETTINGS_KEY, stored).unwrap_or_default()
}

/// The settings in `stored`; `None` when it does not read, which the log tells as `name`.
fn read(name: &str, stored: Value) -> Option<Settings> {
    let settings = Settings::deserialize(stored);
    if let Err(error) = &settings {
        tracing::warn!(setting = name, %error, "a setting does not read: its default in use");
    }
    settings.ok()
}

fn save_in(file: &SettingsFile, settings: &Settings) -> anyhow::Result<()> {
    file.write(SETTINGS_KEY, settings)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::sync::Mutex;

    use super::*;
    use crate::shared::infrastructure::settings_file::{stored, STORE_FILE};
    use sidekyk_core::settings::domain::Language;

    #[test]
    fn only_a_saved_global_switch_enables_agents() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(STORE_FILE);
        fs::write(
            &path,
            r#"{"projects":{"projects":[{"grant":{"access":"readWrite"}}]}}"#,
        )
        .unwrap();
        let file = SettingsFile::open(dir.path());
        let mut settings = settings_in(&file);
        assert!(!settings.mcp_enabled);

        let temp = crate::shared::infrastructure::files::temp_path(&path);
        fs::create_dir(&temp).unwrap();
        settings.mcp_enabled = true;
        assert!(save_in(&file, &settings).is_err());
        fs::remove_dir(&temp).unwrap();
        file.write("other", &1).unwrap();
        let reloaded = || settings_in(&SettingsFile::open(dir.path())).mcp_enabled;
        assert!(!reloaded());

        save_in(&file, &settings).unwrap();
        assert!(reloaded());
        settings.mcp_enabled = false;
        save_in(&file, &settings).unwrap();
        assert!(!reloaded());
    }

    /// A shortcut goes back whole to its own default; what nobody knows is ignored. The next change
    /// writes the settings in use, and nothing else.
    #[test]
    fn a_setting_that_does_not_read_costs_itself_alone() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join(STORE_FILE),
            r#"{ "settings": {
                "captureShortcut": { "enabled": false },
                "fontSize": 14,
                "language": "it",
                "sidebarWidths": { "files": 300 },
                "theme": "purple"
            } }"#,
        )
        .unwrap();
        let mut settings = settings_in(&SettingsFile::open(dir.path()));
        let mut expected = Settings {
            language: Some(Language::It),
            sidebar_widths: [("files".to_string(), 300)].into_iter().collect(),
            ..Settings::default()
        };
        assert_eq!(settings, expected);

        settings.only_changed = true;
        expected.only_changed = true;
        save_in(&SettingsFile::open(dir.path()), &settings).unwrap();
        assert_eq!(
            stored(dir.path())["settings"],
            serde_json::to_value(&expected).unwrap()
        );
        assert_eq!(settings_in(&SettingsFile::open(dir.path())), expected);
    }

    /// Written by hand as anything but an object, they do not read as if none were stored: the log
    /// says so, as of one setting.
    #[test]
    fn settings_that_are_not_an_object_are_the_defaults_and_told() {
        let dir = tempfile::tempdir().unwrap();
        let log = dir.path().join("log");
        let logged = |text: &str| {
            fs::write(dir.path().join(STORE_FILE), text).unwrap();
            let lines = Mutex::new(fs::File::create(&log).unwrap());
            let subscriber = tracing_subscriber::fmt().with_writer(lines).finish();
            tracing::subscriber::with_default(subscriber, || {
                let settings = settings_in(&SettingsFile::open(dir.path()));
                assert_eq!(settings, Settings::default());
            });
            fs::read_to_string(&log).unwrap()
        };
        assert_eq!(logged(r#"{ "projects": {} }"#), "");
        assert!(logged(r#"{ "settings": "dark" }"#).contains("does not read"));
    }
}
