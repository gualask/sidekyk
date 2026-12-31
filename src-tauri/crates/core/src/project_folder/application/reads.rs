//! A project folder's reads by its id, as every client asks them: each decides once whether it may
//! start the machine holding the folder (`Start`). A distro starts when its folder is opened:
//! the projects' rows (`summary`, `commit_activity`), the searches, the images and the files a
//! note names never start one.

use crate::project_folder::domain::preview::MarkdownDocument;
use crate::project_folder::domain::repository::{
    Branch, BranchSwitch, ChangesIgnoringWhitespace, CommitActivity, CommitFileDiffRequest,
    CommitFiles, CommitRequest, FileDiffRequest, RecentCommits, RepositorySnapshot,
    RepositorySummary, UnifiedDiff,
};
use crate::project_folder::domain::search::{ContentEnd, ContentFile, FileMatches};
use crate::project_folder::domain::syntax::{SyntaxColors, SyntaxRequest};
use crate::project_folder::domain::{
    Directory, FileContent, FileStamp, FolderKind, FolderSize, RecentFiles,
};

use super::ports::{FolderLookup, FolderReader, Start};

/// The reads of the folders `folders` names.
pub struct Reads<'a>(pub &'a dyn FolderLookup);

impl Reads<'_> {
    fn on(&self, folder_id: &str, start: Start) -> anyhow::Result<FolderReader> {
        self.0.folder(folder_id, start)
    }

    /// Whether the folder is a repository or a folder without git; no git runs, so the rows ask it.
    /// `start` is the client's: a project's Start button, and nothing else, asks for it.
    pub fn folder_kind(&self, folder_id: &str, start: Start) -> anyhow::Result<FolderKind> {
        let on = self.on(folder_id, start)?;
        on.reader.folder_kind(&on.info)
    }

    pub fn snapshot(&self, folder_id: &str) -> anyhow::Result<RepositorySnapshot> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.snapshot(&on.info)
    }

    /// A project's row: never starts a distro.
    pub fn summary(&self, folder_id: &str) -> anyhow::Result<RepositorySummary> {
        let on = self.on(folder_id, Start::Never)?;
        on.reader.summary(&on.info)
    }

    pub fn file_diff(
        &self,
        folder_id: &str,
        request: &FileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.file_diff(&on.info, request)
    }

    pub fn changes_ignoring_whitespace(
        &self,
        folder_id: &str,
    ) -> anyhow::Result<ChangesIgnoringWhitespace> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.changes_ignoring_whitespace(&on.info)
    }

    pub fn recent_commits(&self, folder_id: &str, skip: usize) -> anyhow::Result<RecentCommits> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.recent_commits(&on.info, skip)
    }

    pub fn branches(&self, folder_id: &str) -> anyhow::Result<Vec<Branch>> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.branches(&on.info)
    }

    pub fn switch_branch(&self, folder_id: &str, request: &BranchSwitch) -> anyhow::Result<()> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.switch_branch(&on.info, request)
    }

    /// A project's row's week of commits: never starts a distro.
    pub fn commit_activity(&self, folder_id: &str, since: i64) -> anyhow::Result<CommitActivity> {
        let on = self.on(folder_id, Start::Never)?;
        on.reader.commit_activity(&on.info, since)
    }

    pub fn commit_files(
        &self,
        folder_id: &str,
        commit: &CommitRequest,
    ) -> anyhow::Result<CommitFiles> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.commit_files(&on.info, commit)
    }

    pub fn commit_file_diff(
        &self,
        folder_id: &str,
        request: &CommitFileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.commit_file_diff(&on.info, request)
    }

    pub fn directory(
        &self,
        folder_id: &str,
        path: &str,
        deleted: &[String],
    ) -> anyhow::Result<Directory> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.directory(&on.info, path, deleted)
    }

    pub fn recent_files(&self, folder_id: &str) -> anyhow::Result<RecentFiles> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.recent_files(&on.info)
    }

    /// The room the folder on screen takes on disk, for the top bar.
    pub fn folder_size(&self, folder_id: &str) -> anyhow::Result<FolderSize> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.folder_size(&on.info)
    }

    pub fn file_content(&self, folder_id: &str, path: &str) -> anyhow::Result<FileContent> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.file_content(&on.info, path)
    }

    pub fn file_stamp(&self, folder_id: &str, path: &str) -> anyhow::Result<FileStamp> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.file_stamp(&on.info, path)
    }

    /// Whether the folder on screen holds a file a note names, by its cached tree, which its
    /// watcher keeps fresh: never starts a distro.
    pub fn tree_holds(&self, folder_id: &str, path: &str) -> anyhow::Result<bool> {
        let on = self.on(folder_id, Start::Never)?;
        Ok(on.reader.file_stamp(&on.info, path).is_ok())
    }

    /// Whether a folder holds a file a note names, its tree read again: never starts a distro.
    pub fn tree_holds_now(&self, folder_id: &str, path: &str) -> anyhow::Result<bool> {
        let on = self.on(folder_id, Start::Never)?;
        on.reader.tree_holds_now(&on.info, path)
    }

    /// An image of the folder on screen: never starts a distro.
    pub fn image(
        &self,
        folder_id: &str,
        path: &str,
        blob: Option<&str>,
    ) -> anyhow::Result<Vec<u8>> {
        let on = self.on(folder_id, Start::Never)?;
        on.reader.image(&on.info, path, blob)
    }

    pub fn blob_size(&self, folder_id: &str, blob: &str) -> anyhow::Result<u64> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.blob_size(&on.info, blob)
    }

    pub fn markdown_preview(
        &self,
        folder_id: &str,
        path: &str,
    ) -> anyhow::Result<Option<MarkdownDocument>> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.markdown_preview(&on.info, path)
    }

    pub fn syntax_colors(
        &self,
        folder_id: &str,
        request: &SyntaxRequest,
    ) -> anyhow::Result<SyntaxColors> {
        let on = self.on(folder_id, Start::May)?;
        on.reader.syntax_colors(&on.info, request)
    }

    /// A search: never starts a distro. None when the files cannot be listed.
    pub fn search_files(&self, folder_id: &str, query: &str) -> anyhow::Result<FileMatches> {
        let on = self.on(folder_id, Start::Never)?;
        Ok(on.reader.search_files(&on.info, query).unwrap_or_default())
    }

    /// A search: never starts a distro.
    pub fn search_contents(
        &self,
        folder_id: &str,
        query: &str,
        send: &(dyn Fn(Vec<ContentFile>) + Sync),
    ) -> anyhow::Result<ContentEnd> {
        let on = self.on(folder_id, Start::Never)?;
        on.reader.search_contents(&on.info, query, send)
    }
}
