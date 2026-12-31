//! Select a project without following the UI selection, opening a folder or running Git.
use std::path::{Path, PathBuf};

use super::place::local_parts;
use super::{Location, NameCase, Project, ProjectList};

impl Project {
    /// Zero for no match. A matching root we cannot resolve rules out any fallback.
    fn match_depth(
        &self,
        here: &[String],
        case: NameCase,
        resolve: &impl Fn(&Path) -> Option<PathBuf>,
    ) -> Option<usize> {
        let mut depth = 0;
        for root in self
            .locations()
            .filter_map(Location::local_root)
            .map(Path::new)
        {
            let real = match resolve(root) {
                Some(path) => path,
                None if here.starts_with(&local_parts(root, case)) => return None,
                None => continue,
            };
            let parts = local_parts(&real, case);
            if here.starts_with(&parts) {
                depth = depth.max(parts.len());
            }
        }
        Some(depth)
    }
}

impl ProjectList {
    /// The deepest resolved local root wins. An unresolved or ambiguous nested
    /// match cannot silently route a write to its parent.
    pub fn project_for_directory(
        &self,
        directory: &Path,
        case: NameCase,
        resolve: impl Fn(&Path) -> Option<PathBuf>,
    ) -> Option<&Project> {
        if !directory.is_absolute() {
            return None;
        }
        let here = local_parts(&resolve(directory)?, case);
        let mut best = None;
        let mut depth = 0;
        for project in &self.projects {
            let matched = project.match_depth(&here, case, &resolve)?;
            if matched > depth {
                best = Some(project);
                depth = matched;
            } else if matched == depth {
                best = None;
            }
        }
        best
    }
}
