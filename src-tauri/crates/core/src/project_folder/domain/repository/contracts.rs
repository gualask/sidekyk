//! Wire contracts shared with the frontend (`src/modules/project-folder/domain/project-folder.types.ts`).

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchStatus {
    /// Branch name, or `None` when HEAD is detached.
    pub head: Option<String>,
    /// Abbreviated HEAD commit, or `None` before the first commit.
    pub commit: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChangeArea {
    Staged,
    Unstaged,
    Untracked,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ChangeKind {
    Added,
    Modified,
    Deleted,
    Renamed,
    Copied,
    TypeChanged,
    Untracked,
    Conflicted,
}

/// One file in one area. A file with both staged and unstaged edits appears twice.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    pub orig_path: Option<String>,
    pub area: ChangeArea,
    pub kind: ChangeKind,
    /// `None` for binary files and for files that were not counted.
    pub additions: Option<u32>,
    pub deletions: Option<u32>,
    pub binary: bool,
    /// The objects of the diff's sides, for the viewer to show an image's: the left HEAD's for a
    /// staged file, the index's otherwise; the right the index's for a staged file, `None` for
    /// the working tree's. `None` where a side has no file.
    pub old_blob: Option<String>,
    pub new_blob: Option<String>,
}

/// Everything that differs from HEAD, staged or not. `files` counts every changed path, new files
/// included; the lines are those of tracked files, since a summary does not read new files.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeTotals {
    pub files: u32,
    pub additions: u32,
    pub deletions: u32,
}

/// One changed path and its line counts, whatever compares it: a summary against HEAD (whatever
/// the path's areas), or a commit against its parent.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub orig_path: Option<String>,
    pub kind: ChangeKind,
    /// `None` for binary files, and for files whose lines were not read: new files in a summary,
    /// files past a cut list.
    pub additions: Option<u32>,
    pub deletions: Option<u32>,
    pub binary: bool,
    /// The objects of the sides, the parent's and the commit's, for the viewer to show an
    /// image's: `None` where a side has no file.
    pub old_blob: Option<String>,
    pub new_blob: Option<String>,
}

/// A repository at a glance: its row, the breadcrumb. Cheap enough to
/// load for every project on screen (`git status` and one numstat against HEAD).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositorySummary {
    pub branch: BranchStatus,
    pub totals: ChangeTotals,
    /// git listed more changes than are read (`MAX_CHANGED_PATHS`, as VS Code): the count of files
    /// stops there.
    pub truncated: bool,
}

/// Everything the Changes panel shows of a repository. Its summary is the one
/// `get_repository_summary` returns, built from the same git output.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositorySnapshot {
    pub files: Vec<ChangedFile>,
    pub summary: RepositorySummary,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiffRequest {
    pub path: String,
    pub orig_path: Option<String>,
    pub area: ChangeArea,
    /// Every line of the file as context, for the whole-file view; otherwise three, as git's.
    #[serde(default)]
    pub whole_file: bool,
}

/// A unified diff as git prints it, of a changed file or of a file of a commit. The frontend
/// parses it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnifiedDiff {
    pub text: String,
    /// Larger than `MAX_DIFF_BYTES`: cut at its last whole line.
    pub truncated: bool,
}

/// The lines one area of a file adds and removes, as `git diff -w` counts them.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AreaLines {
    pub path: String,
    /// Staged or unstaged: untracked files are new, nothing in them is formatting.
    pub area: ChangeArea,
    pub additions: u32,
    pub deletions: u32,
}

/// The staged and unstaged changes with whitespace and line endings ignored: what is left of
/// each file once its formatting-only lines are taken out. A file whose changes are all
/// formatting is not in `files`, as git leaves it out; nor is a binary file.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangesIgnoringWhitespace {
    pub files: Vec<AreaLines>,
    /// A read was cut: a file missing from `files` may be missing because of it.
    pub truncated: bool,
}

/// One commit of the graph: of HEAD's history or of its upstream's.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    /// The full hash.
    pub sha: String,
    /// Its parents' full hashes, the first one first: none for a root commit, two or more for a
    /// merge. A merge shows what it brought to its first parent, as VS Code does.
    pub parents: Vec<String>,
    pub author: String,
    /// The author date, in seconds since the Unix epoch.
    pub time: i64,
    pub subject: String,
    /// The refs pointing at it the graph names: the branch checked out, its upstream, the tags.
    pub refs: Vec<CommitRef>,
}

/// A ref the graph draws, on the commit it points at.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitRef {
    /// `main`, `origin/main`, `v1.2`; `HEAD` for a detached HEAD.
    pub name: String,
    pub kind: CommitRefKind,
}

/// In the order a commit lists its refs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CommitRefKind {
    /// The branch checked out, or a detached HEAD.
    Head,
    /// The branch HEAD's branch tracks.
    Upstream,
    /// A tag, lightweight or annotated: a release, a mark.
    Tag,
}

/// A page of the graph's commits, children before their parents (`--topo-order`): HEAD's history
/// and its upstream's, as VS Code's graph shows them by default.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentCommits {
    pub commits: Vec<Commit>,
    /// Older commits follow: the next page starts after these.
    pub more: bool,
}

/// A branch to switch to: one of this repository's, or a remote one no local branch tracks.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    /// `main`; a remote one with its remote, `origin/feature`.
    pub name: String,
    pub remote: bool,
    /// HEAD is on it.
    pub current: bool,
}

/// The switch the user asked for: to a local branch, or to a remote one, which makes the local
/// branch that tracks it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchSwitch {
    pub name: String,
    pub remote: bool,
}

/// When a commit was made (Unix seconds), and the lines it added and removed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommittedLines {
    pub time: i64,
    pub additions: u32,
    pub deletions: u32,
}

/// The commits of the branch on screen since a time, newest first, merges left out: how much
/// work went into a project, day by day.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitActivity {
    pub commits: Vec<CommittedLines>,
    /// More commits were made since then than are read.
    pub more: bool,
}

/// A commit, and the parent it is compared with (`Commit::parent`).
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitRequest {
    pub sha: String,
    pub parent: Option<String>,
}

/// The files a commit changed, in git's order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFiles {
    pub files: Vec<FileChange>,
    /// The commit changed more files than are read (`MAX_CHANGED_PATHS`, as a snapshot).
    pub truncated: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFileDiffRequest {
    pub commit: CommitRequest,
    pub path: String,
    pub orig_path: Option<String>,
    /// Every line of the file as context, for the whole-file view; otherwise three, as git's.
    #[serde(default)]
    pub whole_file: bool,
}

/// One version of a file: the two sides of a diff, or the file the Files panel shows. A commit's
/// parent is a commit too.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FileVersion {
    Worktree,
    Index,
    Head,
    Commit { sha: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_serializes_with_the_frontend_field_names() {
        let snapshot = RepositorySnapshot {
            files: vec![ChangedFile {
                path: "b.ts".into(),
                orig_path: Some("a.ts".into()),
                area: ChangeArea::Staged,
                kind: ChangeKind::TypeChanged,
                additions: None,
                deletions: Some(2),
                binary: false,
                old_blob: Some("aa1".into()),
                new_blob: None,
            }],
            summary: RepositorySummary {
                branch: BranchStatus {
                    head: Some("main".into()),
                    commit: Some("abc1234".into()),
                    upstream: Some("origin/main".into()),
                    ahead: 1,
                    behind: 0,
                },
                totals: ChangeTotals {
                    files: 1,
                    additions: 0,
                    deletions: 2,
                },
                truncated: false,
            },
        };

        assert_eq!(
            serde_json::to_value(snapshot).unwrap(),
            serde_json::json!({
                "files": [{
                    "path": "b.ts",
                    "origPath": "a.ts",
                    "area": "staged",
                    "kind": "type-changed",
                    "additions": null,
                    "deletions": 2,
                    "binary": false,
                    "oldBlob": "aa1",
                    "newBlob": null
                }],
                "summary": {
                    "branch": {
                        "head": "main",
                        "commit": "abc1234",
                        "upstream": "origin/main",
                        "ahead": 1,
                        "behind": 0
                    },
                    "totals": { "files": 1, "additions": 0, "deletions": 2 },
                    "truncated": false
                }
            })
        );
    }

    #[test]
    fn file_diff_request_reads_the_frontend_payload() {
        let request: FileDiffRequest = serde_json::from_value(serde_json::json!({
            "path": "src/a.ts",
            "origPath": null,
            "area": "untracked",
            "wholeFile": true
        }))
        .unwrap();
        assert_eq!(request.area, ChangeArea::Untracked);
        assert_eq!(request.orig_path, None);
        assert!(request.whole_file);
    }

    #[test]
    fn changes_ignoring_whitespace_serialize_with_the_frontend_field_names() {
        let changes = ChangesIgnoringWhitespace {
            files: vec![AreaLines {
                path: "src/a.ts".into(),
                area: ChangeArea::Staged,
                additions: 2,
                deletions: 1,
            }],
            truncated: false,
        };
        assert_eq!(
            serde_json::to_value(changes).unwrap(),
            serde_json::json!({
                "files": [{ "path": "src/a.ts", "area": "staged", "additions": 2, "deletions": 1 }],
                "truncated": false
            })
        );
    }

    #[test]
    fn commit_activity_serializes_with_the_frontend_field_names() {
        let activity = CommitActivity {
            commits: vec![CommittedLines {
                time: 1_760_000_000,
                additions: 12,
                deletions: 4,
            }],
            more: false,
        };
        assert_eq!(
            serde_json::to_value(activity).unwrap(),
            serde_json::json!({
                "commits": [{ "time": 1_760_000_000, "additions": 12, "deletions": 4 }],
                "more": false
            })
        );
    }

    #[test]
    fn recent_commits_serialize_with_the_frontend_field_names() {
        let commits = RecentCommits {
            commits: vec![Commit {
                sha: "a1b2c3d4".into(),
                parents: vec!["0f9e8d7c".into()],
                author: "Ada".into(),
                time: 1_760_000_000,
                subject: "Add the cart".into(),
                refs: vec![CommitRef {
                    name: "origin/main".into(),
                    kind: CommitRefKind::Upstream,
                }],
            }],
            more: true,
        };
        assert_eq!(
            serde_json::to_value(commits).unwrap(),
            serde_json::json!({
                "commits": [{
                    "sha": "a1b2c3d4",
                    "parents": ["0f9e8d7c"],
                    "author": "Ada",
                    "time": 1_760_000_000,
                    "subject": "Add the cart",
                    "refs": [{ "name": "origin/main", "kind": "upstream" }]
                }],
                "more": true
            })
        );
    }

    #[test]
    fn branches_serialize_and_a_switch_reads_the_frontend_payload() {
        let branch = Branch {
            name: "origin/feature".into(),
            remote: true,
            current: false,
        };
        assert_eq!(
            serde_json::to_value(branch).unwrap(),
            serde_json::json!({ "name": "origin/feature", "remote": true, "current": false })
        );
        let switch: BranchSwitch =
            serde_json::from_value(serde_json::json!({ "name": "main", "remote": false })).unwrap();
        assert_eq!(
            switch,
            BranchSwitch {
                name: "main".into(),
                remote: false,
            }
        );
    }

    #[test]
    fn commit_files_serialize_with_the_frontend_field_names() {
        let files = CommitFiles {
            files: vec![FileChange {
                path: "b.ts".into(),
                orig_path: Some("a.ts".into()),
                kind: ChangeKind::Renamed,
                additions: Some(1),
                deletions: Some(0),
                binary: false,
                old_blob: Some("aa1".into()),
                new_blob: Some("bb2".into()),
            }],
            truncated: false,
        };
        assert_eq!(
            serde_json::to_value(files).unwrap(),
            serde_json::json!({
                "files": [{
                    "path": "b.ts",
                    "origPath": "a.ts",
                    "kind": "renamed",
                    "additions": 1,
                    "deletions": 0,
                    "binary": false,
                    "oldBlob": "aa1",
                    "newBlob": "bb2"
                }],
                "truncated": false
            })
        );
        let diff = UnifiedDiff {
            text: "@@".into(),
            truncated: true,
        };
        assert_eq!(
            serde_json::to_value(diff).unwrap(),
            serde_json::json!({ "text": "@@", "truncated": true })
        );
    }

    #[test]
    fn commit_file_diff_request_reads_the_frontend_payload() {
        let request: CommitFileDiffRequest = serde_json::from_value(serde_json::json!({
            "commit": { "sha": "a1b2c3d", "parent": "0f9e8d7" },
            "path": "b.ts",
            "origPath": "a.ts",
            "wholeFile": false
        }))
        .unwrap();
        assert_eq!(
            request,
            CommitFileDiffRequest {
                commit: CommitRequest {
                    sha: "a1b2c3d".into(),
                    parent: Some("0f9e8d7".into()),
                },
                path: "b.ts".into(),
                orig_path: Some("a.ts".into()),
                whole_file: false,
            }
        );
    }
}
