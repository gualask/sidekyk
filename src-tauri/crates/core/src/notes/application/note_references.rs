//! What a note names across the project list: the folders of a project that hold a file a note
//! names (`docs/features/note-references.md`).

use crate::project_folder::application::reads::Reads;
use crate::projects::application::Projects;
use crate::projects::domain::ProjectFolder;

/// The folders of a project whose tree holds `path`, a file a note names: only `first`, the
/// folder on screen, when it does (`Reads::tree_holds`); else the others that do, in the project's
/// order, their trees read again side by side and not kept (`Reads::tree_holds_now`). A path outside
/// a tree (moved, deleted, ignored, through `..`) is in none; a folder that cannot be read, or only
/// by starting its WSL distro, is left out.
pub fn folders_holding(
    projects: &Projects,
    project_id: &str,
    first: Option<&str>,
    path: &str,
) -> anyhow::Result<Vec<String>> {
    let project = projects.project(project_id)?;
    let first = first.and_then(|id| project.folders.iter().find(|f| f.id == id));
    let reads = Reads(projects);
    if let Some(folder) = first.filter(|f| reads.tree_holds(&f.id, path).unwrap_or(false)) {
        return Ok(vec![folder.id.clone()]);
    }
    let others: Vec<&ProjectFolder> = project
        .folders
        .iter()
        .filter(|f| first.is_none_or(|first| first.id != f.id))
        .collect();
    Ok(holding_now(&reads, others, path))
}

/// The ids of `folders` whose tree holds `path` now, in their order.
fn holding_now(reads: &Reads, folders: Vec<&ProjectFolder>, path: &str) -> Vec<String> {
    let held: Vec<bool> = std::thread::scope(|scope| {
        let checks: Vec<_> = folders
            .iter()
            .map(|folder| scope.spawn(|| reads.tree_holds_now(&folder.id, path).unwrap_or(false)))
            .collect();
        checks
            .into_iter()
            .map(|check| check.join().unwrap_or(false))
            .collect()
    });
    folders
        .into_iter()
        .zip(held)
        .filter(|(_, held)| *held)
        .map(|(folder, _)| folder.id.clone())
        .collect()
}
