//! The helper's side: reads the app's requests and answers each, sending up what the watcher
//! sees. What is quick and depends on the order of arrival is answered as it comes; anything else
//! on a thread of its own, a watch and a search in contents with the turn they took on arrival, so
//! the last one asked for wins. Ends when the app closes the stream. What it writes goes through
//! `output`.

mod output;

use std::io::{BufReader, Read, Write};
use std::sync::{Arc, Mutex};

use crate::project_folder::application::reader::{Folders, LocalFolders};
use crate::project_folder::domain::{DiskChange, FolderInfo};
use crate::project_folder::infrastructure::helper::protocol::{
    read_frame, Message, Request, RequestFrame,
};
use crate::project_folder::infrastructure::wslpath::linux_path;
use output::{guarded, reply, reply_image, send_message, value, Output, Reply};

pub fn serve(
    folders: Arc<LocalFolders>,
    input: impl Read,
    output: impl Write + Send + 'static,
) -> anyhow::Result<()> {
    let output: Output = Arc::new(Mutex::new(Box::new(output)));
    let mut input = BufReader::new(input);
    while let Some(RequestFrame { id, request }) = read_frame(&mut input)? {
        tracing::debug!(id, request = request_name(&request), "request");
        answer(&folders, &output, id, request);
    }
    Ok(())
}

/// What a thread of its own answers a request with, given the folders.
type Work = Box<dyn FnOnce(&LocalFolders) -> Reply + Send>;

/// Answers request `id`: what is quick and depends on the order of arrival at once, the rest on
/// a thread of its own.
fn answer(folders: &Arc<LocalFolders>, output: &Output, id: u64, request: Request) {
    let on_thread = |work: Work| reply_on_thread(folders, output, id, work);
    match request {
        Request::StopContentSearch => {
            folders.stop_content_search();
            reply(output, id, value(()));
        }
        Request::Ping => reply(output, id, value(())),
        // the app does not wait: a change missed while hidden comes up as one
        Request::SetVisible { visible } => {
            set_visible(folders, output, visible);
            reply(output, id, value(()));
        }
        Request::Retain { roots } => {
            folders.retain(&roots);
            reply(output, id, value(()));
        }
        Request::Watch { folder } => watch(folders, output, id, folder),
        Request::SearchContents { folder, query } => {
            search_contents(folders, output, id, folder, query);
        }
        Request::Resolve { candidate } => {
            on_thread(Box::new(move |r| value(r.resolve(&candidate)?)));
        }
        Request::RepositoriesInside { folder } => {
            on_thread(Box::new(move |r| value(r.repositories_inside(&folder)?)));
        }
        Request::FolderKind { folder } => {
            on_thread(Box::new(move |r| value(r.folder_kind(&folder)?)));
        }
        Request::Snapshot { folder } => {
            on_thread(Box::new(move |r| value(r.snapshot(&folder)?)));
        }
        Request::Summary { folder } => {
            on_thread(Box::new(move |r| value(r.summary(&folder)?)));
        }
        Request::FileDiff { folder, request } => {
            on_thread(Box::new(move |r| value(r.file_diff(&folder, &request)?)))
        }
        Request::ChangesIgnoringWhitespace { folder } => {
            on_thread(Box::new(move |r| {
                value(r.changes_ignoring_whitespace(&folder)?)
            }));
        }
        Request::RecentCommits { folder, skip } => {
            on_thread(Box::new(move |r| value(r.recent_commits(&folder, skip)?)));
        }
        Request::Branches { folder } => {
            on_thread(Box::new(move |r| value(r.branches(&folder)?)));
        }
        Request::SwitchBranch { folder, request } => on_thread(Box::new(move |r| {
            value(r.switch_branch(&folder, &request)?)
        })),
        Request::CommitActivity { folder, since } => {
            on_thread(Box::new(move |r| value(r.commit_activity(&folder, since)?)));
        }
        Request::CommitFiles { folder, commit } => {
            on_thread(Box::new(move |r| value(r.commit_files(&folder, &commit)?)));
        }
        Request::CommitFileDiff { folder, request } => on_thread(Box::new(move |r| {
            value(r.commit_file_diff(&folder, &request)?)
        })),
        Request::Directory {
            folder,
            path,
            deleted,
        } => on_thread(Box::new(move |r| {
            value(r.directory(&folder, &path, &deleted)?)
        })),
        Request::RecentFiles { folder } => {
            on_thread(Box::new(move |r| value(r.recent_files(&folder)?)));
        }
        Request::FolderSize { folder } => {
            on_thread(Box::new(move |r| value(r.folder_size(&folder)?)));
        }
        Request::FileContent { folder, path } => {
            on_thread(Box::new(move |r| value(r.file_content(&folder, &path)?)));
        }
        Request::FileStamp { folder, path } => {
            on_thread(Box::new(move |r| value(r.file_stamp(&folder, &path)?)));
        }
        Request::TreeHoldsNow { folder, path } => {
            on_thread(Box::new(move |r| value(r.tree_holds_now(&folder, &path)?)));
        }
        Request::Image { folder, path, blob } => image(folders, output, id, folder, path, blob),
        Request::BlobSize { folder, blob } => {
            on_thread(Box::new(move |r| value(r.blob_size(&folder, &blob)?)));
        }
        Request::MarkdownPreview { folder, path } => {
            on_thread(Box::new(move |r| {
                value(r.markdown_preview(&folder, &path)?)
            }));
        }
        Request::SyntaxColors { folder, request } => on_thread(Box::new(move |r| {
            value(r.syntax_colors(&folder, &request)?)
        })),
        Request::SearchFiles { folder, query } => {
            on_thread(Box::new(move |r| value(r.search_files(&folder, &query))));
        }
        Request::LinuxPath { windows } => {
            on_thread(Box::new(move |_| value(linux_path(&windows)?)));
        }
    }
}

/// `work`'s reply to request `id`, on a thread of its own.
fn reply_on_thread(folders: &Arc<LocalFolders>, output: &Output, id: u64, work: Work) {
    let (folders, output) = (folders.clone(), output.clone());
    std::thread::spawn(move || reply(&output, id, guarded(|| work(&folders))));
}

/// A watch, on a thread of its own: its turn is taken here, so two watches in a row end on the
/// last whichever thread runs first. The changes it sees go up as they come.
fn watch(folders: &Arc<LocalFolders>, output: &Output, id: u64, folder: Option<FolderInfo>) {
    let turn = folders.next_watch();
    let changes = output.clone();
    reply_on_thread(
        folders,
        output,
        id,
        Box::new(move |r| {
            let on_change = Box::new(move |event| send_message(&changes, &Message::Changed(event)));
            r.watch_in_turn(turn, folder.as_ref(), on_change);
            value(())
        }),
    );
}

/// A search in contents, on a thread of its own: its turn is taken here, so a newer search stops
/// it whichever thread runs first. The files it finds go up as they come, before its reply.
fn search_contents(
    folders: &Arc<LocalFolders>,
    output: &Output,
    id: u64,
    folder: FolderInfo,
    query: String,
) {
    let run = folders.next_content_search();
    let contents = output.clone();
    reply_on_thread(
        folders,
        output,
        id,
        Box::new(move |r| {
            let send = |files| send_message(&contents, &Message::Contents { id, files });
            value(r.search_contents_in_turn(run, &folder, &query, &send)?)
        }),
    );
}

/// An image, on a thread of its own, its bytes sent as they are (`reply_image`).
fn image(
    folders: &Arc<LocalFolders>,
    output: &Output,
    id: u64,
    folder: FolderInfo,
    path: String,
    blob: Option<String>,
) {
    let (folders, output) = (folders.clone(), output.clone());
    std::thread::spawn(move || {
        let image = guarded(|| folders.image(&folder, &path, blob.as_deref()));
        reply_image(&output, id, image);
    });
}

/// Tells the watcher whether the window shows: a change it missed while hidden is sent as one.
fn set_visible(folders: &LocalFolders, output: &Output, visible: bool) {
    if let Some(root) = folders.set_visible(visible) {
        let event = DiskChange::anything(root);
        send_message(output, &Message::Changed(event));
    }
}

/// Its name in the log, without what may be long (a path, a query).
fn request_name(request: &Request) -> &'static str {
    match request {
        Request::Resolve { .. } => "resolve",
        Request::RepositoriesInside { .. } => "repositoriesInside",
        Request::FolderKind { .. } => "folderKind",
        Request::Snapshot { .. } => "snapshot",
        Request::Summary { .. } => "summary",
        Request::FileDiff { .. } => "fileDiff",
        Request::ChangesIgnoringWhitespace { .. } => "changesIgnoringWhitespace",
        Request::RecentCommits { .. } => "recentCommits",
        Request::Branches { .. } => "branches",
        Request::SwitchBranch { .. } => "switchBranch",
        Request::CommitActivity { .. } => "commitActivity",
        Request::CommitFiles { .. } => "commitFiles",
        Request::CommitFileDiff { .. } => "commitFileDiff",
        Request::Directory { .. } => "directory",
        Request::RecentFiles { .. } => "recentFiles",
        Request::FolderSize { .. } => "folderSize",
        Request::FileContent { .. } => "fileContent",
        Request::MarkdownPreview { .. } => "markdownPreview",
        Request::FileStamp { .. } => "fileStamp",
        Request::TreeHoldsNow { .. } => "treeHoldsNow",
        Request::Image { .. } => "image",
        Request::BlobSize { .. } => "blobSize",
        Request::SyntaxColors { .. } => "syntaxColors",
        Request::SearchFiles { .. } => "searchFiles",
        Request::SearchContents { .. } => "searchContents",
        Request::StopContentSearch => "stopContentSearch",
        Request::Ping => "ping",
        Request::Retain { .. } => "retain",
        Request::Watch { .. } => "watch",
        Request::SetVisible { .. } => "setVisible",
        Request::LinuxPath { .. } => "linuxPath",
    }
}
