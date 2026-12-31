//! The other helpers installed in the same distro. A hash of its content names each, so nothing
//! says which is older: only the one that serves stays.

use std::path::Path;

use sidekyk_core::projects::infrastructure::machines::linux_helper::{is_helper_file, SERVER_DIR};

/// Run by the helper as it starts: in the folder the app installs it in, every other build and any
/// copy left halfway goes. Elsewhere, such as beside a dev build, nothing.
pub(crate) fn remove_other_helpers(this: &Path) -> std::io::Result<()> {
    let Some(folder) = this
        .parent()
        .filter(|f| f.file_name() == Some(SERVER_DIR.as_ref()))
    else {
        return Ok(());
    };
    for entry in std::fs::read_dir(folder)? {
        let path = entry?.path();
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        if is_helper_file(name) && path != this {
            std::fs::remove_file(&path)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_helper_starting_removes_the_others_only_where_the_app_installs_it() {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path().join(SERVER_DIR);
        std::fs::create_dir(&folder).unwrap();
        for name in [
            "sidekyk-agent-a",
            "sidekyk-agent-b",
            ".sidekyk-agent-b.42",
            "notes",
        ] {
            std::fs::write(folder.join(name), "").unwrap();
        }
        remove_other_helpers(&folder.join("sidekyk-agent-b")).unwrap();
        let mut left: Vec<_> = std::fs::read_dir(&folder)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(left, ["notes", "sidekyk-agent-b"]);

        let beside = home.path().join("sidekyk-agent-c");
        std::fs::write(home.path().join("sidekyk-agent-d"), "").unwrap();
        remove_other_helpers(&beside).unwrap();
        assert!(home.path().join("sidekyk-agent-d").exists());
    }
}
