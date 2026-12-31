//! What the app reads its projects' folders through, and switches a repository's branch with:
//! this machine's (`LocalFolders`) or a helper's, on another machine
//! (`project_folder::infrastructure::helper`). Every method maps onto one request.

use std::path::Path;
use std::sync::Arc;

use crate::project_folder::domain::preview::MarkdownDocument;
use crate::project_folder::domain::repository::{
    Branch, BranchSwitch, ChangesIgnoringWhitespace, CommitActivity, CommitFileDiffRequest,
    CommitFiles, CommitRequest, FileDiffRequest, RecentCommits, RepositorySnapshot,
    RepositorySummary, UnifiedDiff,
};
use crate::project_folder::domain::search::{ContentEnd, ContentFile, FileMatches};
use crate::project_folder::domain::syntax::{SyntaxColors, SyntaxRequest};
use crate::project_folder::domain::{
    Directory, DiskChange, FileContent, FileStamp, FolderInfo, FolderKind, FolderSize, RecentFiles,
};

/// What gets each change of the folder watched that shows.
pub type OnChange = Box<dyn Fn(DiskChange) + Send + Sync>;

/// An `OnChange` kept, for each watcher or helper that takes the place of another.
pub(crate) type SharedOnChange = Arc<dyn Fn(DiskChange) + Send + Sync>;

/// A search in contents' turn: a newer one stops it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ContentRun(pub(super) u64);

/// A watch's turn, taken as it is asked: one asked earlier never replaces a later one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WatchTurn(pub(super) u64);

pub trait Folders: Send + Sync {
    /// The folder a project takes for `candidate`: the repository that holds it, else itself
    /// (`domain::resolve_folder`).
    fn resolve(&self, candidate: &Path) -> anyhow::Result<FolderInfo>;

    /// The repositories right inside a folder without git, by name
    /// (`domain::repositories_inside`): none for a repository.
    fn repositories_inside(&self, folder: &FolderInfo) -> anyhow::Result<Vec<FolderInfo>>;

    /// Whether a project's folder is a repository or a folder without git, without git. Also
    /// watches the folder on screen again when its watch is missing (`watch`), without waiting:
    /// the user asks for a kind again once the folder is back or git installed.
    fn folder_kind(&self, info: &FolderInfo) -> anyhow::Result<FolderKind>;

    /// A repository's snapshot, sharing the one in flight.
    fn snapshot(&self, info: &FolderInfo) -> anyhow::Result<RepositorySnapshot>;

    /// A repository's summary, sharing the one in flight.
    fn summary(&self, info: &FolderInfo) -> anyhow::Result<RepositorySummary>;

    fn file_diff(
        &self,
        info: &FolderInfo,
        request: &FileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff>;

    /// The staged and unstaged changes with whitespace ignored, read only when asked.
    fn changes_ignoring_whitespace(
        &self,
        info: &FolderInfo,
    ) -> anyhow::Result<ChangesIgnoringWhitespace>;

    /// A page of the graph's commits, after the first `skip`.
    fn recent_commits(&self, info: &FolderInfo, skip: usize) -> anyhow::Result<RecentCommits>;

    /// The branches to switch to (`repository::load_branches`).
    fn branches(&self, info: &FolderInfo) -> anyhow::Result<Vec<Branch>>;

    /// The one write: the branch switch the user asks for (`repository::switch_branch`).
    fn switch_branch(&self, info: &FolderInfo, request: &BranchSwitch) -> anyhow::Result<()>;

    fn commit_activity(&self, info: &FolderInfo, since: i64) -> anyhow::Result<CommitActivity>;

    fn commit_files(
        &self,
        info: &FolderInfo,
        commit: &CommitRequest,
    ) -> anyhow::Result<CommitFiles>;

    fn commit_file_diff(
        &self,
        info: &FolderInfo,
        request: &CommitFileDiffRequest,
    ) -> anyhow::Result<UnifiedDiff>;

    /// What a folder of a project's folder holds, from its files in memory; `""` is the root. The
    /// files deleted below it that the list of changes shows (`deleted`) are laid in.
    fn directory(
        &self,
        info: &FolderInfo,
        path: &str,
        deleted: &[String],
    ) -> anyhow::Result<Directory>;

    /// The files of a project's tree by their last change on disk, newest first.
    fn recent_files(&self, info: &FolderInfo) -> anyhow::Result<RecentFiles>;

    /// The room a project's folder takes on disk, every file under it whatever ignore rules say
    /// (`domain::load_folder_size`). Stops once the folder leaves the screen or another size is
    /// asked for, with `SizeCut::Cancelled`.
    fn folder_size(&self, info: &FolderInfo) -> anyhow::Result<FolderSize>;

    /// One file of a project's tree. Only a file of the tree is read, so never one hidden.
    fn file_content(&self, info: &FolderInfo, path: &str) -> anyhow::Result<FileContent>;

    /// The size and last change of a file of a project's tree.
    fn file_stamp(&self, info: &FolderInfo, path: &str) -> anyhow::Result<FileStamp>;

    /// Whether a folder's tree holds `path` now, the tree read again and not kept: for a folder
    /// not on screen, which no watcher keeps a cached tree of fresh.
    fn tree_holds_now(&self, info: &FolderInfo, path: &str) -> anyhow::Result<bool>;

    /// An image's bytes whole (at most `MAX_IMAGE_BYTES`), for the viewer and the Markdown preview
    /// to show: the file of a project's tree at `path`, or the object `blob` (a side of the
    /// image's diff) when given, `path` then telling its type.
    fn image(&self, info: &FolderInfo, path: &str, blob: Option<&str>) -> anyhow::Result<Vec<u8>>;

    /// The size of the object `blob`, a side of an image's diff.
    fn blob_size(&self, info: &FolderInfo, blob: &str) -> anyhow::Result<u64>;

    /// A Markdown file of a project's tree as its preview's tree, its links and images resolved
    /// against the tree; none when it is not text (binary, a link, a submodule).
    fn markdown_preview(
        &self,
        info: &FolderInfo,
        path: &str,
    ) -> anyhow::Result<Option<MarkdownDocument>>;

    /// The syntax colors of some lines of one version of a file.
    fn syntax_colors(
        &self,
        info: &FolderInfo,
        request: &SyntaxRequest,
    ) -> anyhow::Result<SyntaxColors>;

    /// The palette's matches among a project's files: its tree (read if not yet), and how its last
    /// snapshot found them changed; none when they cannot be listed.
    fn search_files(&self, info: &FolderInfo, query: &str) -> Option<FileMatches>;

    /// The lines of a project's files where `query` is, sent to `send` as they are found. A
    /// newer search, or `stop_content_search`, stops this one. When the text grew from the last
    /// complete search's, in the same files and with nothing changed since, only the files it
    /// found are read.
    fn search_contents(
        &self,
        info: &FolderInfo,
        query: &str,
        send: &(dyn Fn(Vec<ContentFile>) + Sync),
    ) -> anyhow::Result<ContentEnd>;

    /// Stops the search in contents going on, if any: the palette closed. Does not wait.
    fn stop_content_search(&self);

    /// Forgets every folder but `roots`, the ones the caller still reads.
    fn retain(&self, roots: &[String]);

    /// Watches the project's folder on screen, unless it is the one watched already, and stops
    /// watching the previous one; `None` watches nothing. `on_change` gets each change that
    /// shows, a change of kind included; for the folder watched already, the first `on_change`
    /// stays. Two watches in a row end on the last asked, whichever runs first. A folder that
    /// cannot be watched (missing, no git there) is tried again as the window shows
    /// (`set_visible`) and as a kind reads (`folder_kind`).
    fn watch(&self, folder: Option<&FolderInfo>, on_change: OnChange);

    /// Records whether the window shows. A change of the folder on screen seen meanwhile is
    /// told when it shows again: returned, or sent to `watch`'s `on_change` by an implementation
    /// that does not wait (the helper's).
    fn set_visible(&self, visible: bool) -> Option<String>;
}
