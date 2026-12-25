//! End to end against a real git in a scratch repository.

use super::*;
use crate::project_folder::domain::preview::parse_markdown;
use crate::project_folder::domain::repository::{
    load_blob_image, load_blob_size, load_branches, load_changes_ignoring_whitespace,
    load_commit_activity, load_commit_file_diff, load_commit_files, load_file_diff,
    load_recent_commits, load_snapshot, load_summary, load_version_text, switch_branch,
    BranchSwitch, ChangeArea, ChangeKind, Commit, CommitFileDiffRequest, CommitRef, CommitRefKind,
    CommitRequest, FileDiffRequest, FileVersion, RepositorySnapshot, VersionText,
};
use crate::project_folder::domain::search::{
    search_contents, search_files, ContentSearch, ProjectFiles,
};
use crate::project_folder::domain::{
    folder_kind, load_folder_tree, repositories_inside, resolve_folder, FolderKind,
};
use crate::project_folder::domain::{
    load_file_content, load_file_stamp, load_file_tree, load_folder_size, load_ignored_directory,
    load_image, load_recent_files, repository_name, resolve_repository, Changed, DiskChange,
    FileContent, FolderInfo, FolderWatcher, Hiding, IgnoredPaths, PerFolderWatch, TreeEntry,
    Visible, Watch, WatchedFolders, MAX_IMAGE_BYTES,
};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex};

use crate::project_folder::application::reader::{Folders, LocalFolders};
use crate::project_folder::domain::syntax::{
    line_check, load_syntax_colors, ColorCache, SyntaxRequest,
};
use crate::project_folder::infrastructure::watcher::{LocalFolderWatcher, REPORT_INTERVAL};
use serde_json::json;

fn git(root: &Path, args: &[&str]) {
    let backend = LocalFolderBackend::default();
    let out = backend.git(root, args, usize::MAX).unwrap();
    assert_eq!(out.code, 0, "git {args:?}: {}", out.stderr);
}

/// The id of the object `spec` names (`HEAD:path`, `:path`, a commit).
fn object(root: &Path, spec: &str) -> String {
    let backend = LocalFolderBackend::default();
    let out = backend.git(root, &["rev-parse", spec], 128).unwrap();
    String::from_utf8(out.stdout).unwrap().trim().to_string()
}

fn write(root: &Path, rel: &str, body: &str) {
    let path = root.join(rel);
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, body).unwrap();
}

/// A repository with no commit yet, its author set and nothing signed.
fn empty_repo() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q", "-b", "main"]);
    git(root, &["config", "user.email", "test@example.com"]);
    git(root, &["config", "user.name", "Test"]);
    git(root, &["config", "commit.gpgsign", "false"]);
    dir
}

fn scratch_repo() -> tempfile::TempDir {
    let dir = empty_repo();
    let root = dir.path();
    write(root, "src/cart.ts", "a\nb\nc\n");
    write(root, "README.md", "hello\n");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "init"]);
    dir
}

fn snapshot_json(snapshot: &RepositorySnapshot) -> serde_json::Value {
    let mut value = serde_json::to_value(snapshot).unwrap();
    value["files"]
        .as_array_mut()
        .unwrap()
        .sort_by_key(|f| format!("{}{}", f["area"], f["path"]));
    value
}

#[test]
fn snapshot_reports_every_area_and_a_summary_against_head() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, &dir.path().join("src")).unwrap();
    let root = Path::new(&repo.info.root);

    write(root, "src/cart.ts", "a\nB\nc\nd\n");
    git(root, &["add", "src/cart.ts"]);
    write(root, "src/cart.ts", "a\nB\nc\nd\ne\n");
    write(root, "notes/todo.md", "one\ntwo\nthree");
    std::fs::remove_file(root.join("README.md")).unwrap();

    let snapshot = load_snapshot(&backend, &repo.info).unwrap();
    let value = snapshot_json(&snapshot);
    let (head_cart, index_cart) = (
        object(root, "HEAD:src/cart.ts"),
        object(root, ":src/cart.ts"),
    );
    let readme = object(root, ":README.md");

    assert_eq!(value["summary"]["branch"]["head"], "main");
    assert_eq!(
        value["files"],
        json!([
            { "path": "src/cart.ts", "origPath": null, "area": "staged", "kind": "modified", "additions": 2, "deletions": 1, "binary": false, "oldBlob": head_cart, "newBlob": index_cart },
            { "path": "README.md", "origPath": null, "area": "unstaged", "kind": "deleted", "additions": 0, "deletions": 1, "binary": false, "oldBlob": readme, "newBlob": null },
            { "path": "src/cart.ts", "origPath": null, "area": "unstaged", "kind": "modified", "additions": 1, "deletions": 0, "binary": false, "oldBlob": index_cart, "newBlob": null },
            { "path": "notes/todo.md", "origPath": null, "area": "untracked", "kind": "untracked", "additions": 3, "deletions": 0, "binary": false, "oldBlob": null, "newBlob": null },
        ])
    );
    // vs HEAD: cart +3 -1, README -1; the new todo counts as a file, its lines unread
    assert_eq!(
        value["summary"]["totals"],
        json!({ "files": 3, "additions": 3, "deletions": 2 })
    );
    assert_eq!(
        load_summary(&backend, &repo.info).unwrap(),
        snapshot.summary,
        "a summary alone is the snapshot's"
    );
}

#[test]
fn snapshot_counts_paths_changed_twice_against_head() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    for (path, body) in [
        ("src/[id].ts", "1\n"),
        ("src/i.ts", "1\n"),
        ("src/back.ts", "x\n"),
        ("src/staged.ts", "s\n"),
    ] {
        write(root, path, body);
    }
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "more"]);

    let twice = |path: &str, staged: &str, again: &str| {
        write(root, path, staged);
        git(root, &["add", "--", path]);
        write(root, path, again);
    };
    // one line changed twice counts once against HEAD, where the areas would add up to two
    twice("src/cart.ts", "a\nB\nc\n", "a\nBB\nc\n");
    // a name with glob characters, beside one its glob matches
    twice("src/[id].ts", "2\n", "3\n");
    write(root, "src/i.ts", "9\n");
    // staged, then put back as HEAD has it: nothing against HEAD
    twice("src/back.ts", "y\n", "x\n");
    // a staged rename edited again, paired with its old side
    std::fs::create_dir(root.join("docs")).unwrap();
    git(root, &["mv", "README.md", "docs/README.md"]);
    write(root, "docs/README.md", "hello\nworld\n");
    // staged only
    twice("src/staged.ts", "s\nt\n", "s\nt\n");

    let snapshot = load_snapshot(&backend, &repo.info).unwrap();
    // cart +1 -1, [id] +1 -1, i +1 -1, docs/README +1, staged +1; back counts as a file
    assert_eq!(
        snapshot_json(&snapshot)["summary"]["totals"],
        json!({ "files": 6, "additions": 5, "deletions": 3 })
    );
    assert_eq!(
        load_summary(&backend, &repo.info).unwrap(),
        snapshot.summary,
        "the same as one numstat against HEAD"
    );
}

#[test]
fn a_name_with_glob_characters_is_diffed_alone() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    // `[id].ts` as a pattern matches `i.ts` too
    write(root, "src/[id].ts", "1\n");
    write(root, "src/i.ts", "1\n");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "Routes"]);
    let alone = |text: &str| text.contains("+2\n") && !text.contains("src/i.ts");

    write(root, "src/[id].ts", "2\n");
    write(root, "src/i.ts", "2\n");
    let request = |area: &str| -> FileDiffRequest {
        serde_json::from_value(json!({ "path": "src/[id].ts", "origPath": null, "area": area }))
            .unwrap()
    };
    let unstaged = load_file_diff(&backend, &repo.info, &request("unstaged")).unwrap();
    assert!(alone(&unstaged.text), "{}", unstaged.text);

    git(root, &["add", "."]);
    let staged = load_file_diff(&backend, &repo.info, &request("staged")).unwrap();
    assert!(alone(&staged.text), "{}", staged.text);

    git(root, &["commit", "-q", "-m", "Both"]);
    let recent = load_recent_commits(&backend, &repo.info, 0).unwrap();
    let both = &recent.commits[0];
    let committed = load_commit_file_diff(
        &backend,
        &repo.info,
        &CommitFileDiffRequest {
            commit: CommitRequest {
                sha: both.sha.clone(),
                parent: both.parents.first().cloned(),
            },
            path: "src/[id].ts".into(),
            orig_path: None,
            whole_file: false,
        },
    )
    .unwrap();
    assert!(alone(&committed.text), "{}", committed.text);
}

#[test]
fn snapshot_before_the_first_commit_adds_up_staged_and_unstaged() {
    let dir = empty_repo();
    let root = dir.path();
    write(root, "a.ts", "one\n");
    git(root, &["add", "a.ts"]);
    write(root, "a.ts", "one\ntwo\n");
    write(root, "b.ts", "x\ny\n");

    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, root).unwrap();
    let snapshot = load_snapshot(&backend, &repo.info).unwrap();

    // a.ts: +1 staged and +1 unstaged; b.ts counts as a file, its lines unread
    assert_eq!(
        snapshot_json(&snapshot)["summary"]["totals"],
        json!({ "files": 2, "additions": 2, "deletions": 0 })
    );
    assert_eq!(
        load_summary(&backend, &repo.info).unwrap(),
        snapshot.summary
    );
}

#[test]
fn diffs_cover_each_area_and_refuse_paths_outside_the_repository() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, "src/cart.ts", "a\nB\nc\n");
    write(root, "new.ts", "x\n");

    let request = |path: &str, area: &str| -> FileDiffRequest {
        serde_json::from_value(json!({ "path": path, "origPath": null, "area": area })).unwrap()
    };
    let whole_file = |path: &str, area: &str| FileDiffRequest {
        whole_file: true,
        ..request(path, area)
    };

    let unstaged =
        load_file_diff(&backend, &repo.info, &request("src/cart.ts", "unstaged")).unwrap();
    assert!(
        unstaged.text.contains("@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n"),
        "{}",
        unstaged.text
    );

    let untracked = load_file_diff(&backend, &repo.info, &request("new.ts", "untracked")).unwrap();
    assert!(
        untracked.text.contains("@@ -0,0 +1 @@\n+x\n"),
        "{}",
        untracked.text
    );

    let staged = load_file_diff(&backend, &repo.info, &request("src/cart.ts", "staged")).unwrap();
    assert_eq!(staged.text, "");

    // the whole file: every line around the change, in one hunk
    write(root, "src/long.ts", &"x\n".repeat(20));
    git(root, &["add", "src/long.ts"]);
    write(root, "src/long.ts", &format!("{}y\n", "x\n".repeat(19)));
    let changes =
        load_file_diff(&backend, &repo.info, &request("src/long.ts", "unstaged")).unwrap();
    assert!(
        changes.text.contains("@@ -17,4 +17,4 @@"),
        "{}",
        changes.text
    );
    let whole =
        load_file_diff(&backend, &repo.info, &whole_file("src/long.ts", "unstaged")).unwrap();
    assert!(whole.text.contains("@@ -1,20 +1,20 @@"), "{}", whole.text);
    let new_file =
        load_file_diff(&backend, &repo.info, &whole_file("new.ts", "untracked")).unwrap();
    assert!(
        new_file.text.contains("@@ -0,0 +1 @@\n+x\n"),
        "{}",
        new_file.text
    );

    assert!(load_file_diff(&backend, &repo.info, &request("../x", "unstaged")).is_err());
}

#[test]
fn a_diff_shows_the_file_not_what_a_textconv_prints() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, ".gitattributes", "*.md diff=upper\n");
    git(root, &["config", "diff.upper.textconv", "tr a-z A-Z <"]);
    write(root, "README.md", "hello world\n");

    let request: FileDiffRequest = serde_json::from_value(
        json!({ "path": "README.md", "origPath": null, "area": "unstaged" }),
    )
    .unwrap();
    let diff = load_file_diff(&backend, &repo.info, &request).unwrap();
    assert!(
        diff.text.contains("-hello\n+hello world\n"),
        "{}",
        diff.text
    );
}

#[test]
fn changes_ignoring_whitespace_leave_out_formatting_in_both_areas() {
    let dir = empty_repo();
    let root = dir.path();
    git(root, &["config", "core.autocrlf", "false"]);
    write(root, "crlf.ts", "a\nb\n");
    write(root, "indent.ts", "a\n  b\nc\n");
    write(root, "real.ts", "a\n");
    write(root, "logo.png", "PNG\0data");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "First"]);
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, root).unwrap();

    // line endings alone, staged; indentation and a real line, unstaged
    write(root, "crlf.ts", "a\r\nb\r\n");
    git(root, &["add", "crlf.ts"]);
    write(root, "indent.ts", "a\n\tb\nC\n");
    write(root, "real.ts", "b\n");
    write(root, "logo.png", "PNG\0more");

    let changes = load_changes_ignoring_whitespace(&backend, &repo.info).unwrap();
    let lines: Vec<(&str, ChangeArea, u32, u32)> = changes
        .files
        .iter()
        .map(|f| (f.path.as_str(), f.area, f.additions, f.deletions))
        .collect();
    // crlf.ts is all formatting and logo.png binary: neither is there
    assert_eq!(
        lines,
        [
            ("indent.ts", ChangeArea::Unstaged, 1, 1),
            ("real.ts", ChangeArea::Unstaged, 1, 1),
        ]
    );
    assert!(!changes.truncated);
}

#[test]
fn commit_activity_counts_the_lines_of_each_commit_since_a_time() {
    let dir = empty_repo();
    let root = dir.path();
    git(root, &["config", "log.showSignature", "true"]);
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, root).unwrap();
    assert!(
        load_commit_activity(&backend, &repo.info, 0)
            .unwrap()
            .commits
            .is_empty(),
        "before the first commit"
    );

    write(root, "src/cart.ts", "a\nb\nc\n");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "Add the cart"]);
    write(root, "src/cart.ts", "a\nB\n");
    write(root, "logo.png", "PNG\0data");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "Edit the cart"]);
    git(root, &["commit", "-q", "--allow-empty", "-m", "Nothing"]);

    let activity = load_commit_activity(&backend, &repo.info, 0).unwrap();
    let lines: Vec<(u32, u32)> = activity
        .commits
        .iter()
        .map(|c| (c.additions, c.deletions))
        .collect();
    // newest first; a binary file adds no lines
    assert_eq!(lines, [(0, 0), (1, 2), (3, 0)]);
    assert!(!activity.more);
    assert!(activity.commits.iter().all(|c| c.time > 1_700_000_000));

    let later = activity.commits[0].time + 3600;
    assert!(load_commit_activity(&backend, &repo.info, later)
        .unwrap()
        .commits
        .is_empty());
}

/// `main` tracking `origin/main` with no remote to reach: the remote branch is a ref of its
/// own, set where a fetch would.
fn track(root: &Path, upstream_sha: &str) {
    git(root, &["config", "remote.origin.url", "/nowhere"]);
    git(
        root,
        &[
            "config",
            "remote.origin.fetch",
            "+refs/heads/*:refs/remotes/origin/*",
        ],
    );
    git(root, &["config", "branch.main.remote", "origin"]);
    git(root, &["config", "branch.main.merge", "refs/heads/main"]);
    git(
        root,
        &["update-ref", "refs/remotes/origin/main", upstream_sha],
    );
}

#[test]
fn the_graph_holds_head_and_its_upstream_page_by_page() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    let base = object(root, "HEAD");
    // the upstream has a commit HEAD lacks, HEAD one the upstream lacks
    git(root, &["commit", "-q", "--allow-empty", "-m", "Theirs"]);
    let theirs = object(root, "HEAD");
    git(root, &["reset", "-q", "--hard", &base]);
    git(root, &["commit", "-q", "--allow-empty", "-m", "Ours"]);
    track(root, &theirs);
    // a release tagged, and another branch there, which the graph does not name
    git(root, &["tag", "-a", "-m", "Release", "v1.0", &base]);
    git(root, &["branch", "other", &base]);

    let graph = load_recent_commits(&backend, &repo.info, 0).unwrap();
    let rows: Vec<(&str, Vec<CommitRef>)> = graph
        .commits
        .iter()
        .map(|c| (c.subject.as_str(), c.refs.clone()))
        .collect();
    let named = |name: &str, kind| CommitRef {
        name: name.into(),
        kind,
    };
    assert_eq!(rows.len(), 3, "{rows:?}");
    assert!(rows.contains(&("Ours", vec![named("main", CommitRefKind::Head)])));
    assert!(rows.contains(&(
        "Theirs",
        vec![named("origin/main", CommitRefKind::Upstream)]
    )));
    assert_eq!(rows[2], ("init", vec![named("v1.0", CommitRefKind::Tag)]));
    assert!(!graph.more);

    // past the first page, the rest
    let rest = load_recent_commits(&backend, &repo.info, 2).unwrap();
    let subjects: Vec<&str> = rest.commits.iter().map(|c| c.subject.as_str()).collect();
    assert_eq!(subjects, ["init"]);

    // detached, without an upstream
    git(root, &["checkout", "-q", "--detach", &base]);
    let detached = load_recent_commits(&backend, &repo.info, 0).unwrap();
    assert_eq!(detached.commits.len(), 1);
    assert_eq!(
        detached.commits[0].refs,
        [
            named("HEAD", CommitRefKind::Head),
            named("v1.0", CommitRefKind::Tag)
        ]
    );
}

#[test]
fn a_switch_goes_to_a_local_or_a_remote_branch_and_never_overwrites_changes() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    let base = object(root, "HEAD");
    git(root, &["branch", "local-only"]);
    git(
        root,
        &["update-ref", "refs/remotes/origin/fix-login", &base],
    );
    track(root, &base);
    let names = || -> Vec<(String, bool, bool)> {
        load_branches(&backend, &repo.info)
            .unwrap()
            .into_iter()
            .map(|b| (b.name, b.remote, b.current))
            .collect()
    };
    let mut listed = names();
    listed.sort();
    assert_eq!(
        listed,
        [
            ("local-only".into(), false, false),
            ("main".into(), false, true),
            ("origin/fix-login".into(), true, false),
        ]
    );

    let switch = |name: &str, remote: bool| {
        switch_branch(
            &backend,
            &repo.info,
            &BranchSwitch {
                name: name.into(),
                remote,
            },
        )
    };
    switch("local-only", false).unwrap();
    assert_eq!(object(root, "HEAD"), base);
    // a remote one makes the local branch that tracks it
    switch("origin/fix-login", true).unwrap();
    assert!(names().contains(&("fix-login".into(), false, true)));
    assert!(!names().iter().any(|(name, ..)| name == "origin/fix-login"));

    // an ignored file the branch tracks: refused, kept
    git(root, &["switch", "-q", "-c", "with-env"]);
    write(root, ".env", "tracked\n");
    git(root, &["add", ".env"]);
    git(root, &["commit", "-q", "-m", "Track the env"]);
    git(root, &["switch", "-q", "fix-login"]);
    write(root, ".git/info/exclude", ".env\n");
    write(root, ".env", "mine\n");
    let blocked = switch("with-env", false).unwrap_err();
    assert_eq!(
        user_facing_code(&blocked),
        Some(UserFacingErrorCode::BranchSwitchBlocked)
    );
    assert_eq!(
        std::fs::read_to_string(root.join(".env")).unwrap(),
        "mine\n"
    );
    std::fs::remove_file(root.join(".env")).unwrap();

    // a change the switch would overwrite: refused, kept
    write(root, "src/cart.ts", "mine\n");
    git(root, &["commit", "-q", "-am", "Change the cart"]);
    write(root, "src/cart.ts", "not committed\n");
    let blocked = switch("main", false).unwrap_err();
    assert_eq!(
        user_facing_code(&blocked),
        Some(UserFacingErrorCode::BranchSwitchBlocked)
    );
    assert_eq!(
        std::fs::read_to_string(root.join("src/cart.ts")).unwrap(),
        "not committed\n"
    );

    // another git holds the index
    write(root, ".git/index.lock", "");
    let busy = switch("local-only", false).unwrap_err();
    assert_eq!(
        user_facing_code(&busy),
        Some(UserFacingErrorCode::RepositoryBusy)
    );
    std::fs::remove_file(root.join(".git/index.lock")).unwrap();

    // nothing that is not a branch
    assert!(switch("no-such-branch", false).is_err());
    assert!(switch("", false).is_err());
}

#[test]
fn recent_commits_list_the_branch_and_show_what_each_changed() {
    let dir = empty_repo();
    let root = dir.path();
    // a signature check in the user's config must not run, nor change the output
    git(root, &["config", "log.showSignature", "true"]);
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, root).unwrap();

    let none = load_recent_commits(&backend, &repo.info, 0).unwrap();
    assert!(none.commits.is_empty(), "before the first commit");
    assert!(!none.more);

    write(root, "src/cart.ts", "a\nb\nc\nd\ne\nf\n");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "Add the cart"]);
    git(root, &["mv", "src/cart.ts", "src/basket.ts"]);
    write(root, "src/basket.ts", "a\nb\nc\nd\ne\nF\n");
    write(root, "logo.png", "PNG\0data");
    git(root, &["add", "."]);
    git(
        root,
        &["commit", "-q", "-m", "Rename the cart\n\nWith a body."],
    );

    let recent = load_recent_commits(&backend, &repo.info, 0).unwrap();
    let subjects: Vec<&str> = recent.commits.iter().map(|c| c.subject.as_str()).collect();
    assert_eq!(subjects, ["Rename the cart", "Add the cart"]);
    let (last, first) = (&recent.commits[0], &recent.commits[1]);
    assert_eq!(last.parents, std::slice::from_ref(&first.sha));
    assert!(first.parents.is_empty());
    let head = CommitRef {
        name: "main".into(),
        kind: CommitRefKind::Head,
    };
    assert_eq!(last.refs, [head]);
    assert!(first.refs.is_empty());
    assert_eq!(last.author, "Test");
    assert!(last.time > 1_600_000_000);

    let commit = |c: &Commit| CommitRequest {
        sha: c.sha.clone(),
        parent: c.parents.first().cloned(),
    };
    let files = load_commit_files(&backend, &repo.info, &commit(last)).unwrap();
    let blob = |commit: &str, path: &str| object(root, &format!("{commit}:{path}"));
    assert_eq!(
        serde_json::to_value(&files).unwrap(),
        json!({
            "files": [
                { "path": "logo.png", "origPath": null, "kind": "added", "additions": null, "deletions": null, "binary": true, "oldBlob": null, "newBlob": blob(&last.sha, "logo.png") },
                { "path": "src/basket.ts", "origPath": "src/cart.ts", "kind": "renamed", "additions": 1, "deletions": 1, "binary": false, "oldBlob": blob(&first.sha, "src/cart.ts"), "newBlob": blob(&last.sha, "src/basket.ts") },
            ],
            "truncated": false
        })
    );
    let root_files = load_commit_files(&backend, &repo.info, &commit(first)).unwrap();
    assert_eq!(root_files.files.len(), 1);
    assert_eq!(root_files.files[0].kind, ChangeKind::Added);

    let diff = load_commit_file_diff(
        &backend,
        &repo.info,
        &CommitFileDiffRequest {
            commit: commit(last),
            path: "src/basket.ts".into(),
            orig_path: Some("src/cart.ts".into()),
            whole_file: false,
        },
    )
    .unwrap();
    assert!(
        diff.text.contains("rename from src/cart.ts") && diff.text.contains("-f\n+F\n"),
        "{}",
        diff.text
    );
    let added = load_commit_file_diff(
        &backend,
        &repo.info,
        &CommitFileDiffRequest {
            commit: commit(first),
            path: "src/cart.ts".into(),
            orig_path: None,
            whole_file: false,
        },
    )
    .unwrap();
    assert!(added.text.contains("@@ -0,0 +1,6 @@"), "{}", added.text);
    let whole = load_commit_file_diff(
        &backend,
        &repo.info,
        &CommitFileDiffRequest {
            commit: commit(last),
            path: "src/basket.ts".into(),
            orig_path: Some("src/cart.ts".into()),
            whole_file: true,
        },
    )
    .unwrap();
    assert!(
        whole.text.contains("@@ -1,6 +1,6 @@\n a\n"),
        "{}",
        whole.text
    );

    let outside = CommitFileDiffRequest {
        commit: commit(last),
        path: "../x".into(),
        orig_path: None,
        whole_file: false,
    };
    assert!(load_commit_file_diff(&backend, &repo.info, &outside).is_err());

    // a merged branch: its commits are in their own lane, the merge shows what it brought
    git(root, &["checkout", "-q", "-b", "side"]);
    write(root, "src/side.ts", "s\n");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "Work on the side"]);
    git(root, &["checkout", "-q", "main"]);
    git(
        root,
        &["merge", "-q", "--no-ff", "-m", "Merge side", "side"],
    );
    let recent = load_recent_commits(&backend, &repo.info, 0).unwrap();
    let subjects: Vec<&str> = recent.commits.iter().map(|c| c.subject.as_str()).collect();
    assert_eq!(
        subjects,
        [
            "Merge side",
            "Work on the side",
            "Rename the cart",
            "Add the cart"
        ]
    );
    assert_eq!(recent.commits[0].parents.len(), 2);
    assert_eq!(recent.commits[1].parents.len(), 1);
    let merged = load_commit_files(&backend, &repo.info, &commit(&recent.commits[0])).unwrap();
    let paths: Vec<&str> = merged.files.iter().map(|f| f.path.as_str()).collect();
    assert_eq!(paths, ["src/side.ts"]);
}

#[test]
fn versions_of_a_file_read_whole_and_color_a_block_at_a_time() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    let head = backend.git(root, &["rev-parse", "HEAD"], 100).unwrap();
    let sha = String::from_utf8(head.stdout).unwrap().trim().to_string();
    write(root, "src/cart.ts", "a\nI\nc\n");
    git(root, &["add", "src/cart.ts"]);
    write(root, "src/cart.ts", "a\nW\nc\n");
    write(root, "image.bin", "\0\x01");

    let text = |path: &str, version: FileVersion| {
        load_version_text(&backend, &repo.info, path, &version, 1024).unwrap()
    };
    let read = |body: &str| VersionText::Text(body.as_bytes().to_vec());
    assert_eq!(
        text("src/cart.ts", FileVersion::Worktree),
        read("a\nW\nc\n")
    );
    assert_eq!(text("src/cart.ts", FileVersion::Index), read("a\nI\nc\n"));
    assert_eq!(text("src/cart.ts", FileVersion::Head), read("a\nb\nc\n"));
    let commit = FileVersion::Commit { sha: sha.clone() };
    assert_eq!(text("src/cart.ts", commit.clone()), read("a\nb\nc\n"));
    assert_eq!(text("new.ts", FileVersion::Head), VersionText::Missing);
    assert_eq!(
        text("image.bin", FileVersion::Worktree),
        VersionText::Binary
    );
    let small = |version: FileVersion| {
        load_version_text(&backend, &repo.info, "src/cart.ts", &version, 3).unwrap()
    };
    assert_eq!(small(FileVersion::Worktree), VersionText::TooLarge);
    assert_eq!(small(FileVersion::Head), VersionText::TooLarge);
    let revision = FileVersion::Commit {
        sha: "HEAD~1".into(),
    };
    assert!(load_version_text(&backend, &repo.info, "src/cart.ts", &revision, 9).is_err());
    assert!(load_version_text(&backend, &repo.info, "../x", &FileVersion::Head, 9).is_err());

    write(
        root,
        "src/total.ts",
        "const total = 1;\n// the end\nlet x = 2;\n",
    );
    let cache = ColorCache::default();
    let colors = |first: u32, count: u32| {
        let request = SyntaxRequest {
            path: "src/total.ts".into(),
            version: FileVersion::Worktree,
            first,
            count,
        };
        let colors = load_syntax_colors(&backend, &repo.info, &cache, &request).unwrap();
        serde_json::to_value(colors).unwrap()
    };
    let block = colors(2, 5);
    assert_eq!(block["tooLarge"], false);
    assert_eq!(
        block["lines"].as_array().unwrap().len(),
        2,
        "two lines from the second"
    );
    assert_eq!(block["lines"][0]["spans"], json!([[0, 10, "comment"]]));
    assert_eq!(block["lines"][1]["spans"][0], json!([0, 3, "keyword"]));
    // the file changed: colored again
    write(root, "src/total.ts", "// only\n");
    assert_eq!(
        colors(1, 1)["lines"][0]["spans"],
        json!([[0, 7, "comment"]])
    );
}

#[test]
fn the_tree_lists_what_git_shows_and_files_read_without_following_links() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, ".gitignore", "/target/\n");
    write(root, "target/a.o", "");
    write(root, "src/new.ts", "n\n");
    write(root, "logo.png", "PNG\0data");
    write(root, "big.txt", &"line\n".repeat(500_000));
    std::fs::remove_file(root.join("README.md")).unwrap();

    let tree = load_file_tree(&backend, &repo.info).unwrap();
    let top: Vec<(String, bool)> = tree
        .directory("", &[])
        .entries
        .into_iter()
        .map(|e| (e.path, e.ignored))
        .collect();
    let shown = |paths: &[(&str, bool)]| -> Vec<(String, bool)> {
        paths.iter().map(|(p, i)| (p.to_string(), *i)).collect()
    };
    assert_eq!(
        top,
        shown(&[
            ("src", false),
            ("target", true),
            (".gitignore", false),
            ("big.txt", false),
            ("logo.png", false)
        ])
    );
    // what git ignores is read from disk when its folder is opened, never in the palette's list
    assert!(tree.in_ignored_folder("target"));
    let target = load_ignored_directory(&backend, &repo.info, &tree, "target").unwrap();
    assert_eq!(
        target.entries,
        [TreeEntry::ignored("a.o".into(), "target/a.o".into(), false)]
    );
    assert!(tree.shows_file("target/a.o"));
    assert!(!tree.contains_file("target/a.o"));
    // a file deleted from disk shows where the list of changes names it
    assert!(tree
        .directory("", &["README.md".into()])
        .entries
        .iter()
        .any(|entry| entry.path == "README.md" && !entry.folder));
    let src: Vec<String> = tree
        .directory("src", &[])
        .entries
        .into_iter()
        .map(|e| e.path)
        .collect();
    assert_eq!(src, ["src/cart.ts", "src/new.ts"]);

    let content = |path: &str| load_file_content(&backend, &repo.info, path);
    assert_eq!(
        content("src/cart.ts").unwrap(),
        FileContent::Text {
            text: "a\nb\nc\n".into(),
            truncated: false
        }
    );
    assert_eq!(content("logo.png").unwrap(), FileContent::Binary);
    let FileContent::Text { text, truncated } = content("big.txt").unwrap() else {
        panic!("text");
    };
    assert!(truncated);
    assert!(text.len() <= 2 * 1024 * 1024 && text.ends_with("line\n"));
    assert!(content("README.md").is_err(), "deleted");
    assert!(content("../outside").is_err());

    #[cfg(unix)]
    {
        let outside = tempfile::tempdir().unwrap();
        write(outside.path(), "secret.txt", "s\n");
        std::os::unix::fs::symlink(outside.path(), root.join("linked")).unwrap();
        std::os::unix::fs::symlink("src/cart.ts", root.join("alias.ts")).unwrap();
        assert_eq!(
            content("alias.ts").unwrap(),
            FileContent::Link {
                target: "src/cart.ts".into()
            }
        );
        assert!(content("linked/secret.txt").is_err(), "through a link");
    }
}

#[test]
fn images_and_stamps_are_read_bounded_never_through_a_link() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, "logo.png", "PNG\0data");
    let huge = std::fs::File::create(root.join("huge.png")).unwrap();
    huge.set_len(MAX_IMAGE_BYTES as u64 + 1).unwrap();

    assert_eq!(
        load_image(&backend, &repo.info, "logo.png").unwrap(),
        b"PNG\0data"
    );
    let stamp = load_file_stamp(&backend, &repo.info, "logo.png").unwrap();
    assert_eq!(stamp.size, 8);
    assert!(stamp.modified > 0);
    assert!(
        load_image(&backend, &repo.info, "huge.png").is_err(),
        "too large"
    );
    assert!(load_image(&backend, &repo.info, "../logo.png").is_err());
    assert!(
        load_file_stamp(&backend, &repo.info, "src").is_err(),
        "a folder"
    );
    assert!(load_file_stamp(&backend, &repo.info, "gone.png").is_err());

    #[cfg(unix)]
    {
        let outside = tempfile::tempdir().unwrap();
        write(outside.path(), "secret.png", "s");
        std::os::unix::fs::symlink(outside.path(), root.join("linked")).unwrap();
        std::os::unix::fs::symlink("logo.png", root.join("alias.png")).unwrap();
        assert!(
            load_image(&backend, &repo.info, "alias.png").is_err(),
            "a link"
        );
        assert!(
            load_file_stamp(&backend, &repo.info, "alias.png").is_err(),
            "a link"
        );
        assert!(load_image(&backend, &repo.info, "linked/secret.png").is_err());
    }
}

#[test]
fn an_images_sides_are_named_by_their_objects_and_read_whole() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    let object = |spec: &str| object(root, spec);
    write(root, "logo.png", "PNG\0one");
    git(root, &["add", "."]);
    git(root, &["commit", "-q", "-m", "logo"]);
    write(root, "logo.png", "PNG\0two!");
    git(root, &["add", "logo.png"]);
    write(root, "logo.png", "PNG\0three");
    let (head, index) = (object("HEAD:logo.png"), object(":logo.png"));

    // staged: HEAD and the index; unstaged: the index and the tree, which has no object
    let snapshot = load_snapshot(&backend, &repo.info).unwrap();
    let blobs = |area: ChangeArea| {
        let file = snapshot.files.iter().find(|f| f.area == area).unwrap();
        (file.old_blob.clone(), file.new_blob.clone())
    };
    assert_eq!(
        blobs(ChangeArea::Staged),
        (Some(head.clone()), Some(index.clone()))
    );
    assert_eq!(blobs(ChangeArea::Unstaged), (Some(index.clone()), None));

    assert_eq!(
        load_blob_image(&backend, &repo.info, &head).unwrap(),
        b"PNG\0one"
    );
    assert_eq!(load_blob_size(&backend, &repo.info, &index).unwrap(), 8);
    // only a whole id reaches git
    for bad in ["HEAD:logo.png", &head[..7], "--output=x"] {
        assert!(load_blob_image(&backend, &repo.info, bad).is_err(), "{bad}");
        assert!(load_blob_size(&backend, &repo.info, bad).is_err(), "{bad}");
    }
    let absent = "0".repeat(39) + "1";
    assert!(load_blob_image(&backend, &repo.info, &absent).is_err());

    // a commit's: its parent's and its own
    let commit = object("HEAD");
    let parent = object("HEAD~1");
    let files = load_commit_files(
        &backend,
        &repo.info,
        &CommitRequest {
            sha: commit,
            parent: Some(parent),
        },
    )
    .unwrap();
    assert_eq!(files.files[0].old_blob, None, "new in that commit");
    assert_eq!(files.files[0].new_blob, Some(head));
}

#[test]
fn contents_are_searched_in_files_only_never_through_a_link() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, "src/new.ts", "let needle;\n");
    write(root, "logo.png", "PNG\0needle");
    #[cfg(unix)]
    {
        let outside = tempfile::tempdir().unwrap();
        write(outside.path(), "secret.txt", "needle\n");
        std::os::unix::fs::symlink(outside.path(), root.join("linked")).unwrap();
        std::os::unix::fs::symlink("src/new.ts", root.join("alias.ts")).unwrap();
    }

    let tree = load_file_tree(&backend, &repo.info).unwrap();
    // a path through the linked folder, as a stale list could hold
    let files: Vec<&str> = tree
        .files()
        .iter()
        .map(String::as_str)
        .chain(["linked/secret.txt"])
        .collect();
    let searched = search_contents(
        &ContentSearch {
            backend: &backend,
            root,
            files: &files,
            query: "needle",
        },
        &|| false,
        &|_| {},
    );
    assert_eq!(searched.files, ["src/new.ts"]);
}

#[test]
fn changes_git_ignores_do_not_count_unless_the_file_is_tracked() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, ".gitignore", "/target/\n*.log\nvendor/\n");
    write(root, "vendor/kept.js", "x\n");
    git(root, &["add", "-f", "vendor/kept.js"]);
    write(root, "target/debug/a.o", "");
    write(root, "src/debug.log", "");
    write(root, "vendor/new.js", "");

    let mut ignored = IgnoredPaths::new(root.to_path_buf());
    let changed = |rels: &[&str]| rels.iter().map(|rel| root.join(rel)).collect::<Vec<_>>();
    let all_ignored = changed(&["target/debug/a.o", "src/debug.log", "vendor/new.js"]);
    assert!(!ignored.sort(&backend, &all_ignored).visible.any());
    let tracked = changed(&["vendor/kept.js"]);
    assert!(ignored.sort(&backend, &tracked).visible.any());
    let mixed = changed(&["target/a.o", "src/cart.ts"]);
    let Visible::Paths(visible) = ignored.sort(&backend, &mixed).visible else {
        panic!("git answers");
    };
    assert_eq!(visible, [Path::new("src/cart.ts")]);
}

#[test]
fn a_read_never_writes_the_index() {
    let dir = scratch_repo();
    // stat data the index does not hold, the content unchanged: a git free to refresh the
    // index writes it back
    std::fs::File::options()
        .write(true)
        .open(dir.path().join("src/cart.ts"))
        .unwrap()
        .set_modified(std::time::UNIX_EPOCH + Duration::from_secs(1_000_000_000))
        .unwrap();
    let index = dir.path().join(".git/index");
    let before = std::fs::read(&index).unwrap();

    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let unchanged = || std::fs::read(&index).unwrap() == before;
    load_snapshot(&backend, &repo.info).unwrap();
    assert!(unchanged(), "the snapshot wrote the index");
    load_summary(&backend, &repo.info).unwrap();
    assert!(unchanged(), "the summary wrote the index");
    let request: FileDiffRequest = serde_json::from_value(
        json!({ "path": "src/cart.ts", "origPath": null, "area": "unstaged" }),
    )
    .unwrap();
    load_file_diff(&backend, &repo.info, &request).unwrap();
    assert!(unchanged(), "the diff wrote the index");
}

// the hook is a shell script, made executable
#[cfg(unix)]
#[test]
fn a_repository_cannot_run_an_fsmonitor_command() {
    let dir = scratch_repo();
    let marker = dir.path().join("fsmonitor-ran");
    let hook = dir.path().join("hook.sh");
    std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
    std::fs::set_permissions(&hook, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
    git(
        dir.path(),
        &["config", "core.fsmonitor", hook.to_str().unwrap()],
    );

    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    load_snapshot(&backend, &repo.info).unwrap();
    assert!(!marker.exists(), "the repository's fsmonitor command ran");
}

// a `file://` URL of the folder, as git takes it on Unix
#[cfg(unix)]
#[test]
fn a_read_of_a_partial_clone_fails_rather_than_fetch() {
    let source = scratch_repo();
    git(source.path(), &["config", "uploadpack.allowFilter", "true"]);
    write(source.path(), "src/cart.ts", "a\nb\n");
    git(source.path(), &["commit", "-qam", "second"]);
    let dir = tempfile::tempdir().unwrap();
    let url = format!("file://{}", source.path().display());
    let backend = LocalFolderBackend::default();
    // the clone writes, as a switch does: it may fetch
    let cloned = backend
        .git_write(
            dir.path(),
            &[
                "clone",
                "-q",
                "--filter=blob:none",
                "--no-local",
                &url,
                "clone",
            ],
        )
        .unwrap();
    assert_eq!(cloned.code, 0, "{}", cloned.stderr);
    let clone = dir.path().join("clone");
    let missing = || {
        let out = backend
            .git(
                &clone,
                &["rev-list", "--objects", "--all", "--missing=print"],
                usize::MAX,
            )
            .unwrap();
        String::from_utf8(out.stdout)
            .unwrap()
            .lines()
            .filter(|l| l.starts_with('?'))
            .count()
    };
    assert!(missing() > 0, "the clone lacks the first commit's file");

    let out = backend
        .git(
            &clone,
            &["log", "--shortstat", "--format=%ct", "HEAD"],
            usize::MAX,
        )
        .unwrap();
    assert_ne!(out.code, 0, "the log read every file");
    assert!(missing() > 0, "the read fetched the missing file");
}

#[cfg(unix)]
fn shell(script: &str) -> Command {
    let mut command = Command::new("sh");
    command
        .args(["-c", script])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

#[cfg(unix)]
#[test]
fn a_process_past_the_timeout_is_killed() {
    let started = Instant::now();
    let error = run(
        &mut shell("sleep 10"),
        None,
        1000,
        Duration::from_millis(200),
    )
    .err()
    .unwrap();
    assert_eq!(
        user_facing_code(&error),
        Some(UserFacingErrorCode::GitTimedOut)
    );
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[test]
fn a_repository_git_refuses_for_its_owner_is_told_apart() {
    let repo = scratch_repo();
    let backend = LocalFolderBackend::default();
    let mut command = backend.command(repo.path(), &["status"]).unwrap();
    // git's own switch for "another user owns this repository"
    command.env("GIT_TEST_ASSUME_DIFFERENT_OWNER", "1");
    // the machine's config may trust every repository (`safe.directory = *`, as CI runners'
    // does): only the repository's own is read
    let no_config = repo.path().join(".git").join("no-global-config");
    std::fs::write(&no_config, "").unwrap();
    command
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", &no_config);
    let error = run(&mut command, None, 1000, GIT_TIMEOUT).err().unwrap();
    assert_eq!(
        user_facing_code(&error),
        Some(UserFacingErrorCode::RepositoryUnsafeOwner)
    );
    assert!(format!("{error:#}").contains("safe.directory"), "{error:#}");

    // up to git 2.37
    let older = GitOutput {
        code: 128,
        stdout: Vec::new(),
        stderr: "fatal: unsafe repository ('/srv/app' is owned by someone else)\n".into(),
        truncated: false,
    };
    assert!(refuses_owner(&older));
    assert!(!refuses_owner(&GitOutput { code: 1, ..older }));
}

#[test]
fn a_folder_is_taken_as_the_repository_holding_it_or_as_it_is() {
    let backend = LocalFolderBackend::default();
    let root_of = |candidate: &Path| resolve_folder(&backend, candidate).unwrap().root;
    let real = |path: &Path| {
        backend
            .real_path(path)
            .unwrap()
            .to_str()
            .unwrap()
            .to_string()
    };

    let repo = scratch_repo();
    let repo_root = resolve_repository(&backend, repo.path()).unwrap().info.root;
    assert_eq!(root_of(repo.path()), repo_root);
    assert_eq!(root_of(&repo.path().join("src")), repo_root);

    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(dir.path().join("docs")).unwrap();
    let docs = resolve_folder(&backend, &dir.path().join("docs")).unwrap();
    assert_eq!(docs.root, real(&dir.path().join("docs")));
    assert_eq!(docs.name, "docs");
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(dir.path().join("docs"), dir.path().join("link")).unwrap();
        assert_eq!(root_of(&dir.path().join("link")), docs.root);
    }
    // a `.git` git refuses still makes the root
    write(dir.path(), "broken/.git", "not a git dir\n");
    std::fs::create_dir(dir.path().join("broken/sub")).unwrap();
    assert_eq!(
        root_of(&dir.path().join("broken/sub")),
        real(&dir.path().join("broken"))
    );

    let gone = resolve_folder(&backend, &dir.path().join("gone")).unwrap_err();
    assert_eq!(
        user_facing_code(&gone),
        Some(UserFacingErrorCode::FolderMissing)
    );
}

#[test]
fn the_repositories_right_inside_a_folder_without_git_are_found_by_name() {
    let backend = LocalFolderBackend::default();
    let names = |folder: &Path| -> Vec<String> {
        repositories_inside(&backend, folder)
            .unwrap()
            .into_iter()
            .map(|found| found.name)
            .collect()
    };
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(dir.path().join("web/.git")).unwrap();
    // a worktree's or a submodule's `.git` is a file
    write(dir.path(), "api/.git", "gitdir: elsewhere\n");
    std::fs::create_dir_all(dir.path().join("docs/deep/.git")).unwrap();
    write(dir.path(), "notes.md", "not a folder\n");
    #[cfg(unix)]
    std::os::unix::fs::symlink(dir.path().join("web"), dir.path().join("link")).unwrap();
    assert_eq!(names(dir.path()), ["api", "web"]);
    let found = &repositories_inside(&backend, dir.path()).unwrap()[0];
    assert!(found.root.ends_with("api"));
    // a repository, or below one: none
    assert!(names(&dir.path().join("web")).is_empty());
    assert!(repositories_inside(&backend, &dir.path().join("gone")).is_err());
}

#[test]
fn a_folder_is_a_repository_by_the_git_at_its_root() {
    let backend = LocalFolderBackend::default();
    let repo = scratch_repo();
    assert_eq!(
        folder_kind(&backend, repo.path()).unwrap(),
        FolderKind::Repository
    );
    assert_eq!(
        folder_kind(&backend, &repo.path().join("src")).unwrap(),
        FolderKind::Plain
    );
    let gone = folder_kind(&backend, &repo.path().join("gone")).unwrap_err();
    assert_eq!(
        user_facing_code(&gone),
        Some(UserFacingErrorCode::FolderMissing)
    );
}

/// A watcher that watches nothing, keeping the roots it is asked to watch.
#[derive(Default)]
struct RootsWatcher(Arc<Mutex<Vec<PathBuf>>>);

impl FolderWatcher for RootsWatcher {
    fn watch(
        &self,
        root: &Path,
        _: Option<&Path>,
        _: Box<dyn FnMut(Changed) + Send>,
    ) -> anyhow::Result<Watch> {
        self.0.lock().unwrap().push(root.to_path_buf());
        Ok(Watch {
            guard: Box::new(()),
            folders: None,
        })
    }
}

#[test]
fn a_watch_asked_earlier_never_replaces_a_later_one() {
    let (shop, docs) = (scratch_repo(), scratch_repo());
    let watcher = RootsWatcher::default();
    let roots = watcher.0.clone();
    let repositories =
        LocalFolders::new(Arc::new(LocalFolderBackend::default()), Arc::new(watcher));
    let shop = repositories.resolve(shop.path()).unwrap();
    let docs = repositories.resolve(docs.path()).unwrap();
    // asked in this order, run in the other: two threads racing
    let (first, second) = (repositories.next_watch(), repositories.next_watch());
    repositories.watch_in_turn(second, Some(&docs), Box::new(|_| {}));
    repositories.watch_in_turn(first, Some(&shop), Box::new(|_| {}));
    assert_eq!(*roots.lock().unwrap(), [PathBuf::from(&docs.root)]);
    // a watch asked after both runs
    repositories.watch(Some(&shop), Box::new(|_| {}));
    assert_eq!(
        *roots.lock().unwrap(),
        [PathBuf::from(&docs.root), PathBuf::from(&shop.root)]
    );
}

/// The local watcher, keeping every path it reports: a failure tells what the system sent.
#[derive(Default)]
struct RecordingWatcher(Arc<Mutex<Vec<PathBuf>>>);

impl FolderWatcher for RecordingWatcher {
    fn watch(
        &self,
        root: &Path,
        git_dir: Option<&Path>,
        mut on_change: Box<dyn FnMut(Changed) + Send>,
    ) -> anyhow::Result<Watch> {
        let seen = self.0.clone();
        LocalFolderWatcher::default().watch(
            root,
            git_dir,
            Box::new(move |changed| {
                if let Changed::Paths(paths) = &changed {
                    seen.lock().unwrap().extend(paths.iter().cloned());
                }
                on_change(changed);
            }),
        )
    }
}

/// Past a batch held by the watcher's report interval, its quiet period (250 ms) and the
/// system's own delay.
const QUIET: Duration = REPORT_INTERVAL.saturating_add(Duration::from_secs(1));
const DEADLINE: Duration = Duration::from_secs(10);

/// Puts the project on screen; what it tells arrives here, as the frontend gets it.
fn watch_on_screen(repositories: &LocalFolders, info: &FolderInfo) -> Receiver<DiskChange> {
    let (sent, received) = std::sync::mpsc::channel();
    repositories.watch(
        Some(info),
        Box::new(move |event| {
            let _ = sent.send(event);
        }),
    );
    received
}

/// Waits until nothing more is told: events still on their way, such as FSEvents reporting
/// what happened before the watch.
fn settle(received: &Receiver<DiskChange>) {
    let started = Instant::now();
    while received.recv_timeout(QUIET).is_ok() {
        assert!(started.elapsed() < DEADLINE, "the watcher never went quiet");
    }
}

/// Writes `rel` again until a change naming it is told: a watch added on another thread may
/// still be on its way.
fn written_and_told(received: &Receiver<DiskChange>, root: &Path, rel: &str) {
    let started = Instant::now();
    loop {
        write(root, rel, "x\n");
        if let Ok(event) = received.recv_timeout(QUIET) {
            if event
                .paths
                .unwrap_or_default()
                .iter()
                .any(|path| path == rel)
            {
                return;
            }
        }
        assert!(started.elapsed() < DEADLINE, "{rel} was never told");
    }
}

type OnChanged = Arc<Mutex<Box<dyn FnMut(Changed) + Send>>>;

/// The local watcher, one folder at a time, deaf while asked; told to, it says events were
/// dropped, as the system does when its queue is full.
#[derive(Default)]
struct DeafWatcher {
    deaf: Arc<AtomicBool>,
    on_changed: Mutex<Option<OnChanged>>,
}

impl DeafWatcher {
    fn set_deaf(&self, deaf: bool) {
        self.deaf.store(deaf, Ordering::SeqCst);
    }

    fn drop_events(&self) {
        let on_changed = self.on_changed.lock().unwrap().clone().unwrap();
        (on_changed.lock().unwrap())(Changed::Unknown);
    }
}

impl FolderWatcher for DeafWatcher {
    fn watch(
        &self,
        root: &Path,
        git_dir: Option<&Path>,
        on_change: Box<dyn FnMut(Changed) + Send>,
    ) -> anyhow::Result<Watch> {
        let on_changed: OnChanged = Arc::new(Mutex::new(on_change));
        *self.on_changed.lock().unwrap() = Some(on_changed.clone());
        let deaf = self.deaf.clone();
        LocalFolderWatcher::per_folder().watch(
            root,
            git_dir,
            Box::new(move |changed| {
                if !deaf.load(Ordering::SeqCst) {
                    (on_changed.lock().unwrap())(changed);
                }
            }),
        )
    }
}

#[test]
fn a_worktree_inside_the_repository_is_not_its_files() {
    let dir = scratch_repo();
    // where Claude Code puts its worktrees, not ignored
    git(
        dir.path(),
        &[
            "worktree",
            "add",
            "-q",
            ".claude/worktrees/feat",
            "-b",
            "feat",
        ],
    );
    let repositories = LocalFolders::new(
        Arc::new(LocalFolderBackend::default()),
        Arc::new(LocalFolderWatcher::default()),
    );
    let info = repositories.resolve(dir.path()).unwrap();
    let root = Path::new(&info.root);
    let received = watch_on_screen(&repositories, &info);
    settle(&received);

    write(root, ".claude/worktrees/feat/src/agent.ts", "x\n");
    if let Ok(event) = received.recv_timeout(QUIET) {
        panic!("an agent writing in its worktree shows nothing here: {event:?}");
    }
    written_and_told(&received, root, "src/cart.ts");
    repositories.watch(None, Box::new(|_| {}));
}

#[test]
fn events_the_system_dropped_read_the_project_again() {
    let dir = scratch_repo();
    let watcher = Arc::new(DeafWatcher::default());
    let repositories = LocalFolders::new(Arc::new(LocalFolderBackend::default()), watcher.clone());
    let info = repositories.resolve(dir.path()).unwrap();
    let root = Path::new(&info.root);
    let received = watch_on_screen(&repositories, &info);
    settle(&received);

    // a burst the system could not keep up with: a folder created, nothing told
    watcher.set_deaf(true);
    write(root, "src/burst/a.ts", "");
    settle(&received);
    watcher.drop_events();
    let event = received.recv_timeout(DEADLINE).unwrap();
    assert_eq!(event.root, info.root);
    assert!(event.git_dir, "HEAD and the index may have changed too");
    assert_eq!(event.paths, None, "any path may have changed");

    // the folder created meanwhile is watched now
    watcher.set_deaf(false);
    written_and_told(&received, root, "src/burst/b.ts");
    settle(&received);

    // while hidden, the project is marked and nothing is told
    repositories.set_visible(false);
    watcher.drop_events();
    assert_eq!(repositories.set_visible(true), Some(info.root.clone()));
    assert!(received.try_recv().is_err(), "nothing is told while hidden");
    repositories.watch(None, Box::new(|_| {}));
}

#[test]
fn the_watched_repository_tells_what_shows_and_marks_it_while_hidden() {
    let dir = scratch_repo();
    write(dir.path(), ".gitignore", "build/\n");
    let watcher = Arc::new(RecordingWatcher::default());
    let seen = watcher.0.clone();
    let repositories = LocalFolders::new(Arc::new(LocalFolderBackend::default()), watcher);
    let info = repositories.resolve(dir.path()).unwrap();
    let root = Path::new(&info.root);
    let received = watch_on_screen(&repositories, &info);
    settle(&received);

    seen.lock().unwrap().clear();
    write(root, "build/out.o", "");
    if let Ok(event) = received.recv_timeout(QUIET) {
        panic!(
            "a path git ignores shows nothing: {event:?} from {:?}",
            seen.lock().unwrap()
        );
    }

    write(root, "src/cart.ts", "changed\n");
    let event = received.recv_timeout(DEADLINE).unwrap();
    assert_eq!(event.root, info.root);
    assert!(!event.git_dir);
    let paths = event.paths.unwrap_or_default();
    assert!(paths.iter().any(|path| path == "src/cart.ts"), "{paths:?}");
    settle(&received);

    assert_eq!(repositories.set_visible(false), None);
    write(root, "src/cart.ts", "again\n");
    // the mark lands once the batch is in: looked for until then, hidden in between
    let started = Instant::now();
    let missed = loop {
        if let Some(missed) = repositories.set_visible(true) {
            break missed;
        }
        repositories.set_visible(false);
        assert!(started.elapsed() < DEADLINE, "the change was never marked");
        std::thread::sleep(Duration::from_millis(100));
    };
    assert_eq!(missed, info.root);
    assert!(received.try_recv().is_err(), "nothing is told while hidden");
    assert_eq!(repositories.set_visible(true), None);
    repositories.watch(None, Box::new(|_| {}));
}

#[test]
fn a_folder_without_git_is_listed_and_watched_by_its_rules_and_changes_kind() {
    folder_without_git_watched(LocalFolderWatcher::default());
}

#[test]
fn a_folder_without_git_is_watched_one_folder_at_a_time_as_on_linux() {
    folder_without_git_watched(LocalFolderWatcher::per_folder());
}

fn folder_without_git_watched(watcher: LocalFolderWatcher) {
    let dir = tempfile::tempdir().unwrap();
    write(dir.path(), ".gitignore", "build/\n*.log\n");
    write(dir.path(), "notes/a.md", "a\n");
    write(dir.path(), "build/out.o", "");
    let repositories =
        LocalFolders::new(Arc::new(LocalFolderBackend::default()), Arc::new(watcher));
    let info = repositories.resolve(dir.path()).unwrap();
    let root = Path::new(&info.root);
    let paths = |folder: &str| -> Vec<String> {
        let directory = repositories.directory(&info, folder, &[]).unwrap();
        directory.entries.into_iter().map(|e| e.path).collect()
    };
    assert_eq!(paths(""), ["build", "notes", ".gitignore"]);

    let received = watch_on_screen(&repositories, &info);
    let kind_changed = || {
        let started = Instant::now();
        while started.elapsed() < DEADLINE {
            if received
                .recv_timeout(DEADLINE)
                .is_ok_and(|e| e.kind_changed)
            {
                return;
            }
        }
        panic!("the change of kind was never told");
    };
    settle(&received);

    write(root, "build/more.o", "");
    if let Ok(event) = received.recv_timeout(QUIET) {
        panic!("a path the rules hide shows nothing while its folder is closed: {event:?}");
    }
    // opened in Files, the folder shows what is written in it, told as ignored
    assert_eq!(paths("build"), ["build/more.o", "build/out.o"]);
    written_and_told(&received, root, "build/new.o");
    assert_eq!(
        paths("build"),
        ["build/more.o", "build/new.o", "build/out.o"]
    );
    settle(&received);
    // an ignored file where the tree shows: the tree is read again, git's status is not
    write(root, "debug.log", "");
    let event = received.recv_timeout(DEADLINE).unwrap();
    assert!(event.ignored && event.paths.is_none(), "{event:?}");
    assert_eq!(paths(""), ["build", "notes", ".gitignore", "debug.log"]);
    settle(&received);
    write(root, "notes/b.md", "b\n");
    let event = received.recv_timeout(DEADLINE).unwrap();
    assert!(!event.kind_changed);
    let changed = event.paths.unwrap_or_default();
    assert!(
        changed.iter().any(|path| path == "notes/b.md"),
        "{changed:?}"
    );
    assert_eq!(paths("notes"), ["notes/a.md", "notes/b.md"]);
    settle(&received);

    git(root, &["init", "-q"]);
    kind_changed();
    assert_eq!(
        repositories.folder_kind(&info).unwrap(),
        FolderKind::Repository
    );
    settle(&received);
    write(root, "notes/c.md", "c\n");
    let event = received.recv_timeout(DEADLINE).unwrap();
    assert!(!event.kind_changed, "watched as a repository now");
    settle(&received);

    std::fs::remove_dir_all(root.join(".git")).unwrap();
    kind_changed();
    assert_eq!(repositories.folder_kind(&info).unwrap(), FolderKind::Plain);
    repositories.watch(None, Box::new(|_| {}));
}

/// Records the folders added, refusing past `limit` as the system would.
struct RecordingFolders {
    added: Mutex<Vec<PathBuf>>,
    limit: usize,
}

impl RecordingFolders {
    fn up_to(limit: usize) -> Arc<Self> {
        Arc::new(Self {
            added: Mutex::default(),
            limit,
        })
    }

    fn times(&self, folder: &Path) -> usize {
        let added = self.added.lock().unwrap();
        added.iter().filter(|added| *added == folder).count()
    }
}

impl PerFolderWatch for RecordingFolders {
    fn add(&self, folder: &Path) -> bool {
        let mut added = self.added.lock().unwrap();
        if added.len() == self.limit {
            return false;
        }
        added.push(folder.to_path_buf());
        true
    }
}

#[test]
fn the_folders_watched_are_those_git_does_not_ignore_and_the_git_dir_s_that_count() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    write(root, ".gitignore", "node_modules/\n/target/\n");
    write(root, "src/cart/a.ts", "");
    write(root, "target/debug/a.o", "");
    write(root, "node_modules/left/i.js", "");
    write(root, "node_modules/kept/k.js", "");
    git(root, &["add", "-f", "node_modules/kept/k.js"]);
    std::fs::create_dir(root.join("empty")).unwrap();
    write(root, "inner/.git/HEAD", "");
    write(root, "inner/lib/b.ts", "");
    #[cfg(unix)]
    std::os::unix::fs::symlink(root.join("src"), root.join("link")).unwrap();

    let recording = RecordingFolders::up_to(usize::MAX);
    let mut folders = WatchedFolders::start(
        &backend,
        recording.clone(),
        root,
        Hiding::Git {
            git_dir: repo.git_dir.clone(),
        },
    );
    let times = |rel: &str| recording.times(&root.join(rel));
    // a folder holding tracked files counts, though its rules say ignored; an empty one too,
    // for what is written in it later; a repository inside only for itself
    for rel in [
        "",
        "src",
        "src/cart",
        "empty",
        "inner",
        "node_modules",
        "node_modules/kept",
        ".git",
        ".git/refs",
        ".git/refs/heads",
        ".git/info",
    ] {
        assert_eq!(times(rel), 1, "{rel}");
    }
    for rel in [
        "target",
        "target/debug",
        "node_modules/left",
        "inner/lib",
        "link",
        ".git/objects",
    ] {
        assert_eq!(times(rel), 0, "{rel}");
    }

    // a folder made with what it holds, a file beside it
    write(root, "new/deep/c.ts", "");
    write(root, "new/node_modules/d/x.js", "");
    folders.add_created(&backend, &[Path::new("new"), Path::new("src/cart/a.ts")]);
    assert_eq!(times("new"), 1);
    assert_eq!(times("new/deep"), 1);
    assert_eq!(times("new/node_modules"), 0);
    // put in the place of the one there, all in one batch, which names it and what it holds: its
    // watches went with the one before
    std::fs::remove_dir_all(root.join("new")).unwrap();
    write(root, "new/deep/c.ts", "");
    let batch = ["new/deep", "new", "new/deep/c.ts"].map(Path::new);
    folders.add_created(&backend, &batch);
    assert_eq!(times("new"), 2);
    assert_eq!(times("new/deep"), 2, "walked once, from the folder above");

    // a branch whose name has a folder
    git(root, &["branch", "feat/x"]);
    folders.watch_git_dir(&backend);
    assert_eq!(times(".git/refs/heads/feat"), 1);

    // the rules changed while nobody looked
    write(root, ".gitignore", "node_modules/\n");
    folders.add_missed(&backend, &[root.join(".gitignore")]);
    assert_eq!(times("target/debug"), 1);
}

#[test]
fn past_the_system_s_limit_the_folders_watched_stay_and_no_more_are_asked() {
    let dir = scratch_repo();
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, dir.path()).unwrap();
    let root = Path::new(&repo.info.root);
    let recording = RecordingFolders::up_to(3);
    let mut folders = WatchedFolders::start(
        &backend,
        recording.clone(),
        root,
        Hiding::Git {
            git_dir: repo.git_dir.clone(),
        },
    );
    write(root, "new/a.ts", "");
    folders.add_created(&backend, &[Path::new("new")]);
    folders.rescan(&backend);
    assert_eq!(recording.added.lock().unwrap().len(), 3);
    assert_eq!(recording.times(&root.join("new")), 0);
}

#[test]
fn folder_by_folder_a_new_folder_is_watched_and_ignored_ones_never_are() {
    let dir = scratch_repo();
    write(dir.path(), ".gitignore", "build/\n");
    std::fs::create_dir(dir.path().join("build")).unwrap();
    let repositories = watching_each_folder();
    let info = repositories.resolve(dir.path()).unwrap();
    let root = Path::new(&info.root);
    let received = watch_on_screen(&repositories, &info);
    settle(&received);

    write(root, "build/out.o", "");
    assert!(
        received.recv_timeout(QUIET).is_err(),
        "an ignored folder is not watched"
    );

    std::fs::create_dir_all(root.join("src/new/deep")).unwrap();
    written_and_told(&received, root, "src/new/deep/x.ts");
    settle(&received);

    repositories.set_visible(false);
    std::fs::create_dir_all(root.join("later/inner")).unwrap();
    let started = Instant::now();
    while repositories.set_visible(true).is_none() {
        repositories.set_visible(false);
        assert!(
            started.elapsed() < DEADLINE,
            "the new folder was never marked"
        );
        std::thread::sleep(Duration::from_millis(100));
    }
    written_and_told(&received, root, "later/inner/y.ts");
    repositories.watch(None, Box::new(|_| {}));
}

/// `LocalFolders` watching one folder at a time, as on Linux.
fn watching_each_folder() -> Arc<LocalFolders> {
    LocalFolders::new(
        Arc::new(LocalFolderBackend::default()),
        Arc::new(LocalFolderWatcher::per_folder()),
    )
}

#[test]
fn folder_by_folder_one_replaced_or_made_by_a_branch_goes_on_telling() {
    let dir = scratch_repo();
    let repositories = watching_each_folder();
    let info = repositories.resolve(dir.path()).unwrap();
    let root = Path::new(&info.root);
    let received = watch_on_screen(&repositories, &info);
    settle(&received);

    // as a build that empties its folder, or a checkout: gone and back within one batch
    std::fs::remove_dir_all(root.join("src")).unwrap();
    write(root, "src/deep/a.ts", "");
    settle(&received);
    write(root, "src/deep/a.ts", "x\n");
    let event = received.recv_timeout(DEADLINE).unwrap();
    let paths = event.paths.unwrap_or_default();
    assert!(
        paths.iter().any(|path| path == "src/deep/a.ts"),
        "{paths:?}"
    );
    settle(&received);

    // the commits of a branch checked out elsewhere change only its ref
    let moved = |branch: &str, to: &str| {
        git(root, &["branch", "-f", branch, to]);
        let event = received.recv_timeout(DEADLINE).unwrap();
        assert!(event.git_dir, "{event:?}");
        settle(&received);
    };
    git(root, &["commit", "-q", "--allow-empty", "-m", "second"]);
    settle(&received);
    moved("feat/x", "HEAD~1");
    moved("feat/x", "HEAD");
    // made while hidden, moved once the window shows
    repositories.set_visible(false);
    git(root, &["branch", "fix/y", "HEAD~1"]);
    let started = Instant::now();
    while repositories.set_visible(true).is_none() {
        repositories.set_visible(false);
        assert!(started.elapsed() < DEADLINE, "the branch was never marked");
        std::thread::sleep(Duration::from_millis(100));
    }
    settle(&received);
    moved("fix/y", "HEAD");
    repositories.watch(None, Box::new(|_| {}));
}

#[test]
fn a_folder_back_after_it_was_missing_is_watched_as_it_reads_or_the_window_shows() {
    missing_folder_watched(LocalFolders::new(
        Arc::new(LocalFolderBackend::default()),
        Arc::new(LocalFolderWatcher::default()),
    ));
}

#[test]
fn a_folder_back_after_it_was_missing_is_watched_one_folder_at_a_time_as_on_linux() {
    missing_folder_watched(watching_each_folder());
}

fn missing_folder_watched(repositories: Arc<LocalFolders>) {
    let dir = tempfile::tempdir().unwrap();
    let base = dir.path().canonicalize().unwrap();
    let root = base.join("vault");
    std::fs::create_dir(&root).unwrap();
    let info = repositories.resolve(&root).unwrap();
    std::fs::remove_dir(&root).unwrap();

    // missing as it is opened, back as the window shows
    let received = watch_on_screen(&repositories, &info);
    repositories.set_visible(false);
    write(&root, "a.md", "");
    repositories.set_visible(true);
    written_and_told(&received, &root, "a.md");
    settle(&received);

    // it goes while on screen, then it is back and the user asks for it again
    std::fs::remove_dir_all(&root).unwrap();
    settle(&received);
    assert!(repositories.folder_kind(&info).is_err());
    write(&root, "notes/b.md", "");
    settle(&received);
    assert_eq!(repositories.folder_kind(&info).unwrap(), FolderKind::Plain);
    written_and_told(&received, &root, "notes/b.md");
    repositories.watch(None, Box::new(|_| {}));
}

#[cfg(unix)]
#[test]
fn a_real_path_resolves_links_as_the_watcher_reports_them() {
    let dir = tempfile::tempdir().unwrap();
    let real = std::fs::canonicalize(dir.path()).unwrap();
    std::fs::create_dir(real.join("notes")).unwrap();
    std::os::unix::fs::symlink(real.join("notes"), real.join("link")).unwrap();
    let backend = LocalFolderBackend::default();
    assert_eq!(
        backend.real_path(&real.join("link")),
        Some(real.join("notes"))
    );
    assert_eq!(backend.real_path(&real.join("gone")), None);
}

#[test]
fn a_repository_moved_away_is_reported_as_missing() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().to_string_lossy().into_owned();
    let repository = FolderInfo {
        name: repository_name(&root),
        root,
    };
    drop(dir);
    let err = load_summary(&LocalFolderBackend::default(), &repository).unwrap_err();
    assert_eq!(
        user_facing_code(&err),
        Some(UserFacingErrorCode::FolderMissing)
    );
}

/// The median, min and max of `runs` calls to `work`, after one warm-up call.
fn time(runs: usize, mut work: impl FnMut()) -> String {
    work();
    let mut times: Vec<_> = (0..runs)
        .map(|_| {
            let start = std::time::Instant::now();
            work();
            start.elapsed()
        })
        .collect();
    times.sort();
    format!(
        "median {:?}, min {:?}, max {:?}",
        times[runs / 2],
        times[0],
        times[runs - 1]
    )
}

/// Times the snapshot, the summary, the file tree, its files by last change, the palette's
/// search over it, the recent
/// commits with the files of the newest, and the diff of the largest changed file on a real
/// repository, and its files walked as a folder without git's are:
/// `SIDEKYK_BENCH_REPO=/path/to/repo cargo test --release backend_timings -- --ignored --nocapture`
#[test]
#[ignore = "benchmark, needs SIDEKYK_BENCH_REPO"]
fn backend_timings() {
    let repo = std::env::var("SIDEKYK_BENCH_REPO").expect("SIDEKYK_BENCH_REPO is set");
    let backend = LocalFolderBackend::default();
    let repo = resolve_repository(&backend, Path::new(&repo)).unwrap();

    println!(
        "snapshot: {}",
        time(20, || {
            load_snapshot(&backend, &repo.info).unwrap();
        })
    );
    println!(
        "summary: {}",
        time(20, || {
            load_summary(&backend, &repo.info).unwrap();
        })
    );

    println!(
        "file tree: {}",
        time(20, || {
            load_file_tree(&backend, &repo.info).unwrap();
        })
    );
    let tree = std::sync::Arc::new(load_file_tree(&backend, &repo.info).unwrap());
    // the same folder as one without git would be listed: the walk and its rules
    let root = Path::new(&repo.info.root);
    println!(
        "folder tree, walked ({} files, git lists {}): {}",
        load_folder_tree(&backend, root).files().len(),
        tree.files().len(),
        time(20, || {
            load_folder_tree(&backend, root);
        })
    );
    println!(
        "root folder: {}",
        time(20, || {
            tree.directory("", &[]);
        })
    );
    println!(
        "recent files ({} files): {}",
        tree.files().len(),
        time(20, || {
            let recent = load_recent_files(&backend, &repo.info, &tree).unwrap();
            serde_json::to_vec(&recent).unwrap();
        })
    );
    // the top bar's size: every file under the folder, whatever ignore rules say
    let size = load_folder_size(&backend, &repo.info, &|| false).unwrap();
    println!(
        "folder size ({} bytes, {} folders, cut {:?}): {}",
        size.bytes,
        size.folders,
        size.cut,
        time(5, || {
            load_folder_size(&backend, &repo.info, &|| false).unwrap();
        })
    );

    // the largest Markdown file's preview: read, parsed, as JSON for the frontend
    let largest = tree
        .files()
        .iter()
        .filter(|path| path.ends_with(".md"))
        .max_by_key(|path| root.join(path).metadata().map_or(0, |meta| meta.len()));
    if let Some(path) = largest {
        let is_file = |other: &str| tree.contains_file(other);
        println!(
            "markdown preview of {path}: {}",
            time(20, || {
                let FileContent::Text { text, truncated } =
                    load_file_content(&backend, &repo.info, path).unwrap()
                else {
                    return;
                };
                let document = parse_markdown(&text, path, &is_file, truncated);
                serde_json::to_vec(&document).unwrap();
            })
        );
    }

    // the palette over every file of the tree, as at each key typed
    let changed: std::sync::Arc<[_]> = load_snapshot(&backend, &repo.info).unwrap().files.into();
    let files = ProjectFiles {
        tree: tree.clone(),
        changed,
    };
    println!(
        "search over {} files: {}",
        tree.files().len(),
        time(20, || {
            search_files("srcmod", &files);
        })
    );

    // `⌘F` over every file of the tree: many lines (stops at the limit), and none
    let files: Vec<&str> = tree.files().iter().map(String::as_str).collect();
    for query in ["fn new", "zzqxw"] {
        println!(
            "contents {query:?}: {}",
            time(10, || {
                search_contents(
                    &ContentSearch {
                        backend: &backend,
                        root: Path::new(&repo.info.root),
                        files: &files,
                        query,
                    },
                    &|| false,
                    &|_| {},
                );
            })
        );
    }

    let recent = load_recent_commits(&backend, &repo.info, 0).unwrap();
    println!(
        "recent commits ({}): {}",
        recent.commits.len(),
        time(20, || {
            load_recent_commits(&backend, &repo.info, 0).unwrap();
        })
    );
    if let Some(newest) = recent.commits.first() {
        let commit = CommitRequest {
            sha: newest.sha.clone(),
            parent: newest.parents.first().cloned(),
        };
        let files = load_commit_files(&backend, &repo.info, &commit).unwrap();
        println!(
            "files of the newest commit ({}): {}",
            files.files.len(),
            time(20, || {
                load_commit_files(&backend, &repo.info, &commit).unwrap();
            })
        );
    }

    // syntax colors of the largest source file colored (1 MiB at most), whole, then a block
    const SOURCE: [&str; 8] = [".rs", ".ts", ".tsx", ".js", ".c", ".h", ".py", ".go"];
    let sources = files
        .iter()
        .filter(|path| SOURCE.iter().any(|e| path.ends_with(e)));
    let sized = sources.filter_map(|path| {
        let meta = std::fs::metadata(Path::new(&repo.info.root).join(path)).ok()?;
        (meta.len() <= 1024 * 1024).then_some((meta.len(), *path))
    });
    if let Some((bytes, path)) = sized.max() {
        let request = SyntaxRequest {
            path: path.to_string(),
            version: FileVersion::Worktree,
            first: 1,
            count: 256,
        };
        println!(
            "colors of {path} ({} KiB): {}",
            bytes / 1024,
            time(5, || {
                load_syntax_colors(&backend, &repo.info, &ColorCache::default(), &request).unwrap();
            })
        );
        let cache = ColorCache::default();
        println!(
            "a block of it, colored before: {}",
            time(20, || {
                load_syntax_colors(&backend, &repo.info, &cache, &request).unwrap();
            })
        );
    }

    let snapshot = load_snapshot(&backend, &repo.info).unwrap();
    let Some(largest) = snapshot
        .files
        .iter()
        .max_by_key(|f| f.additions.unwrap_or(0) + f.deletions.unwrap_or(0))
    else {
        println!("diff: no changed file");
        return;
    };
    let request: FileDiffRequest = serde_json::from_value(json!({
        "path": largest.path,
        "origPath": largest.orig_path,
        "area": largest.area,
    }))
    .unwrap();
    println!(
        "diff of {} ({:?}): {}",
        largest.path,
        largest.area,
        time(20, || {
            load_file_diff(&backend, &repo.info, &request).unwrap();
        })
    );
}

/// This process's CPU time so far, as `ps` reports it (`[[h:]m:]s[.cc]`).
fn cpu_time() -> Duration {
    let pid = std::process::id().to_string();
    let out = Command::new("ps")
        .args(["-o", "cputime=", "-p", &pid])
        .output()
        .unwrap();
    let text = String::from_utf8_lossy(&out.stdout);
    let seconds = text.trim().split(':').fold(0.0, |total, part| {
        total * 60.0 + part.parse::<f64>().unwrap()
    });
    Duration::from_secs_f64(seconds)
}

/// Syntax colors while an agent writes the file on screen: written every 250 ms (the
/// debouncer's batches during a burst, more often than the watcher reports), and after each write the block on screen, at the end of
/// the file, asked for as the viewer does when a change invalidates it, without waiting for
/// the last answer. An answer shows only if it comes before the next write (the viewer drops
/// the others). Two edits: a line changed in the middle, a line added near the top.
/// `SIDEKYK_BENCH_FILE=/path/to/file cargo test --release syntax_colors_while_written -- --ignored --nocapture`
#[test]
#[ignore = "benchmark, needs SIDEKYK_BENCH_FILE"]
fn syntax_colors_while_written() {
    const WRITES: usize = 20;
    const EVERY: Duration = Duration::from_millis(250);
    let source = std::env::var("SIDEKYK_BENCH_FILE").expect("SIDEKYK_BENCH_FILE is set");
    let source = Path::new(&source);
    let name = source.file_name().unwrap().to_str().unwrap().to_string();
    let original: Vec<String> = std::fs::read_to_string(source)
        .unwrap()
        .lines()
        .map(String::from)
        .collect();
    let dir = scratch_repo();
    let backend = std::sync::Arc::new(LocalFolderBackend::default());
    let repo = resolve_repository(&*backend, dir.path()).unwrap().info;
    let root = Path::new(&repo.root).to_path_buf();
    // the block of the last screen of the file
    let first = original.len().saturating_sub(40) / 256 * 256 + 1;
    let request = SyntaxRequest {
        path: name.clone(),
        version: FileVersion::Worktree,
        first: first as u32,
        count: 256,
    };

    type Edit = fn(&mut Vec<String>, usize);
    let edits: [(&str, Edit); 2] = [
        ("a line changed in the middle", |lines, i| {
            let middle = lines.len() / 2;
            lines[middle] = format!("// edit {i}");
        }),
        ("a line added near the top", |lines, i| {
            let at = lines.len() / 10;
            lines.insert(at, format!("// edit {i}"));
        }),
    ];
    for (edit_name, edit) in edits {
        let cache = std::sync::Arc::new(ColorCache::default());
        let mut lines = original.clone();
        write(&root, &name, &format!("{}\n", lines.join("\n")));
        let started = Instant::now();
        load_syntax_colors(&*backend, &repo, &cache, &request).unwrap();
        let cold = started.elapsed();

        let cpu = cpu_time();
        let burst = Instant::now();
        let mut asks = Vec::new();
        for i in 0..WRITES {
            edit(&mut lines, i);
            let expected: Vec<u64> = lines
                .iter()
                .skip(first - 1)
                .take(256)
                .map(|line| u64::from(line_check(line)))
                .collect();
            write(&root, &name, &format!("{}\n", lines.join("\n")));
            let written = Instant::now();
            let (backend, cache, repo, request) = (
                backend.clone(),
                cache.clone(),
                repo.clone(),
                request.clone(),
            );
            asks.push(std::thread::spawn(move || {
                let colors = load_syntax_colors(&*backend, &repo, &cache, &request).unwrap();
                let answered = written.elapsed();
                let colors = serde_json::to_value(colors).unwrap();
                let checks: Vec<u64> = colors["lines"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|line| line["check"].as_u64().unwrap())
                    .collect();
                // the colors of this version, not of a newer one read again
                (answered, checks == expected)
            }));
            std::thread::sleep(EVERY.saturating_sub(written.elapsed()));
        }
        let answers: Vec<_> = asks.into_iter().map(|ask| ask.join().unwrap()).collect();
        let cpu = cpu_time() - cpu;
        let wall = burst.elapsed();

        let in_time = answers[..WRITES - 1]
            .iter()
            .filter(|&&(time, own)| own && time < EVERY)
            .count();
        let (last, last_own) = answers[WRITES - 1];
        let mut times: Vec<_> = answers.iter().map(|&(time, _)| time).collect();
        times.sort();
        println!(
            "{name} ({} lines), {edit_name}: first colors {cold:.0?}; shown {in_time}/{} \
             answers; answer median {:.0?}, max {:.0?}; colors {:.0?} after the last \
             write{}; CPU {:.2} s in {:.2} s",
            original.len(),
            WRITES - 1,
            times[WRITES / 2],
            times[WRITES - 1],
            last,
            if last_own {
                ""
            } else {
                " (of another version)"
            },
            cpu.as_secs_f64(),
            wall.as_secs_f64(),
        );
    }
}
