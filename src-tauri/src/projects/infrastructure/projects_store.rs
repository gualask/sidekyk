//! The project list, stored under `projects` in the settings file (`SettingsFile`).

use std::sync::Arc;

use sidekyk_core::projects::application::ProjectsStorage;
use sidekyk_core::projects::domain::ProjectList;

use crate::shared::infrastructure::settings_file::SettingsFile;

const PROJECTS_KEY: &str = "projects";

/// The project list in the settings file.
pub(crate) struct ProjectsStore(pub(crate) Arc<SettingsFile>);

impl ProjectsStorage for ProjectsStore {
    fn load(&self) -> ProjectList {
        self.0.read(PROJECTS_KEY)
    }

    fn save(&self, list: &ProjectList) -> anyhow::Result<()> {
        self.0.write(PROJECTS_KEY, list)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use serde_json::{json, Value};

    use super::*;
    use crate::shared::infrastructure::settings_file::{stored, STORE_FILE};

    fn store(dir: &Path) -> ProjectsStore {
        ProjectsStore(Arc::new(SettingsFile::open(dir)))
    }

    /// The file with these projects, the first on screen.
    fn file_of(projects: &[Value]) -> Value {
        json!({ "projects": { "projects": projects, "active": projects[0]["id"] } })
    }

    fn shop() -> Value {
        json!({
            "id": "0123456789abcdef",
            "name": "shop",
            "folders": [
                { "id": "00000000000000f1", "kind": "local", "root": "/dev/shop" },
                { "id": "00000000000000f2", "kind": "wsl", "distro": "Ubuntu", "root": "/shop" }
            ],
            "avatar": { "color": 10, "letters": "SW" }
        })
    }

    /// The Inbox's row selected (`active` none) is stored as it is and read back so: the first
    /// project is not put on screen in its place. A field nobody knows is ignored, and gone.
    #[test]
    fn the_projects_are_read_and_written_back_the_same() {
        let dir = tempfile::tempdir().unwrap();
        let topic = json!({
            "id": "fedcba9876543210",
            "name": "Thesis",
            "folders": [],
            "avatar": { "color": 1, "letters": null }
        });
        let mut file = file_of(&[shop(), topic]);
        let mut unknown = file.clone();
        unknown["projects"]["projects"][0]["pinned"] = json!(true);
        fs::write(dir.path().join(STORE_FILE), unknown.to_string()).unwrap();
        let projects = store(dir.path());
        let mut list = projects.load();
        assert_eq!(list.active.as_deref(), Some("0123456789abcdef"));
        projects.save(&list).unwrap();
        assert_eq!(stored(dir.path()), file);

        list.activate(None).unwrap();
        projects.save(&list).unwrap();
        file["projects"]["active"] = Value::Null;
        assert_eq!(stored(dir.path()), file);
        assert_eq!(store(dir.path()).load(), list);
    }

    /// One project of another form, and the list is not read without it: the file is set aside.
    #[test]
    fn a_project_that_does_not_read_sets_the_file_aside() {
        let without = |field: &str| {
            let mut project = shop();
            project.as_object_mut().unwrap().remove(field);
            project
        };
        let folder = |folder: Value| {
            let mut project = shop();
            project["folders"] = json!([folder]);
            project
        };
        for project in [
            without("id"),
            without("folders"),
            without("avatar"),
            folder(json!({ "kind": "local", "root": "/dev/shop" })),
            folder(json!({ "id": "00000000000000f1", "kind": "ssh", "host": "box", "root": "/" })),
        ] {
            let dir = tempfile::tempdir().unwrap();
            let text = file_of(&[shop(), project]).to_string();
            fs::write(dir.path().join(STORE_FILE), &text).unwrap();
            assert_eq!(store(dir.path()).load(), ProjectList::default(), "{text}");
            let aside = dir.path().join("settings.unreadable.json");
            assert_eq!(fs::read_to_string(aside).unwrap(), text);
        }
    }
}
