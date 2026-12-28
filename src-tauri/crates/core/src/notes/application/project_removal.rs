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
        self.projects
            .update(|list, _| {
                self.store
                    .delete_book(self.storage, &project_book(list.find(id)?))?;
                list.remove(id)
            })
            .map(|((), list)| list)
    }

    /// Merges the project `from` into `into`: its folders follow `into`'s, its lists of notes move
    /// into it (one whose name is taken named after `from`), and `from` goes. The notes go first,
    /// once the folders are known to merge: if they cannot, nothing else changes.
    pub fn merge_projects(&self, into: &str, from: &str) -> anyhow::Result<ProjectList> {
        self.projects
            .update(|list, case| {
                let source = project_book(list.find(from)?);
                let target = project_book(list.find(into)?);
                list.check_merge(into, from, case)?;
                self.store
                    .merge_book(self.storage, &source, &target, &list.find(from)?.name)?;
                list.merge(into, from, case)
            })
            .map(|((), list)| list)
    }
}
