//! MCP selects an existing project explicitly or from the launch directory.
//! Project discovery reads only the catalog. No operation opens the desktop Inbox.
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};

use serde_json::json;

use super::{project_book, Notes};
use crate::notes::domain::agents::{Failure, Operation, Outcome, Reply, MAX_ROWS};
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
                return Answer::read(Err(Failure::invalid("this tool takes no projectId")));
            }
            let current =
                || list.project_for_directory(directory?, self.projects.name_case(), resolve);
            if let Operation::ListProjects { cursor } = operation {
                return Answer::read(projects_page(list, current(), cursor.as_deref()));
            }
            let project = match project_id {
                Some(id) => list.find(id).ok(),
                None => current(),
            };
            let Some(project) = project else {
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
        match self
            .store
            .agent_call(self.storage, &project_book(project), operation, cancelled)
        {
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
    let current_id = current.map(|p| p.id.as_str());
    let scope = project_scope(&list.projects, current_id);
    let tag = |p: &Project| format!("{scope:016x}.{}", p.id);
    let mut iter = list.projects.iter().peekable();
    if let Some(cursor) = cursor {
        while iter.peek().is_some_and(|p| tag(p) != cursor) {
            iter.next();
        }
        iter.peek().ok_or(Failure::Cursor)?;
    }
    let rows = iter
        .by_ref()
        .take(MAX_ROWS)
        .map(|p| json!({"id": p.id, "name":p.name}))
        .collect::<Vec<_>>();
    let mut page = json!({"projects":rows,"currentProjectId":current_id});
    if let Some(next) = iter.next() {
        page["cursor"] = tag(next).into();
    }
    Reply::page(page)
}

fn project_scope(projects: &[Project], current: Option<&str>) -> u64 {
    let mut hash = DefaultHasher::new();
    current.hash(&mut hash);
    for project in projects {
        (&project.id, &project.name).hash(&mut hash);
    }
    hash.finish()
}

#[cfg(test)]
mod tests;
