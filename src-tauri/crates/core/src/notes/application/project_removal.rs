//! A project removed or merged with its notes: the operation that keeps the notes' files and the
//! stored project list consistent. The notes go first, so nothing is left on disk without its
//! project.

use super::{project_book, Notes};
use crate::projects::domain::ProjectList;

impl Notes<'_> {
    /// Forgets a project and deletes its notes; its folder is left as it is. The notes go first:
    /// if they cannot, the project stays, so nothing is left on disk without it. A list that
    /// cannot be stored then fails the removal, the project left without notes.
    pub fn remove_project(&self, id: &str) -> anyhow::Result<ProjectList> {
        let project = self.projects.project(id)?;
        self.store
            .delete_book(self.storage, &project_book(&project))?;
        self.projects
            .update(|list, _| list.remove(id))
            .map(|((), list)| list)
    }

    /// Merges the project `from` into `into`: its folders follow `into`'s, its lists of notes move
    /// into it (one whose name is taken named after `from`), and `from` goes. The notes go first,
    /// once the folders are known to merge: if they cannot, nothing else changes.
    pub fn merge_projects(&self, into: &str, from: &str) -> anyhow::Result<ProjectList> {
        let (target, merged) = (self.projects.project(into)?, self.projects.project(from)?);
        // before any note moves: folders on two machines or one inside another
        self.projects
            .list()
            .check_merge(into, from, self.projects.name_case())?;
        self.store.merge_book(
            self.storage,
            &project_book(&merged),
            &project_book(&target),
            &merged.name,
        )?;
        self.projects
            .update(|list, case| list.merge(into, from, case))
            .map(|((), list)| list)
    }
}
