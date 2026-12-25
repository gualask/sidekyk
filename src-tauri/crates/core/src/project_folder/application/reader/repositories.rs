//! What this process answers of each folder (`Folders`): git's reads and the files' as the
//! modules make them, with the caches around them.

use std::path::Path;
use std::sync::Arc;

use super::{Folders, LocalFolders, OnChange};
use crate::project_folder::domain::preview::{self, MarkdownDocument};
use crate::project_folder::domain::repository::{
    self, Branch, BranchSwitch, ChangesIgnoringWhitespace, CommitActivity, CommitFileDiffRequest,
    CommitFiles, CommitRequest, FileDiffRequest, RecentCommits, RepositorySnapshot,
    RepositorySummary, UnifiedDiff,
};
use crate::project_folder::domain::search::{
    self, ContentEnd, ContentFile, FileMatches, ProjectFiles,
};
use crate::project_folder::domain::syntax::{self, SyntaxColors, SyntaxRequest};
use crate::project_folder::domain::{
    self as folder, Directory, FileContent, FileStamp, FolderInfo, FolderKind, FolderSize,
    RecentFiles,
};
use crate::shared::error::{user_facing, UserFacingErrorCode};
use crate::shared::sync::lock;

impl Folders for LocalFolders {
    fn resolve(&self, candidate: &Path) -> anyhow::Result<FolderInfo> {
        folder::resolve_folder(&*self.backend, candidate)
    }

    fn repositories_inside(&self, folder: &FolderInfo) -> anyhow::Result<Vec<FolderInfo>> {
        folder::repositories_inside(&*self.backend, Path::new(&folder.root))
    }

    fn folder_kind(&self, info: &FolderInfo) -> anyhow::Result<FolderKind> {
        let kind = folder::folder_kind(&*self.backend, Path::new(&info.root))?;
        self.watch_again();
        Ok(kind)
    }

    fn snapshot(&self, info: &FolderInfo) -> anyhow::Result<RepositorySnapshot> {
        let root = info.root.as_str();
        self.snapshots.run(root, || {
            let snapshot = repository::load_snapshot(&*self.backend, info);
            let mut changed = lock(&self.changed);
            match &snapshot {
                Ok(snapshot) => {
                    changed.insert(root.to_string(), snapshot.files.as_slice().into());
                }
                // a repository moved away has nothing left to search
                Err(_) => {
                    changed.remove(root);
                }
            }
            snapshot
        })
    }

    fn summary(&self, info: &FolderInfo) -> anyhow::Result<RepositorySummary> {
        self.summaries.run(&info.root, || {
            repository::load_summary(&*self.backend, info)
        })
    }

    fn file_diff(
        &self,
        info: &FolderInfo,
        request: &FileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff> {
        repository::load_file_diff(&*self.backend, info, request)
    }

    fn changes_ignoring_whitespace(
        &self,
        info: &FolderInfo,
    ) -> anyhow::Result<ChangesIgnoringWhitespace> {
        repository::load_changes_ignoring_whitespace(&*self.backend, info)
    }

    fn recent_commits(&self, info: &FolderInfo, skip: usize) -> anyhow::Result<RecentCommits> {
        repository::load_recent_commits(&*self.backend, info, skip)
    }

    fn branches(&self, info: &FolderInfo) -> anyhow::Result<Vec<Branch>> {
        repository::load_branches(&*self.backend, info)
    }

    fn switch_branch(&self, info: &FolderInfo, request: &BranchSwitch) -> anyhow::Result<()> {
        repository::switch_branch(&*self.backend, info, request)
    }

    fn commit_activity(&self, info: &FolderInfo, since: i64) -> anyhow::Result<CommitActivity> {
        repository::load_commit_activity(&*self.backend, info, since)
    }

    fn commit_files(
        &self,
        info: &FolderInfo,
        commit: &CommitRequest,
    ) -> anyhow::Result<CommitFiles> {
        repository::load_commit_files(&*self.backend, info, commit)
    }

    fn commit_file_diff(
        &self,
        info: &FolderInfo,
        request: &CommitFileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff> {
        repository::load_commit_file_diff(&*self.backend, info, request)
    }

    fn directory(
        &self,
        info: &FolderInfo,
        path: &str,
        deleted: &[String],
    ) -> anyhow::Result<Directory> {
        self.tree_directory(info, path, deleted)
    }

    fn recent_files(&self, info: &FolderInfo) -> anyhow::Result<RecentFiles> {
        let tree = self.file_tree(info)?;
        folder::load_recent_files(&*self.backend, info, &tree)
    }

    fn folder_size(&self, info: &FolderInfo) -> anyhow::Result<FolderSize> {
        self.size_in_turn(info)
    }

    fn file_content(&self, info: &FolderInfo, path: &str) -> anyhow::Result<FileContent> {
        self.tree_holding(info, path)?;
        folder::load_file_content(&*self.backend, info, path)
    }

    fn file_stamp(&self, info: &FolderInfo, path: &str) -> anyhow::Result<FileStamp> {
        self.tree_holding(info, path)?;
        folder::load_file_stamp(&*self.backend, info, path)
    }

    fn tree_holds_now(&self, info: &FolderInfo, path: &str) -> anyhow::Result<bool> {
        Ok(self.read_tree(info)?.contains_file(path))
    }

    fn image(&self, info: &FolderInfo, path: &str, blob: Option<&str>) -> anyhow::Result<Vec<u8>> {
        if preview::image_type(path).is_none() {
            return Err(user_facing(UserFacingErrorCode::FileMissing));
        }
        // an object is git's, whether or not its path is in the tree (a deleted file's)
        if let Some(blob) = blob {
            return repository::load_blob_image(&*self.backend, info, blob);
        }
        self.tree_holding(info, path)?;
        folder::load_image(&*self.backend, info, path)
    }

    fn blob_size(&self, info: &FolderInfo, blob: &str) -> anyhow::Result<u64> {
        repository::load_blob_size(&*self.backend, info, blob)
    }

    fn markdown_preview(
        &self,
        info: &FolderInfo,
        path: &str,
    ) -> anyhow::Result<Option<MarkdownDocument>> {
        let tree = self.tree_holding(info, path)?;
        Ok(
            match folder::load_file_content(&*self.backend, info, path)? {
                FileContent::Text { text, truncated } => Some(preview::parse_markdown(
                    &text,
                    path,
                    &|other| tree.shows_file(other),
                    truncated,
                )),
                FileContent::Binary | FileContent::Link { .. } | FileContent::Folder => None,
            },
        )
    }

    fn syntax_colors(
        &self,
        info: &FolderInfo,
        request: &SyntaxRequest,
    ) -> anyhow::Result<SyntaxColors> {
        syntax::load_syntax_colors(&*self.backend, info, &self.colors, request)
    }

    fn search_files(&self, info: &FolderInfo, query: &str) -> Option<FileMatches> {
        let tree = self
            .file_tree(info)
            .inspect_err(
                |error| tracing::debug!(error = %format!("{error:#}"), "no files to search"),
            )
            .ok()?;
        let changed = lock(&self.changed)
            .get(&info.root)
            .cloned()
            .unwrap_or_else(|| Arc::from([]));
        Some(search::search_files(query, &ProjectFiles { tree, changed }))
    }

    fn search_contents(
        &self,
        info: &FolderInfo,
        query: &str,
        send: &(dyn Fn(Vec<ContentFile>) + Sync),
    ) -> anyhow::Result<ContentEnd> {
        self.search_contents_in_turn(self.next_content_search(), info, query, send)
    }

    fn stop_content_search(&self) {
        // a newer turn stops the search going on
        self.next_content_search();
    }

    fn retain(&self, roots: &[String]) {
        let keep = |root: &str| roots.iter().any(|r| r == root);
        self.snapshots.retain(&keep);
        self.summaries.retain(&keep);
        self.tree_reads.retain(&keep);
        lock(&self.changed).retain(|root, _| keep(root));
        // a project gone takes its files with it
        lock(&self.trees).retain(|root, _| keep(root));
        let mut contents = lock(&self.contents);
        if contents.as_ref().is_some_and(|last| !keep(&last.root)) {
            *contents = None;
        }
    }

    fn watch(&self, repository: Option<&FolderInfo>, on_change: OnChange) {
        self.watch_in_turn(self.next_watch(), repository, on_change);
    }

    fn set_visible(&self, visible: bool) -> Option<String> {
        self.record_visible(visible)
    }
}
