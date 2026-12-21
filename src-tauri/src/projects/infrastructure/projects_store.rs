//! The project list, stored under `projects` in the settings file (`SettingsFile`); before
//! projects, the app kept only `lastRepository`, read as the one project.

use std::sync::Arc;

use sidekyk_core::project_folder::domain::repository_name;
use sidekyk_core::projects::application::ProjectsStorage;
use sidekyk_core::projects::domain::{
    leave_out_made_on_reading, take_left_behind, AvatarColor, Location, Project, ProjectList,
};

use crate::shared::infrastructure::settings_file::SettingsFile;
use crate::shared::infrastructure::stored_json::read_lenient;

const PROJECTS_KEY: &str = "projects";
/// Before projects, the app remembered only the last repository it showed.
const LAST_REPOSITORY_KEY: &str = "lastRepository";

/// The project list in the settings file.
pub(crate) struct ProjectsStore(pub(crate) Arc<SettingsFile>);

impl ProjectsStore {
    /// The stored projects, or the last repository of an older version as the only one.
    fn projects(&self) -> ProjectList {
        if let Some(list) = self.0.read(PROJECTS_KEY, |stored| {
            read_lenient::<ProjectList>(stored).normalized()
        }) {
            self.amend_what_was_read();
            return list;
        }
        let last = self.0.get(LAST_REPOSITORY_KEY);
        let Some(root) = last.as_ref().and_then(|root| root.as_str()) else {
            return ProjectList::default();
        };
        let project = Project::stored_before_ids(
            repository_name(root),
            Location::Local {
                root: root.to_string(),
            },
            AvatarColor::FIRST,
        );
        let list = ProjectList {
            active: Some(project.id.clone()),
            projects: vec![project],
        };
        if let Err(error) = self.write_projects(&list) {
            tracing::warn!(error = %format!("{error:#}"), "could not store the projects");
        }
        list
    }

    /// Leaves out of what was read of the list what reading made instead (`made_on_reading`), and
    /// takes as read what no version keeps (`take_left_behind`): the next write of the list
    /// stores the first and leaves the second out.
    fn amend_what_was_read(&self) {
        self.0.amend_read(PROJECTS_KEY, |stored, read| {
            leave_out_made_on_reading(stored, read);
            take_left_behind(stored, read);
        });
    }

    fn write_projects(&self, list: &ProjectList) -> anyhow::Result<()> {
        self.0.write(PROJECTS_KEY, list, &[LAST_REPOSITORY_KEY])
    }
}

impl ProjectsStorage for ProjectsStore {
    fn load(&self) -> ProjectList {
        self.projects()
    }

    fn save(&self, list: &ProjectList) -> anyhow::Result<()> {
        self.write_projects(list)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use super::*;
    use crate::shared::infrastructure::settings_file::{stored, STORE_FILE};

    fn store(dir: &Path) -> ProjectsStore {
        ProjectsStore(Arc::new(SettingsFile::open(dir)))
    }

    /// Projects stored before avatars take colors on reading, which the next write stores: one
    /// removed leaves the others' colors as they were.
    #[test]
    fn colors_given_on_reading_are_stored_by_the_next_write() {
        let dir = tempfile::tempdir().unwrap();
        let project = |id: &str| serde_json::json!({ "id": id, "name": id, "folders": [] });
        let list = serde_json::json!({ "projects": {
            "projects": [project("a"), project("b")],
            "active": "a",
        }});
        fs::write(dir.path().join(STORE_FILE), list.to_string()).unwrap();
        let file = store(dir.path());
        let mut list = file.projects();
        let colors = |list: &ProjectList| -> Vec<u8> {
            list.projects
                .iter()
                .map(|p| p.avatar.color.into())
                .collect()
        };
        assert_eq!(colors(&list), [1, 2]);

        list.remove("a").unwrap();
        file.write_projects(&list).unwrap();
        assert_eq!(
            stored(dir.path())["projects"]["projects"][0]["avatar"]["color"],
            2
        );
        assert_eq!(colors(&store(dir.path()).projects()), [2]);
    }

    /// The Inbox's row selected (`active` none) is stored as it is and read back so: the first
    /// project is not put on screen in its place.
    #[test]
    fn the_inboxs_row_selected_is_stored_and_read_back() {
        let dir = tempfile::tempdir().unwrap();
        let project = |id: &str| serde_json::json!({ "id": id, "name": id, "folders": [] });
        let list = serde_json::json!({ "projects": {
            "projects": [project("a"), project("b")],
            "active": "b",
        }});
        fs::write(dir.path().join(STORE_FILE), list.to_string()).unwrap();
        let file = store(dir.path());
        let mut list = file.projects();
        assert_eq!(list.active.as_deref(), Some("b"));

        list.activate(None).unwrap();
        file.write_projects(&list).unwrap();
        assert_eq!(
            stored(dir.path())["projects"]["active"],
            serde_json::Value::Null
        );
        assert_eq!(store(dir.path()).projects().active, None);
    }

    /// A project of a newer version (a kind of folder this one does not know) is not shown, and
    /// stays stored; a project read keeps the values this version does not know. The tiles'
    /// layouts, which no version keeps, go.
    #[test]
    fn a_project_that_does_not_read_stays_stored() {
        let dir = tempfile::tempdir().unwrap();
        let newer = serde_json::json!({
            "id": "ffffffffffffffff",
            "name": "far",
            "folders": [{ "id": "eeeeeeeeeeeeeeee", "kind": "ssh", "host": "box", "root": "/far" }]
        });
        let layout = serde_json::json!({ "minimized": [], "split": 0.3 });
        fs::write(
            dir.path().join(STORE_FILE),
            serde_json::to_vec(&serde_json::json!({ "projects": {
                "projects": [
                    newer,
                    {
                        "id": "0123456789abcdef",
                        "name": "shop",
                        "pinned": true,
                        "folders": [{ "id": "0123456789abcdef", "kind": "local", "root": "/shop" }]
                    }
                ],
                "active": "ffffffffffffffff",
                "layouts": { "ffffffffffffffff": layout }
            }}))
            .unwrap(),
        )
        .unwrap();
        let file = store(dir.path());
        let mut list = file.projects();
        assert_eq!(list.projects.len(), 1);
        // the project on screen is not shown: the Inbox's row is selected
        assert_eq!(list.active, None);

        list.projects[0].name = "store".into();
        list.projects.push(Project::new(
            "docs".into(),
            [Location::Local {
                root: "/docs".into(),
            }],
            AvatarColor::FIRST,
        ));
        file.write_projects(&list).unwrap();
        let written = &stored(dir.path())["projects"];
        let projects = written["projects"].as_array().unwrap();
        assert_eq!(projects.len(), 3);
        assert_eq!(projects[0], newer);
        assert_eq!(projects[1]["name"], "store");
        assert_eq!(projects[1]["pinned"], true);
        assert_eq!(projects[2]["name"], "docs");
        // the project on screen was another version's: it stays so for that version
        assert_eq!(written["active"], "ffffffffffffffff");
        assert!(written.get("layouts").is_none());
        assert_eq!(store(dir.path()).projects(), list);
    }
}
