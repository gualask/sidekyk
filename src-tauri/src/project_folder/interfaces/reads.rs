//! The commands on the projects' folders, each named by its id: a repository under review, or
//! a folder without git.

use crate::project_folder::interfaces::reading::reading;
use sidekyk_core::project_folder::application::ports::Start;
use sidekyk_core::project_folder::domain::preview::MarkdownDocument;
use sidekyk_core::project_folder::domain::repository::{
    Branch, BranchSwitch, ChangesIgnoringWhitespace, CommitActivity, CommitFileDiffRequest,
    CommitFiles, CommitRequest, FileDiffRequest, RecentCommits, RepositorySnapshot,
    RepositorySummary, UnifiedDiff,
};
use sidekyk_core::project_folder::domain::syntax::{SyntaxColors, SyntaxRequest};
use sidekyk_core::project_folder::domain::{
    checked_path, Directory, FileContent, FileStamp, FolderKind, FolderSize, RecentFiles,
};
use sidekyk_core::shared::error::AppError;

#[tauri::command]
/// Whether a folder of a project is a repository or a folder without git. No git runs, so the
/// rows ask it at once; `start` starts a stopped WSL distro that holds it: the project's Start
/// button, and nothing else, asks for that.
pub(crate) async fn get_folder_kind(
    app: tauri::AppHandle,
    folder_id: String,
    start: bool,
) -> Result<FolderKind, AppError> {
    reading("get_folder_kind", app, move |reads| {
        reads.folder_kind(&folder_id, if start { Start::May } else { Start::Never })
    })
    .await
}

#[tauri::command]
/// A project's changed files, area by area, and its summary.
pub(crate) async fn get_repository_snapshot(
    app: tauri::AppHandle,
    folder_id: String,
) -> Result<RepositorySnapshot, AppError> {
    reading("get_repository_snapshot", app, move |reads| {
        reads.snapshot(&folder_id)
    })
    .await
}

#[tauri::command]
/// A project at a glance: branch, changed paths and line totals, without reading new files.
pub(crate) async fn get_repository_summary(
    app: tauri::AppHandle,
    folder_id: String,
) -> Result<RepositorySummary, AppError> {
    reading("get_repository_summary", app, move |reads| {
        reads.summary(&folder_id)
    })
    .await
}

#[tauri::command]
/// The unified diff of one changed file of a project, in one area.
pub(crate) async fn get_file_diff(
    app: tauri::AppHandle,
    folder_id: String,
    request: FileDiffRequest,
) -> Result<UnifiedDiff, AppError> {
    reading("get_file_diff", app, move |reads| {
        reads.file_diff(&folder_id, &request)
    })
    .await
}

#[tauri::command]
/// A project's staged and unstaged changes with whitespace ignored, when the user asks how much
/// of them is formatting.
pub(crate) async fn get_changes_ignoring_whitespace(
    app: tauri::AppHandle,
    folder_id: String,
) -> Result<ChangesIgnoringWhitespace, AppError> {
    reading("get_changes_ignoring_whitespace", app, move |reads| {
        reads.changes_ignoring_whitespace(&folder_id)
    })
    .await
}

#[tauri::command]
/// A page of a project's graph: the commits of HEAD and of its upstream, after the first `skip`.
pub(crate) async fn get_recent_commits(
    app: tauri::AppHandle,
    folder_id: String,
    skip: usize,
) -> Result<RecentCommits, AppError> {
    reading("get_recent_commits", app, move |reads| {
        reads.recent_commits(&folder_id, skip)
    })
    .await
}

#[tauri::command]
/// The branches of a project's repository to switch to, as its picker lists them.
pub(crate) async fn get_branches(
    app: tauri::AppHandle,
    folder_id: String,
) -> Result<Vec<Branch>, AppError> {
    reading("get_branches", app, move |reads| reads.branches(&folder_id)).await
}

#[tauri::command]
/// Switches a project's repository to a branch, as the user picked it: the one write.
pub(crate) async fn switch_branch(
    app: tauri::AppHandle,
    folder_id: String,
    request: BranchSwitch,
) -> Result<(), AppError> {
    reading("switch_branch", app, move |reads| {
        reads.switch_branch(&folder_id, &request)
    })
    .await
}

#[tauri::command]
/// The lines each commit of the branch on screen in a project changed since `since` (Unix
/// seconds), newest first.
pub(crate) async fn get_commit_activity(
    app: tauri::AppHandle,
    folder_id: String,
    since: i64,
) -> Result<CommitActivity, AppError> {
    reading("get_commit_activity", app, move |reads| {
        reads.commit_activity(&folder_id, since)
    })
    .await
}

#[tauri::command]
/// The files one commit of a project changed, against its parent.
pub(crate) async fn get_commit_files(
    app: tauri::AppHandle,
    folder_id: String,
    commit: CommitRequest,
) -> Result<CommitFiles, AppError> {
    reading("get_commit_files", app, move |reads| {
        reads.commit_files(&folder_id, &commit)
    })
    .await
}

#[tauri::command]
/// The unified diff of one file of a commit of a project.
pub(crate) async fn get_commit_file_diff(
    app: tauri::AppHandle,
    folder_id: String,
    request: CommitFileDiffRequest,
) -> Result<UnifiedDiff, AppError> {
    reading("get_commit_file_diff", app, move |reads| {
        reads.commit_file_diff(&folder_id, &request)
    })
    .await
}

#[tauri::command]
/// What a folder of a project holds, for the Files panel's tree; `""` is the root. The files
/// deleted below it that the list of changes shows (`deleted`) are laid in.
pub(crate) async fn get_directory(
    app: tauri::AppHandle,
    folder_id: String,
    path: String,
    deleted: Vec<String>,
) -> Result<Directory, AppError> {
    reading("get_directory", app, move |reads| {
        for file in &deleted {
            checked_path(file)?;
        }
        reads.directory(&folder_id, &path, &deleted)
    })
    .await
}

#[tauri::command]
/// The files of a project's tree by their last change, newest first: the Files panel's Recent.
pub(crate) async fn get_recent_files(
    app: tauri::AppHandle,
    folder_id: String,
) -> Result<RecentFiles, AppError> {
    reading("get_recent_files", app, move |reads| {
        reads.recent_files(&folder_id)
    })
    .await
}

#[tauri::command]
/// The room a project's folder takes on disk, every file under it whatever ignore rules say: the
/// top bar's size, summed only when asked, never on a change.
pub(crate) async fn get_folder_size(
    app: tauri::AppHandle,
    folder_id: String,
) -> Result<FolderSize, AppError> {
    reading("get_folder_size", app, move |reads| {
        reads.folder_size(&folder_id)
    })
    .await
}

#[tauri::command]
/// One file of a project's tree, as the viewer shows it.
pub(crate) async fn get_file_content(
    app: tauri::AppHandle,
    folder_id: String,
    path: String,
) -> Result<FileContent, AppError> {
    reading("get_file_content", app, move |reads| {
        reads.file_content(&folder_id, &path)
    })
    .await
}

#[tauri::command]
/// The size and last change of a file of a project's tree: an image's URL carries it.
pub(crate) async fn get_file_stamp(
    app: tauri::AppHandle,
    folder_id: String,
    path: String,
) -> Result<FileStamp, AppError> {
    reading("get_file_stamp", app, move |reads| {
        reads.file_stamp(&folder_id, &path)
    })
    .await
}

#[tauri::command]
/// The size of a git object, a side of an image's diff.
pub(crate) async fn get_blob_size(
    app: tauri::AppHandle,
    folder_id: String,
    blob: String,
) -> Result<u64, AppError> {
    reading("get_blob_size", app, move |reads| {
        reads.blob_size(&folder_id, &blob)
    })
    .await
}

#[tauri::command]
/// A Markdown file of a project's tree as its preview shows it; none when it is not text.
pub(crate) async fn get_markdown_preview(
    app: tauri::AppHandle,
    folder_id: String,
    path: String,
) -> Result<Option<MarkdownDocument>, AppError> {
    reading("get_markdown_preview", app, move |reads| {
        reads.markdown_preview(&folder_id, &path)
    })
    .await
}

#[tauri::command]
/// The syntax colors of some lines of one version of a file of a project.
pub(crate) async fn get_syntax_colors(
    app: tauri::AppHandle,
    folder_id: String,
    request: SyntaxRequest,
) -> Result<SyntaxColors, AppError> {
    reading("get_syntax_colors", app, move |reads| {
        reads.syntax_colors(&folder_id, &request)
    })
    .await
}
