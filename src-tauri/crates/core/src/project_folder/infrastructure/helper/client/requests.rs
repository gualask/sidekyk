//! `Folders` through the helper: each call a request to it, answered as `LocalFolders`
//! answers it on the helper's side (`client` runs the helper).

use std::path::Path;

use super::super::protocol::Request;
use super::{nothing, AgentFolders};
use crate::project_folder::application::reader::{Folders, OnChange};
use crate::project_folder::domain::preview::MarkdownDocument;
use crate::project_folder::domain::repository::{
    Branch, BranchSwitch, ChangesIgnoringWhitespace, CommitActivity, CommitFileDiffRequest,
    CommitFiles, CommitRequest, FileDiffRequest, RecentCommits, RepositorySnapshot,
    RepositorySummary, UnifiedDiff,
};
use crate::project_folder::domain::search::{ContentEnd, ContentFile, FileMatches};
use crate::project_folder::domain::syntax::{SyntaxColors, SyntaxRequest};
use crate::project_folder::domain::{
    Directory, FileContent, FileStamp, FolderInfo, FolderKind, FolderSize, RecentFiles,
};

impl Folders for AgentFolders {
    fn resolve(&self, candidate: &Path) -> anyhow::Result<FolderInfo> {
        let candidate = candidate.to_path_buf();
        self.call(Request::Resolve { candidate }, &nothing)
    }

    fn repositories_inside(&self, folder: &FolderInfo) -> anyhow::Result<Vec<FolderInfo>> {
        let folder = folder.clone();
        self.call(Request::RepositoriesInside { folder }, &nothing)
    }

    fn folder_kind(&self, info: &FolderInfo) -> anyhow::Result<FolderKind> {
        let repository = info.clone();
        self.call(Request::FolderKind { repository }, &nothing)
    }

    fn snapshot(&self, info: &FolderInfo) -> anyhow::Result<RepositorySnapshot> {
        let repository = info.clone();
        self.call(Request::Snapshot { repository }, &nothing)
    }

    fn summary(&self, info: &FolderInfo) -> anyhow::Result<RepositorySummary> {
        let repository = info.clone();
        self.call(Request::Summary { repository }, &nothing)
    }

    fn file_diff(
        &self,
        info: &FolderInfo,
        request: &FileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff> {
        let (repository, request) = (info.clone(), request.clone());
        self.call(
            Request::FileDiff {
                repository,
                request,
            },
            &nothing,
        )
    }

    fn changes_ignoring_whitespace(
        &self,
        info: &FolderInfo,
    ) -> anyhow::Result<ChangesIgnoringWhitespace> {
        let repository = info.clone();
        self.call(Request::ChangesIgnoringWhitespace { repository }, &nothing)
    }

    fn recent_commits(&self, info: &FolderInfo, skip: usize) -> anyhow::Result<RecentCommits> {
        let repository = info.clone();
        self.call(Request::RecentCommits { repository, skip }, &nothing)
    }

    fn branches(&self, info: &FolderInfo) -> anyhow::Result<Vec<Branch>> {
        let repository = info.clone();
        self.call(Request::Branches { repository }, &nothing)
    }

    fn switch_branch(&self, info: &FolderInfo, request: &BranchSwitch) -> anyhow::Result<()> {
        let (repository, request) = (info.clone(), request.clone());
        self.call(
            Request::SwitchBranch {
                repository,
                request,
            },
            &nothing,
        )
    }

    fn commit_activity(&self, info: &FolderInfo, since: i64) -> anyhow::Result<CommitActivity> {
        let repository = info.clone();
        self.call(Request::CommitActivity { repository, since }, &nothing)
    }

    fn commit_files(
        &self,
        info: &FolderInfo,
        commit: &CommitRequest,
    ) -> anyhow::Result<CommitFiles> {
        let (repository, commit) = (info.clone(), commit.clone());
        self.call(Request::CommitFiles { repository, commit }, &nothing)
    }

    fn commit_file_diff(
        &self,
        info: &FolderInfo,
        request: &CommitFileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff> {
        let (repository, request) = (info.clone(), request.clone());
        self.call(
            Request::CommitFileDiff {
                repository,
                request,
            },
            &nothing,
        )
    }

    fn directory(
        &self,
        info: &FolderInfo,
        path: &str,
        deleted: &[String],
    ) -> anyhow::Result<Directory> {
        let (repository, path, deleted) = (info.clone(), path.to_string(), deleted.to_vec());
        self.call(
            Request::Directory {
                repository,
                path,
                deleted,
            },
            &nothing,
        )
    }

    fn recent_files(&self, info: &FolderInfo) -> anyhow::Result<RecentFiles> {
        let repository = info.clone();
        self.call(Request::RecentFiles { repository }, &nothing)
    }

    fn folder_size(&self, info: &FolderInfo) -> anyhow::Result<FolderSize> {
        let repository = info.clone();
        self.call(Request::FolderSize { repository }, &nothing)
    }

    fn file_content(&self, info: &FolderInfo, path: &str) -> anyhow::Result<FileContent> {
        let (repository, path) = (info.clone(), path.to_string());
        self.call(Request::FileContent { repository, path }, &nothing)
    }

    fn file_stamp(&self, info: &FolderInfo, path: &str) -> anyhow::Result<FileStamp> {
        let (repository, path) = (info.clone(), path.to_string());
        self.call(Request::FileStamp { repository, path }, &nothing)
    }

    fn tree_holds_now(&self, info: &FolderInfo, path: &str) -> anyhow::Result<bool> {
        let (repository, path) = (info.clone(), path.to_string());
        self.call(Request::TreeHoldsNow { repository, path }, &nothing)
    }

    fn image(&self, info: &FolderInfo, path: &str, blob: Option<&str>) -> anyhow::Result<Vec<u8>> {
        let (repository, path) = (info.clone(), path.to_string());
        let blob = blob.map(str::to_string);
        self.call_bytes(Request::Image {
            repository,
            path,
            blob,
        })
    }

    fn blob_size(&self, info: &FolderInfo, blob: &str) -> anyhow::Result<u64> {
        let (repository, blob) = (info.clone(), blob.to_string());
        self.call(Request::BlobSize { repository, blob }, &nothing)
    }

    fn markdown_preview(
        &self,
        info: &FolderInfo,
        path: &str,
    ) -> anyhow::Result<Option<MarkdownDocument>> {
        let (repository, path) = (info.clone(), path.to_string());
        self.call(Request::MarkdownPreview { repository, path }, &nothing)
    }

    fn syntax_colors(
        &self,
        info: &FolderInfo,
        request: &SyntaxRequest,
    ) -> anyhow::Result<SyntaxColors> {
        let (repository, request) = (info.clone(), request.clone());
        self.call(
            Request::SyntaxColors {
                repository,
                request,
            },
            &nothing,
        )
    }

    fn search_files(&self, info: &FolderInfo, query: &str) -> Option<FileMatches> {
        let (repository, query) = (info.clone(), query.to_string());
        self.call::<Option<FileMatches>>(Request::SearchFiles { repository, query }, &nothing)
            .inspect_err(
                |error| tracing::debug!(error = %format!("{error:#}"), "no files to search"),
            )
            .ok()
            .flatten()
    }

    fn search_contents(
        &self,
        info: &FolderInfo,
        query: &str,
        send: &(dyn Fn(Vec<ContentFile>) + Sync),
    ) -> anyhow::Result<ContentEnd> {
        let (repository, query) = (info.clone(), query.to_string());
        self.call(Request::SearchContents { repository, query }, &send)
    }

    fn stop_content_search(&self) {
        self.tell(Request::StopContentSearch);
    }

    fn retain(&self, roots: &[String]) {
        let roots = roots.to_vec();
        self.tell(Request::Retain { roots });
    }

    fn watch(&self, repository: Option<&FolderInfo>, on_change: OnChange) {
        self.tell_watch(repository, on_change);
    }

    fn set_visible(&self, visible: bool) -> Option<String> {
        self.tell_visible(visible);
        None
    }
}
