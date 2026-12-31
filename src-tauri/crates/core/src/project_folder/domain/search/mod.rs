//! A project folder's searches: its files by name, ranked as the palette ranks every name
//! (`rank`), and its contents read through the folder's port. The palette (`crate::search`)
//! and a note's `@` show what they find.

mod content_line;
mod contents;
mod contracts;
pub mod rank;

pub use contents::{narrows, search_contents, ContentSearch};
pub use contracts::{
    ChangeMark, ContentEnd, ContentFile, ContentLine, FileMatch, FileMatches, Highlight,
};

use std::collections::HashMap;
use std::sync::Arc;

use rank::{Ranker, Texts};

use crate::project_folder::domain::repository::{ChangeArea, ChangeKind, ChangedFile};
use crate::project_folder::domain::FileTree;

/// At most this many files go back: the palette shows the best, the rest are counted.
const FILE_LIMIT: usize = 500;

/// A project's files: those git lists, and how they changed as its last snapshot found.
pub struct ProjectFiles {
    pub tree: Arc<FileTree>,
    pub changed: Arc<[ChangedFile]>,
}

/// The files of a project that match `query` best, and how many more did. A deleted file is not
/// in the tree, but it is among the changes: it is searched too.
pub fn search_files(query: &str, files: &ProjectFiles) -> FileMatches {
    let deleted = deleted_outside_tree(files);
    let paths: Vec<&str> = files
        .tree
        .files()
        .iter()
        .map(String::as_str)
        .chain(deleted)
        .collect();
    let (ranked, total) = Ranker::new(query, Texts::Paths).rank(&paths, FILE_LIMIT);
    let more = (total - ranked.len()) as u32;
    let marks = marks_by_path(&files.changed);
    let files = ranked
        .into_iter()
        .map(|r| FileMatch {
            path: paths[r.index].to_string(),
            mark: marks.get(paths[r.index]).copied(),
            score: r.score,
            highlights: r.highlights,
        })
        .collect();
    FileMatches { files, more }
}

/// The files deleted among the changes that the tree has not, each once, sorted as the tree's
/// files are, so equal scores always come in the same order.
fn deleted_outside_tree(files: &ProjectFiles) -> Vec<&str> {
    let mut deleted: Vec<&str> = files
        .changed
        .iter()
        .filter(|f| f.kind == ChangeKind::Deleted && !files.tree.contains_file(&f.path))
        .map(|f| f.path.as_str())
        .collect();
    deleted.sort_unstable();
    deleted.dedup();
    deleted
}

/// How each changed path changed, as the working tree has it: its unstaged or untracked change,
/// else its staged one, as the Files panel colors it (`changeMarks` in
/// `src/modules/project-folder/domain/tree/file-tree.ts`: change both together).
fn marks_by_path(changed: &[ChangedFile]) -> HashMap<&str, ChangeMark> {
    let mut marks: HashMap<&str, ChangeMark> = HashMap::new();
    for file in changed {
        let mark = match file.kind {
            ChangeKind::Deleted => ChangeMark::Deleted,
            ChangeKind::Untracked
            | ChangeKind::Added
            | ChangeKind::Renamed
            | ChangeKind::Copied => ChangeMark::Added,
            _ => ChangeMark::Modified,
        };
        if file.area == ChangeArea::Staged {
            marks.entry(&file.path).or_insert(mark);
        } else {
            marks.insert(&file.path, mark);
        }
    }
    marks
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(path: &str, area: ChangeArea, kind: ChangeKind) -> ChangedFile {
        ChangedFile {
            path: path.into(),
            orig_path: None,
            area,
            kind,
            additions: Some(1),
            deletions: Some(0),
            binary: false,
            old_blob: None,
            new_blob: None,
        }
    }

    /// The files of a project that match `query`, as the holder of its files ranks them.
    fn files(query: &str, paths: &[&str], changed: &[ChangedFile]) -> FileMatches {
        let files = ProjectFiles {
            tree: Arc::new(FileTree::new(paths.iter().copied(), [])),
            changed: changed.into(),
        };
        search_files(query, &files)
    }

    #[test]
    fn a_file_takes_its_working_tree_change_and_a_deleted_one_is_found() {
        let changed = [
            change("a.ts", ChangeArea::Unstaged, ChangeKind::Modified),
            change("a.ts", ChangeArea::Staged, ChangeKind::Added),
            // staged, then deleted from disk
            change("staged.ts", ChangeArea::Staged, ChangeKind::Modified),
            change("staged.ts", ChangeArea::Unstaged, ChangeKind::Deleted),
            change("b.ts", ChangeArea::Untracked, ChangeKind::Untracked),
            change("gone.ts", ChangeArea::Unstaged, ChangeKind::Deleted),
            // deleted from the index, then written again
            change("back.ts", ChangeArea::Staged, ChangeKind::Deleted),
            change("back.ts", ChangeArea::Untracked, ChangeKind::Untracked),
        ];
        let results = files("ts", &["a.ts", "b.ts", "c.ts", "back.ts"], &changed);
        let found: HashMap<&str, Option<ChangeMark>> = results
            .files
            .iter()
            .map(|f| (f.path.as_str(), f.mark))
            .collect();
        assert_eq!(results.files.len(), 6);
        assert_eq!(found["a.ts"], Some(ChangeMark::Modified));
        assert_eq!(found["b.ts"], Some(ChangeMark::Added));
        assert_eq!(found["c.ts"], None);
        assert_eq!(found["gone.ts"], Some(ChangeMark::Deleted));
        assert_eq!(found["staged.ts"], Some(ChangeMark::Deleted));
        assert_eq!(found["back.ts"], Some(ChangeMark::Added));
    }

    #[test]
    fn files_past_the_limit_are_counted() {
        let paths: Vec<String> = (0..FILE_LIMIT + 7)
            .map(|i| format!("src/file{i}.ts"))
            .collect();
        let paths: Vec<&str> = paths.iter().map(String::as_str).collect();
        let results = files("file", &paths, &[]);
        assert_eq!(results.files.len(), FILE_LIMIT);
        assert_eq!(results.more, 7);
    }
}
