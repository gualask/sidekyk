//! The helper installed and started on a Linux machine the app reaches only by starting processes
//! there: a WSL distro (`wsl.exe`), or a container (`docker exec`), as the container fixture is
//! (`docs/features/wsl-helper.md`).

use std::hash::{DefaultHasher, Hasher};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::Duration;

use anyhow::Context;

use crate::project_folder::infrastructure::helper::{SERVE_COMMAND, VERSION_COMMAND};
use crate::shared::infrastructure::process;

/// Where the helper is installed, under the machine's user's home.
pub const SERVER_DIR: &str = ".sidekyk-server";
/// The start of an installed helper's name (`installed_name`).
const HELPER_PREFIX: &str = "sidekyk-agent-";
/// The machine may start first (a stopped WSL distro) before it runs anything.
const START_TIMEOUT: Duration = Duration::from_secs(60);
const MAX_OUTPUT: usize = 64 * 1024;

/// The script that installs the helper: `$1` the folder, `$2` the helper's name. `bring` writes its
/// bytes to `$tmp`, a temporary name (`.<name>.<pid>`, as `is_helper_file` knows it), so a copy cut
/// short is never taken for the helper.
fn install_script(bring: &str) -> String {
    format!(
        r#"set -e; mkdir -p "$1"; tmp="$1/.$2.$$"; {bring}; chmod 755 "$tmp"; mv -f "$tmp" "$1/$2""#
    )
}

/// Brings the helper from stdin.
const FROM_STDIN: &str = r#"cat > "$tmp""#;

/// A Linux machine the app reaches by starting a process there.
pub trait LinuxMachine: Send + Sync {
    /// How messages and the log name it.
    fn name(&self) -> &str;

    /// `program` started there from its user's home, with no shell, its arguments to add; a path
    /// from the home is found. Stdout and stderr piped.
    fn command(&self, program: &str) -> Command;

    /// A step of `sh` that copies `file` (this machine's) to `$tmp` there, faster than through
    /// stdin, if the machine has one, and how it names the file, its `$3`; it fails when it cannot,
    /// and stdin is used.
    fn copy(&self, _file: &Path) -> Option<(&'static str, String)> {
        None
    }
}

/// The helper to install on Linux machines: this machine's copy of it.
pub struct LinuxHelper {
    file: PathBuf,
    /// Made from its content, so a build is never taken for another.
    name: OnceLock<String>,
}

impl LinuxHelper {
    pub fn new(file: PathBuf) -> Self {
        Self {
            file,
            name: OnceLock::new(),
        }
    }

    /// The command that starts the helper on `machine` to serve, installed there first if it is
    /// not.
    pub fn serve(&self, machine: &dyn LinuxMachine) -> anyhow::Result<Command> {
        let mut command = machine.command(&self.installed(machine)?);
        command.arg(SERVE_COMMAND);
        Ok(command)
    }

    fn name(&self) -> anyhow::Result<&str> {
        if let Some(name) = self.name.get() {
            return Ok(name);
        }
        let bytes = std::fs::read(&self.file)
            .with_context(|| format!("could not read the helper at {}", self.file.display()))?;
        Ok(self.name.get_or_init(|| installed_name(&bytes)))
    }

    /// The helper on `machine`, installed first if it is not there, as a path from its home.
    fn installed(&self, machine: &dyn LinuxMachine) -> anyhow::Result<String> {
        let name = self.name()?;
        let path = format!("{SERVER_DIR}/{name}");
        if runs(machine, &path)? {
            return Ok(path);
        }
        tracing::info!(machine = machine.name(), name, "installing the helper");
        self.install(machine, name)?;
        // one that cannot run there (another architecture, a home mounted noexec) is not copied
        // again at every start
        anyhow::ensure!(
            runs(machine, &path)?,
            "the helper installed in {} does not run there",
            machine.name()
        );
        Ok(path)
    }

    fn install(&self, machine: &dyn LinuxMachine, name: &str) -> anyhow::Result<()> {
        let run = |bring: &str, file: Option<String>, input: Option<&[u8]>| {
            let mut install = machine.command("sh");
            install
                .args(["-c", &install_script(bring), "sidekyk-install"])
                .args([SERVER_DIR, name])
                .args(file);
            process::run(&mut install, input, MAX_OUTPUT, START_TIMEOUT)
                .with_context(|| format!("{} did not answer", machine.name()))
        };
        if let Some((copy, file)) = machine.copy(&self.file) {
            let copied = run(copy, Some(file), None)?;
            if copied.code == 0 {
                return Ok(());
            }
            tracing::info!(
                stderr = copied.stderr,
                "the helper could not be copied: streaming it"
            );
        }
        let bytes = std::fs::read(&self.file)?;
        let streamed = run(FROM_STDIN, None, Some(&bytes))?;
        anyhow::ensure!(
            streamed.code == 0,
            "could not install the helper in {}: {}",
            machine.name(),
            streamed.stderr.trim()
        );
        Ok(())
    }
}

/// Whether the helper at `path` (from the home) runs on `machine`: its name says which build it is.
fn runs(machine: &dyn LinuxMachine, path: &str) -> anyhow::Result<bool> {
    let mut version = machine.command(path);
    version.arg(VERSION_COMMAND);
    let output = process::run(&mut version, None, MAX_OUTPUT, START_TIMEOUT)
        .with_context(|| format!("{} did not answer", machine.name()))?;
    Ok(output.code == 0)
}

/// `sidekyk-agent-<hash of its content>`.
fn installed_name(helper: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    hasher.write(helper);
    format!("{HELPER_PREFIX}{:016x}", hasher.finish())
}

/// Whether a file in `SERVER_DIR` is a helper: one installed (`installed_name`), or a copy cut
/// short under its temporary name (`.<name>.<pid>`).
pub fn is_helper_file(name: &str) -> bool {
    name.strip_prefix('.')
        .unwrap_or(name)
        .starts_with(HELPER_PREFIX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_helper_is_installed_under_a_name_from_its_content() {
        let name = installed_name(b"one build");
        assert_eq!(name, installed_name(b"one build"));
        assert_ne!(name, installed_name(b"another build"));
    }

    #[test]
    fn a_helper_is_known_by_its_name_installed_or_cut_short() {
        let name = installed_name(b"one build");
        assert!(is_helper_file(&name));
        assert!(is_helper_file(&format!(".{name}.42")));
        assert!(!is_helper_file("notes"));
    }
}
