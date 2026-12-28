//! The settings, stored under `settings` in the settings file (`SettingsFile`).

use std::sync::Arc;

use tauri::Manager;

use sidekyk_core::settings::domain::{take_sidebars_gone, Settings};

use crate::shared::infrastructure::settings_file::SettingsFile;
use crate::shared::infrastructure::stored_json::read_lenient;

const SETTINGS_KEY: &str = "settings";

/// The stored settings, each one never stored or unreadable its default.
pub(crate) fn load_settings(app: &tauri::AppHandle) -> Settings {
    settings_in(&app.state::<Arc<SettingsFile>>())
}

pub(crate) fn save_settings(app: &tauri::AppHandle, settings: &Settings) -> anyhow::Result<()> {
    save_in(&app.state::<Arc<SettingsFile>>(), settings)
}

/// The settings stored, the widths of the sidebars gone left out, and taken as read so that the
/// next change stores them no more (`take_sidebars_gone`).
fn settings_in(file: &SettingsFile) -> Settings {
    let settings = file
        .read(SETTINGS_KEY, read_lenient::<Settings>)
        .unwrap_or_default();
    file.amend_read(SETTINGS_KEY, take_sidebars_gone);
    settings
}

fn save_in(file: &SettingsFile, settings: &Settings) -> anyhow::Result<()> {
    file.write(SETTINGS_KEY, settings, &[])
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::shared::infrastructure::settings_file::{stored, STORE_FILE};
    use sidekyk_core::settings::domain::{Language, Theme};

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
        file.write("other", &1, &[]).unwrap();
        let reloaded = || settings_in(&SettingsFile::open(dir.path())).mcp_enabled;
        assert!(!reloaded());

        save_in(&file, &settings).unwrap();
        assert!(reloaded());
        settings.mcp_enabled = false;
        save_in(&file, &settings).unwrap();
        assert!(!reloaded());
    }

    /// A value another version wrote, or a typo: its default in use, stored as it is until the
    /// user changes it; the settings beside it read.
    #[test]
    fn a_setting_that_does_not_read_stays_stored_until_changed() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join(STORE_FILE),
            r#"{ "settings": { "theme": "purple", "language": "it", "fontSize": 14 } }"#,
        )
        .unwrap();
        let file = SettingsFile::open(dir.path());
        let mut settings = settings_in(&file);
        assert_eq!(settings.theme, Theme::Dark);
        assert_eq!(settings.language, Some(Language::It));

        settings.language = Some(Language::En);
        save_in(&file, &settings).unwrap();
        let written = stored(dir.path());
        assert_eq!(written["settings"]["theme"], "purple");
        assert_eq!(written["settings"]["fontSize"], 14);
        assert_eq!(written["settings"]["language"], "en");

        settings.theme = Theme::Light;
        save_in(&file, &settings).unwrap();
        assert_eq!(stored(dir.path())["settings"]["theme"], "light");
        assert_eq!(settings_in(&SettingsFile::open(dir.path())), settings);
    }

    /// The widths of the sidebars gone are read as none, and stored no more once any setting
    /// changes; the others stay.
    #[test]
    fn the_widths_of_the_sidebars_gone_leave_with_the_next_change() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join(STORE_FILE),
            r#"{ "settings": { "sidebarWidths": { "inbox": 380, "notes": 240, "files": 300 } } }"#,
        )
        .unwrap();
        let file = SettingsFile::open(dir.path());
        let mut settings = settings_in(&file);
        assert_eq!(
            settings.sidebar_widths,
            [("files".to_string(), 300)].into_iter().collect()
        );

        settings.theme = Theme::Light;
        save_in(&file, &settings).unwrap();
        assert_eq!(
            stored(dir.path())["settings"]["sidebarWidths"],
            serde_json::json!({ "files": 300 })
        );
    }
}
