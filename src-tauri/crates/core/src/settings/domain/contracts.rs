//! Wire contracts shared with the frontend (`src/modules/settings/domain/settings.types.ts`).

use std::collections::BTreeMap;

use serde::{Deserialize, Deserializer, Serialize};

/// The app's colors: a choice of its own, never the system's.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Theme {
    #[default]
    Dark,
    Light,
}

/// The language of the UI, and of the text the backend writes for it (the tray, dialogs, an
/// export).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Language {
    En,
    It,
}

/// The view a diff opens in: only the changed lines, or the whole file with its changes marked.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiffView {
    #[default]
    Changes,
    File,
}

/// How a file that has a preview (Markdown, SVG) opens: as it reads, or its text.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FileView {
    #[default]
    Preview,
    Code,
}

/// How wide the scrollbar beside a diff is, the map of its changes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiffScrollbar {
    #[default]
    Narrow,
    Wide,
}

/// How the viewer shows a line of code longer than its width, in diffs and files alike: on one
/// row, scrolled sideways (as in VS Code and Zed), or wrapped at the edge.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CodeLines {
    #[default]
    Scroll,
    Wrap,
}

/// Where the Changes panel shows the recent commits: at the bottom of its list, or under the list
/// and the viewer, the panel's whole width.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CommitsPlace {
    #[default]
    Sidebar,
    Footer,
}

/// The view Files' sidebar shows in a repository: its tree (Files, the default), or its changes
/// as a list (Git).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RepositoryView {
    List,
    #[default]
    Tree,
}

/// How a note's long lines show: wrapped at the panel's edge, or on one line, scrolled sideways.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NoteLines {
    #[default]
    Wrap,
    Scroll,
}

/// What a copy from a diff puts on the clipboard: `{row}` becomes where the text is
/// (`src/cart.ts:14`, `src/cart.ts:12-15`) and `{text}` the text copied. The frontend fills it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct CopyTemplate(String);

pub(super) const COPY_FIELDS: [(&str, &str); 2] = [("row", "{row}"), ("text", "{text}")];

/// Where, then what, with no formatting that could break where it is pasted.
pub const DEFAULT_COPY_TEMPLATE: &str = "{row}\n{text}";

impl Default for CopyTemplate {
    fn default() -> Self {
        Self(DEFAULT_COPY_TEMPLATE.to_string())
    }
}

/// A template with no placeholder copies the same text whatever is clicked: one stored so (by a
/// hand-edited file; the settings refuse it) takes the default.
impl<'de> Deserialize<'de> for CopyTemplate {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let template = String::deserialize(deserializer)?;
        if COPY_FIELDS
            .iter()
            .any(|(_, token)| template.contains(token))
        {
            Ok(Self(template))
        } else {
            Ok(Self::default())
        }
    }
}

/// The shortcut that shows and hides the window from any app, on by default. Its default keys are
/// provisional: the maintainer picks them once the conflict warnings have been tried.
pub const DEFAULT_GLOBAL_SHORTCUT: &str = "Control+Alt+Space";

/// The shortcut that captures an area of the screen from any app, on by default; provisional
/// keys too.
pub const DEFAULT_CAPTURE_SHORTCUT: &str = "Control+Alt+KeyC";

/// The shortcut that opens a quick note for the Inbox from any app, on by default; provisional
/// keys too.
pub const DEFAULT_NOTE_SHORTCUT: &str = "Control+Alt+KeyN";

/// A global shortcut, from any app: the one that shows and hides the window (its default, below),
/// the one that captures an area of the screen, or the one that opens a quick note. `keys` is its
/// combination:
/// modifiers (`Control`, `Alt`, `Shift`, `Super`, in this order), then a `KeyboardEvent.code`,
/// joined by `+`, as `global-hotkey` parses it. Kept on Linux, which registers none of its own.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GlobalShortcut {
    pub enabled: bool,
    pub keys: String,
}

impl GlobalShortcut {
    /// A shortcut on, with these keys.
    fn on(keys: &str) -> Self {
        Self {
            enabled: true,
            keys: keys.to_string(),
        }
    }
}

impl Default for GlobalShortcut {
    fn default() -> Self {
        Self::on(DEFAULT_GLOBAL_SHORTCUT)
    }
}

/// Every setting. Also the form they are stored in: a setting missing from the stored ones, such
/// as one added since they were stored, takes its default.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// `None` until the frontend stores the system's language, at the first start.
    pub language: Option<Language>,
    pub theme: Theme,
    /// The shortcut that shows and hides the window.
    pub global_shortcut: GlobalShortcut,
    pub capture_shortcut: GlobalShortcut,
    /// The shortcut that opens a quick note for the Inbox.
    pub note_shortcut: GlobalShortcut,
    pub diff_view: DiffView,
    pub file_view: FileView,
    pub diff_scrollbar: DiffScrollbar,
    pub code_lines: CodeLines,
    pub copy_template: CopyTemplate,
    /// The sidebars' widths in pixels, as last dragged, by sidebar (`docs/features/workspace.md`,
    /// Sidebar widths); one missing takes its default.
    #[serde(deserialize_with = "sidebar_widths")]
    pub sidebar_widths: BTreeMap<String, u32>,
    pub commits_place: CommitsPlace,
    /// The tab Files' sidebar shows, for every repository; changed only there.
    pub repository_view: RepositoryView,
    /// Whether the tree of a repository shows only its changed files; changed only in Files.
    pub only_changed: bool,
    pub note_lines: NoteLines,
    /// Allow local MCP clients to work with all project notes.
    pub mcp_enabled: bool,
}

/// The sidebars gone, whose widths are left out as the settings are read and stored no more: the
/// Changes panel's list (Files' one sidebar keeps the tree's, `files`), the tiles' side column,
/// the Notes panel's lists and the Inbox column (the projects' column at level 0 has its own,
/// `projects`, from its default). A list of those gone, not of those there are: a sidebar added to
/// the window needs nothing here.
const SIDEBARS_GONE: [&str; 4] = ["changes", "column", "notes", "inbox"];

/// The sidebars' widths as stored, without those of the sidebars gone.
fn sidebar_widths<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<BTreeMap<String, u32>, D::Error> {
    let mut widths = BTreeMap::<String, u32>::deserialize(deserializer)?;
    widths.retain(|sidebar, _| !SIDEBARS_GONE.contains(&sidebar.as_str()));
    Ok(widths)
}

/// Takes into `read`, the settings as this version read them from `stored`, the widths of the
/// sidebars gone, as if read: a store writing the changes from what it read then leaves them out
/// with the settings' next change.
pub fn take_sidebars_gone(stored: &serde_json::Value, read: &mut serde_json::Value) {
    let stored = stored
        .get("sidebarWidths")
        .and_then(serde_json::Value::as_object);
    let read = read
        .get_mut("sidebarWidths")
        .and_then(serde_json::Value::as_object_mut);
    let (Some(stored), Some(read)) = (stored, read) else {
        return;
    };
    for sidebar in SIDEBARS_GONE {
        if let Some(width) = stored.get(sidebar) {
            read.insert(sidebar.to_string(), width.clone());
        }
    }
}

/// The frontend uses the same view defaults before the first settings read (see `frontend.rs`).
impl Default for Settings {
    fn default() -> Self {
        Self {
            language: None,
            theme: Theme::default(),
            global_shortcut: GlobalShortcut::default(),
            capture_shortcut: GlobalShortcut::on(DEFAULT_CAPTURE_SHORTCUT),
            note_shortcut: GlobalShortcut::on(DEFAULT_NOTE_SHORTCUT),
            diff_view: DiffView::default(),
            file_view: FileView::default(),
            diff_scrollbar: DiffScrollbar::default(),
            code_lines: CodeLines::default(),
            copy_template: CopyTemplate::default(),
            sidebar_widths: BTreeMap::new(),
            commits_place: CommitsPlace::default(),
            repository_view: RepositoryView::default(),
            only_changed: false,
            note_lines: NoteLines::default(),
            mcp_enabled: false,
        }
    }
}

/// Where each global shortcut stands. `capture` and `note` are `None` where capture or the quick
/// note is not built yet.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct GlobalShortcutStatuses {
    pub toggle: GlobalShortcutStatus,
    pub capture: Option<GlobalShortcutStatus>,
    pub note: Option<GlobalShortcutStatus>,
}

/// Where a global shortcut stands, as registered. Which kinds a system gives is its own
/// (`global_shortcuts` in the app's `infrastructure/`): `command` on Linux, the others elsewhere.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum GlobalShortcutStatus {
    #[default]
    Off,
    /// Registered. `conflict`: macOS uses the same keys for a shortcut of its own, which gets
    /// them first.
    Active { keys: String, conflict: bool },
    /// The stored shortcut could not be registered at startup, as another app or the system
    /// holds it: it does not work.
    Refused { keys: String },
    /// The stored shortcut has another's keys, which that one took first: it does not work.
    InUse { keys: String },
    /// No global shortcut on this system: the plugin could not start.
    Unavailable,
    /// Linux: the desktop's own shortcut runs this command, which does what the shortcut would.
    Command { command: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_serialize_with_the_frontend_field_names() {
        let settings = Settings {
            language: Some(Language::It),
            theme: Theme::Light,
            global_shortcut: GlobalShortcut {
                enabled: false,
                keys: "Super+Shift+KeyK".to_string(),
            },
            capture_shortcut: GlobalShortcut {
                enabled: true,
                keys: "Super+Shift+KeyX".to_string(),
            },
            note_shortcut: GlobalShortcut {
                enabled: false,
                keys: "Super+Shift+KeyN".to_string(),
            },
            diff_view: DiffView::File,
            file_view: FileView::Code,
            diff_scrollbar: DiffScrollbar::Wide,
            code_lines: CodeLines::Wrap,
            copy_template: CopyTemplate("Look at {row}:\n{text}".to_string()),
            sidebar_widths: BTreeMap::from([("files".to_string(), 320)]),
            commits_place: CommitsPlace::Footer,
            repository_view: RepositoryView::Tree,
            only_changed: false,
            note_lines: NoteLines::Scroll,
            mcp_enabled: true,
        };
        let json = serde_json::json!({
            "language": "it",
            "theme": "light",
            "globalShortcut": { "enabled": false, "keys": "Super+Shift+KeyK" },
            "captureShortcut": { "enabled": true, "keys": "Super+Shift+KeyX" },
            "noteShortcut": { "enabled": false, "keys": "Super+Shift+KeyN" },
            "diffView": "file",
            "fileView": "code",
            "diffScrollbar": "wide",
            "codeLines": "wrap",
            "copyTemplate": "Look at {row}:\n{text}",
            "sidebarWidths": { "files": 320 },
            "commitsPlace": "footer",
            "repositoryView": "tree",
            "onlyChanged": false,
            "noteLines": "scroll",
            "mcpEnabled": true,
        });
        assert_eq!(serde_json::to_value(&settings).unwrap(), json);
        assert_eq!(serde_json::from_value::<Settings>(json).unwrap(), settings);
    }

    #[test]
    fn missing_settings_take_their_defaults() {
        assert_eq!(
            serde_json::from_value::<Settings>(serde_json::json!({ "theme": "light" })).unwrap(),
            Settings {
                language: None,
                theme: Theme::Light,
                global_shortcut: GlobalShortcut {
                    enabled: true,
                    keys: DEFAULT_GLOBAL_SHORTCUT.to_string(),
                },
                capture_shortcut: GlobalShortcut {
                    enabled: true,
                    keys: DEFAULT_CAPTURE_SHORTCUT.to_string(),
                },
                note_shortcut: GlobalShortcut {
                    enabled: true,
                    keys: DEFAULT_NOTE_SHORTCUT.to_string(),
                },
                diff_view: DiffView::Changes,
                file_view: FileView::Preview,
                diff_scrollbar: DiffScrollbar::Narrow,
                code_lines: CodeLines::Scroll,
                copy_template: CopyTemplate::default(),
                sidebar_widths: BTreeMap::new(),
                commits_place: CommitsPlace::Sidebar,
                repository_view: RepositoryView::Tree,
                only_changed: false,
                note_lines: NoteLines::Wrap,
                mcp_enabled: false,
            }
        );
    }

    #[test]
    fn the_widths_of_the_sidebars_gone_are_dropped_as_the_settings_are_read() {
        let stored = serde_json::json!({ "sidebarWidths": {
            "changes": 300, "column": 360, "notes": 240, "inbox": 380, "files": 320, "projects": 350
        } });
        let read = serde_json::from_value::<Settings>(stored).unwrap();
        assert_eq!(
            read.sidebar_widths,
            BTreeMap::from([("files".to_string(), 320), ("projects".to_string(), 350)])
        );
        // and written without them
        assert_eq!(
            serde_json::to_value(&read).unwrap()["sidebarWidths"],
            serde_json::json!({ "files": 320, "projects": 350 })
        );
    }

    #[test]
    fn a_copy_template_without_placeholders_takes_the_default() {
        let template = |value: &str| {
            serde_json::from_value::<Settings>(serde_json::json!({ "copyTemplate": value }))
                .unwrap()
                .copy_template
        };
        assert_eq!(template("Fix this"), CopyTemplate::default());
        assert_eq!(template(""), CopyTemplate::default());
        assert_eq!(template("{text}"), CopyTemplate("{text}".to_string()));
        assert_eq!(
            serde_json::to_value(CopyTemplate::default()).unwrap(),
            serde_json::json!("{row}\n{text}")
        );
    }

    #[test]
    fn shortcut_statuses_serialize_with_their_kind() {
        let cases = [
            (
                GlobalShortcutStatus::Off,
                serde_json::json!({ "kind": "off" }),
            ),
            (
                GlobalShortcutStatus::Active {
                    keys: "Super+Space".to_string(),
                    conflict: true,
                },
                serde_json::json!({ "kind": "active", "keys": "Super+Space", "conflict": true }),
            ),
            (
                GlobalShortcutStatus::Refused {
                    keys: "Super+Space".to_string(),
                },
                serde_json::json!({ "kind": "refused", "keys": "Super+Space" }),
            ),
            (
                GlobalShortcutStatus::InUse {
                    keys: "Super+Space".to_string(),
                },
                serde_json::json!({ "kind": "inUse", "keys": "Super+Space" }),
            ),
            (
                GlobalShortcutStatus::Unavailable,
                serde_json::json!({ "kind": "unavailable" }),
            ),
        ];
        for (status, json) in cases {
            assert_eq!(serde_json::to_value(status).unwrap(), json);
        }
    }

    #[test]
    fn shortcut_statuses_go_by_shortcut() {
        let statuses = GlobalShortcutStatuses {
            toggle: GlobalShortcutStatus::Off,
            capture: None,
            note: Some(GlobalShortcutStatus::Off),
        };
        assert_eq!(
            serde_json::to_value(statuses).unwrap(),
            serde_json::json!({
                "toggle": { "kind": "off" },
                "capture": null,
                "note": { "kind": "off" },
            })
        );
    }

    #[test]
    fn the_linux_status_serializes_with_its_kind() {
        let status = GlobalShortcutStatus::Command {
            command: "sidekyk --toggle".to_string(),
        };
        assert_eq!(
            serde_json::to_value(status).unwrap(),
            serde_json::json!({ "kind": "command", "command": "sidekyk --toggle" })
        );
    }
}
