//! The settings in effect, the one copy the app reads: the store only keeps them on disk. A change
//! applies only what differs from them: a sidebar dragged or long lines switched changes no theme,
//! language or shortcut, and sets none of them again (the theme goes to every window on Windows
//! and through GTK on Linux).

use std::sync::RwLock;

use tauri::{AppHandle, Manager};

use crate::desktop::application::window::window_theme;
use crate::desktop::infrastructure::global_shortcuts;
use crate::desktop::infrastructure::tray::{self, TrayLabels};
use crate::settings::infrastructure::settings_store;
use crate::shared::texts::{self, Texts, TextsLanguage};
use sidekyk_core::notes::domain::agents::Failure;
use sidekyk_core::notes::domain::NotesStore;
use sidekyk_core::settings::domain::{GlobalShortcutStatuses, Language, Settings};

pub(crate) struct AppliedSettings(RwLock<Settings>);

impl AppliedSettings {
    /// The settings read at startup, applied right after.
    pub(crate) fn new(settings: Settings) -> Self {
        Self(RwLock::new(settings))
    }

    pub(crate) fn current(&self) -> Settings {
        self.0.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Sample permission just before installing. Never hold the access lock across CLI I/O.
    pub(crate) fn mcp_enabled(&self) -> bool {
        self.0.read().unwrap_or_else(|e| e.into_inner()).mcp_enabled
    }

    /// Keep a permission change exclusive with calls already in progress.
    pub(crate) fn for_agent<T>(&self, call: impl FnOnce() -> T) -> Result<T, Failure> {
        let settings = self.0.read().unwrap_or_else(|e| e.into_inner());
        if !settings.mcp_enabled {
            return Err(Failure::Disabled);
        }
        Ok(call())
    }

    pub(crate) fn change(
        &self,
        mut next: Settings,
        apply: impl FnOnce(&Settings, &Settings) -> anyhow::Result<()>,
        save: impl FnOnce(&Settings) -> anyhow::Result<()>,
    ) -> anyhow::Result<Settings> {
        let mut applied = self.0.write().unwrap_or_else(|e| e.into_inner());
        if *applied == next {
            return Ok(next);
        }
        apply(&applied, &next)?;
        if let Err(error) = save(&next) {
            if next.mcp_enabled != applied.mcp_enabled {
                // Ordinary preferences already took effect. Keep only the old access decision.
                next.mcp_enabled = applied.mcp_enabled;
                *applied = next;
                return Err(error);
            }
            tracing::warn!(error = %format!("{error:#}"), "could not store the settings");
        }
        *applied = next.clone();
        Ok(next)
    }
}

/// What the backend writes for the user, in the language of the settings: the tray (once it is
/// up), the first list of a project read from now on. Dialogs and exports read it as they open.
pub(crate) fn apply_language(app: &AppHandle, language: Option<Language>) -> &'static Texts {
    let texts = texts::set(match language {
        Some(Language::It) => TextsLanguage::Italian,
        // English until the frontend stores the system's language, at the first start
        Some(Language::En) | None => TextsLanguage::English,
    });
    app.state::<NotesStore>().name_first_lists(texts.first_list);
    tray::speak(app, TrayLabels::of_texts(texts));
    texts
}

/// Applies what changed of the settings at once and stores them; the same settings again do
/// nothing. A global shortcut the system turns down fails before anything changes; a failure to
/// store them leaves ordinary preferences applied for this session. MCP access must persist.
/// Shortcuts, tray labels and the theme wait for the main thread.
pub(crate) fn change(app: &AppHandle, settings: Settings) -> anyhow::Result<Settings> {
    app.state::<AppliedSettings>().change(
        settings,
        |applied, next| apply(app, applied, next),
        |next| settings_store::save_settings(app, next),
    )
}

fn apply(app: &AppHandle, applied: &Settings, settings: &Settings) -> anyhow::Result<()> {
    // their own check: one the system turned down is tried again at each change
    global_shortcuts::apply(app, settings)?;
    if settings.theme != applied.theme {
        app.set_theme(Some(window_theme(settings.theme)));
    }
    if settings.language != applied.language {
        apply_language(app, settings.language);
    }
    Ok(())
}

/// The command path for an MCP client configuration.
pub(crate) fn agent_executable() -> Option<String> {
    crate::desktop::infrastructure::launch_executable()?
        .into_os_string()
        .into_string()
        .ok()
}

/// Where each global shortcut stands, from memory.
pub(crate) fn shortcut_status(app: &AppHandle) -> GlobalShortcutStatuses {
    global_shortcuts::status(app)
}

/// A new shortcut is being typed in the settings, or no longer is: pressing one does nothing
/// meanwhile.
pub(crate) fn set_shortcut_recording(app: &AppHandle, recording: bool) {
    global_shortcuts::set_recording(app, recording);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::texts::ENGLISH;
    use sidekyk_core::notes::domain::FIRST_LIST_NAME;

    #[test]
    fn failed_access_save_keeps_the_effective_preferences_and_previous_access() {
        let settings = AppliedSettings::new(Settings::default());
        let next = Settings {
            mcp_enabled: true,
            language: Some(Language::It),
            ..Settings::default()
        };
        let result = settings.change(next.clone(), |_, _| Ok(()), |_| anyhow::bail!("disk full"));
        assert!(result.is_err());
        assert_eq!(settings.current().language, Some(Language::It));
        assert!(matches!(
            settings.for_agent(|| panic!()),
            Err(Failure::Disabled)
        ));
        settings.change(next, |_, _| Ok(()), |_| Ok(())).unwrap();
        assert!(settings.for_agent(|| ()).is_ok());
        let next = Settings {
            mcp_enabled: false,
            language: Some(Language::En),
            ..Settings::default()
        };
        assert!(settings
            .change(next, |_, _| Ok(()), |_| anyhow::bail!("disk full"))
            .is_err());
        assert_eq!(settings.current().language, Some(Language::En));
        assert!(settings.for_agent(|| ()).is_ok());
    }

    /// A book's first list, named before the language is applied, keeps the name English gives it.
    #[test]
    fn the_english_first_list_is_the_notes_default() {
        assert_eq!(ENGLISH.first_list, FIRST_LIST_NAME);
    }
}
