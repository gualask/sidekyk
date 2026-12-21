//! A folder's wire contracts, with or without git, shared with the frontend
//! (`src/modules/project-folder/domain/project-folder.types.ts`).

use serde::{Deserialize, Serialize};

pub const FOLDER_CHANGED_EVENT: &str = "folder-changed";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderInfo {
    pub root: String,
    pub name: String,
}

/// Files or refs of the repository watched changed on disk, in a way that shows: what reads the
/// repository tells the app, which tells the frontend (`FolderChangedEvent`).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskChange {
    /// The repository's root on the machine that holds it.
    pub root: String,
    /// The index, HEAD or refs changed too: the recent commits may have, and only then are they
    /// read again.
    pub git_dir: bool,
    /// The working tree's files or folders that changed, relative to the root with `/`, so an
    /// open file or diff no change touched is not read again; `None` when any may have (too
    /// many, git could not tell which are ignored, or a name is not UTF-8).
    pub paths: Option<Vec<String>>,
    /// A `.git` came or went at the root: the folder is now the other kind, and what was read of
    /// it is dropped rather than read again.
    pub kind_changed: bool,
    /// Only paths the rules hide changed, those the Files panel shows: in an ignored folder it
    /// read, or an ignored file in a folder that shows. Only what lists or shows them is read
    /// again; git's status leaves them out.
    pub ignored: bool,
}

impl DiskChange {
    /// Anything may have changed, git's files included: what the app shows is read again.
    pub fn anything(root: String) -> Self {
        Self {
            root,
            git_dir: true,
            paths: None,
            kind_changed: false,
            ignored: false,
        }
    }

    /// The folder at `root` became a repository, or stopped being one.
    pub fn kind(root: String) -> Self {
        Self {
            kind_changed: true,
            ..Self::anything(root)
        }
    }
}

/// Emitted when files or refs of the folder on screen changed on disk. The frontend refetches
/// what it shows of that folder.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderChangedEvent {
    /// 6 tells a change to ignored paths only; 5 names the folder by its id; 4: with a change of
    /// kind; 3 brought the paths that changed; 2 named the project by its id, 1 by its root.
    pub version: u8,
    pub folder_id: String,
    /// As in `DiskChange`.
    pub git_dir: bool,
    /// As in `DiskChange`.
    pub paths: Option<Vec<String>>,
    /// As in `DiskChange`.
    pub kind_changed: bool,
    /// As in `DiskChange`.
    pub ignored: bool,
}

impl FolderChangedEvent {
    pub fn new(folder_id: &str, change: DiskChange) -> Self {
        Self {
            version: 6,
            folder_id: folder_id.to_string(),
            git_dir: change.git_dir,
            paths: change.paths,
            kind_changed: change.kind_changed,
            ignored: change.ignored,
        }
    }
}

/// One entry of a folder in the Files panel's tree.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeEntry {
    /// The name shown: a folder holding only one folder shares its entry with it, so a folder's
    /// name may be several ("modules/changes").
    pub name: String,
    /// From the root, with `/` between names; for a shared entry, the deepest folder's.
    pub path: String,
    pub folder: bool,
    /// Hidden by the rules (git's, or without git `.gitignore` and `.ignore`): shown dimmed, as in
    /// VS Code. What an ignored folder holds is ignored too.
    pub ignored: bool,
}

impl TreeEntry {
    /// An entry the rules hide.
    pub fn ignored(name: String, path: String, folder: bool) -> Self {
        Self {
            name,
            path,
            folder,
            ignored: true,
        }
    }
}

/// What a folder holds, folders first, each in the order of VS Code's explorer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Directory {
    pub entries: Vec<TreeEntry>,
    /// Entries past the most a folder lists.
    pub more: u32,
    /// The repository has more files than the tree shows (`MAX_TREE_PATHS`).
    pub truncated: bool,
}

/// One file of the tree and its last change.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFile {
    pub path: String,
    /// Milliseconds since the Unix epoch.
    pub modified: i64,
}

/// The files of a project's tree by their last change, newest first: the Files panel's Recent.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFiles {
    pub files: Vec<RecentFile>,
    /// Older files past the most the list holds.
    pub more: u32,
    /// The project has more files than the tree holds (`MAX_TREE_PATHS`).
    pub truncated: bool,
}

/// The room a project's folder takes on disk, as the top bar shows it (`load_folder_size`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderSize {
    /// The sizes of its files summed.
    pub bytes: u64,
    /// The folders read.
    pub folders: u32,
    /// The entries that could not be read, left out of the sum.
    pub unreadable: u32,
    /// Why the walk stopped before the end; `None` when it read everything.
    pub cut: Option<SizeCut>,
    /// How long the walk took.
    pub millis: u64,
}

/// Why a walk summing a folder's size stopped before the end.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SizeCut {
    /// It took the longest a walk may take.
    TimeLimit,
    /// It read the most folders a walk may read.
    FolderLimit,
    /// Its folder left the screen, or another walk started.
    Cancelled,
}

/// A file's size and last change, for the viewer to show an image again once it changed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStamp {
    pub size: u64,
    /// Milliseconds since the Unix epoch.
    pub modified: i64,
}

/// A file as the Files panel shows it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FileContent {
    Text {
        text: String,
        /// Larger than `MAX_FILE_BYTES`: cut at its last whole line.
        truncated: bool,
    },
    Binary,
    /// A symbolic link, not followed: where it points, as git stores it.
    Link {
        target: String,
    },
    /// A folder git lists as one entry: a submodule.
    Folder,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folder_changed_event_is_versioned() {
        assert_eq!(
            serde_json::to_value(FolderChangedEvent::new(
                "/r",
                DiskChange::anything("/r".into())
            ))
            .unwrap(),
            serde_json::json!({
                "version": 6,
                "folderId": "/r",
                "gitDir": true,
                "paths": null,
                "kindChanged": false,
                "ignored": false
            })
        );
        let change = DiskChange {
            root: "/r".into(),
            git_dir: false,
            paths: Some(vec!["node_modules/a/index.js".into()]),
            kind_changed: false,
            ignored: true,
        };
        assert_eq!(
            serde_json::to_value(FolderChangedEvent::new("p", change)).unwrap(),
            serde_json::json!({
                "version": 6,
                "folderId": "p",
                "gitDir": false,
                "paths": ["node_modules/a/index.js"],
                "kindChanged": false,
                "ignored": true
            })
        );
        assert_eq!(
            serde_json::to_value(FolderChangedEvent::new("p", DiskChange::kind("/r".into())))
                .unwrap()["kindChanged"],
            true
        );
    }

    #[test]
    fn the_tree_and_its_files_serialize_with_the_frontend_field_names() {
        let directory = Directory {
            entries: vec![
                TreeEntry {
                    name: "modules/changes".into(),
                    path: "src/modules/changes".into(),
                    folder: true,
                    ignored: false,
                },
                TreeEntry::ignored("dist".into(), "src/dist".into(), true),
            ],
            more: 2,
            truncated: false,
        };
        assert_eq!(
            serde_json::to_value(directory).unwrap(),
            serde_json::json!({
                "entries": [
                    { "name": "modules/changes", "path": "src/modules/changes", "folder": true, "ignored": false },
                    { "name": "dist", "path": "src/dist", "folder": true, "ignored": true }
                ],
                "more": 2,
                "truncated": false
            })
        );
        let cases = [
            (
                FileContent::Text {
                    text: "a\n".into(),
                    truncated: true,
                },
                serde_json::json!({ "kind": "text", "text": "a\n", "truncated": true }),
            ),
            (FileContent::Binary, serde_json::json!({ "kind": "binary" })),
            (
                FileContent::Link {
                    target: "../x".into(),
                },
                serde_json::json!({ "kind": "link", "target": "../x" }),
            ),
            (FileContent::Folder, serde_json::json!({ "kind": "folder" })),
        ];
        for (content, json) in cases {
            assert_eq!(serde_json::to_value(content).unwrap(), json);
        }
        let size = FolderSize {
            bytes: 7_730_941_132,
            folders: 50_000,
            unreadable: 2,
            cut: Some(SizeCut::FolderLimit),
            millis: 4_210,
        };
        assert_eq!(
            serde_json::to_value(size).unwrap(),
            serde_json::json!({
                "bytes": 7_730_941_132_u64,
                "folders": 50_000,
                "unreadable": 2,
                "cut": "folderLimit",
                "millis": 4_210
            })
        );
        let read_whole = FolderSize { cut: None, ..size };
        assert_eq!(
            serde_json::to_value(read_whole).unwrap()["cut"],
            serde_json::Value::Null
        );
        let recent = RecentFiles {
            files: vec![RecentFile {
                path: "out/report.md".into(),
                modified: 1_793_000_000_000,
            }],
            more: 3,
            truncated: true,
        };
        assert_eq!(
            serde_json::to_value(recent).unwrap(),
            serde_json::json!({
                "files": [{ "path": "out/report.md", "modified": 1_793_000_000_000_i64 }],
                "more": 3,
                "truncated": true
            })
        );
    }
}
