//! MCP selects an existing project explicitly or from the launch directory.
//! Project discovery reads only the catalog. No operation opens the desktop Inbox.
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};

use serde_json::json;

use super::{project_book, Notes};
use crate::notes::domain::{
    agents::{Failure, Operation, Outcome, Reply, MAX_ROWS},
    INBOX_BOOK,
};
use crate::projects::domain::{Project, ProjectList};

pub struct Answer {
    pub result: Outcome,
    pub changed: Option<String>,
}

impl Answer {
    fn read(result: Outcome) -> Self {
        Self {
            result,
            changed: None,
        }
    }
}

impl Notes<'_> {
    pub fn for_agent(
        &self,
        directory: Option<&Path>,
        project_id: Option<&str>,
        operation: Operation,
        resolve: impl Fn(&Path) -> Option<PathBuf>,
        cancelled: &dyn Fn() -> bool,
    ) -> Answer {
        self.projects.with_stable_list(|list| {
            if cancelled() {
                return Answer::read(Err(Failure::Cancelled));
            }
            if project_id.is_some() && !operation.accepts_project() {
                return Answer::read(Err(Failure::Invalid));
            }
            let current =
                || list.project_for_directory(directory?, self.projects.name_case(), resolve);
            if let Operation::ListProjects { cursor } = operation {
                return Answer::read(projects_page(list, current(), cursor.as_deref()));
            }
            let project = match project_id {
                Some(id) => list.agent_project(id),
                None => current(),
            };
            let Some(project) = project.filter(|p| p.id != INBOX_BOOK) else {
                return Answer::read(Err(Failure::Unavailable));
            };
            self.in_project(project, operation, cancelled)
        })
    }

    fn in_project(
        &self,
        project: &Project,
        operation: Operation,
        cancelled: &dyn Fn() -> bool,
    ) -> Answer {
        match self.store.agent_call(
            self.storage,
            &project_book(project),
            &project.agent_id(),
            operation,
            cancelled,
        ) {
            Ok((reply, changed)) => Answer {
                result: Ok(reply),
                changed: changed.then(|| project.id.clone()),
            },
            Err(error) => Answer::read(Err(error)),
        }
    }
}

/// A cursor identifies the next project in this exact ordering and directory context.
fn projects_page(list: &ProjectList, current: Option<&Project>, cursor: Option<&str>) -> Outcome {
    let projects = || list.projects.iter().filter(|p| p.id != INBOX_BOOK);
    let current_id = current
        .filter(|p| p.id != INBOX_BOOK)
        .map(Project::agent_id);
    let scope = project_scope(projects(), current_id.as_deref());
    let tag = |p: &Project| format!("{scope:016x}.{}", p.agent_id());
    let mut iter = projects().peekable();
    if let Some(cursor) = cursor {
        while iter.peek().is_some_and(|p| tag(p) != cursor) {
            iter.next();
        }
        iter.peek().ok_or(Failure::Cursor)?;
    }
    let rows = iter
        .by_ref()
        .take(MAX_ROWS)
        .map(|p| json!({"id": p.agent_id(), "name":p.name}))
        .collect::<Vec<_>>();
    let mut page = json!({"projects":rows,"currentProjectId":current_id});
    if let Some(next) = iter.next() {
        page["cursor"] = tag(next).into();
    }
    Reply::page(page)
}

fn project_scope<'a>(projects: impl Iterator<Item = &'a Project>, current: Option<&str>) -> u64 {
    let mut hash = DefaultHasher::new();
    current.hash(&mut hash);
    for project in projects {
        (&project.id, &project.name).hash(&mut hash);
    }
    hash.finish()
}

#[cfg(test)]
mod tests;
