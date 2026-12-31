//! `wslpath`, run by the helper inside its distro: it costs no `wsl.exe` on Windows' side.

use std::process::{Command, Stdio};
use std::time::Duration;

use anyhow::Context;

use crate::shared::infrastructure::process;

/// It reads no disk: it answers at once, or is stuck.
const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_OUTPUT: usize = 64 * 1024;

/// How this WSL distro names a path of Windows (`wslpath -u`): `/mnt/c/…` for `C:\…` unless the
/// distro mounts drives elsewhere.
pub(crate) fn linux_path(windows: &str) -> anyhow::Result<String> {
    let mut command = Command::new("wslpath");
    command
        .args(["-u", windows])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let output =
        process::run(&mut command, None, MAX_OUTPUT, TIMEOUT).context("could not run wslpath")?;
    anyhow::ensure!(output.code == 0, "wslpath failed: {}", output.stderr.trim());
    let linux = String::from_utf8(output.stdout).context("wslpath wrote no UTF-8")?;
    Ok(linux.trim_end_matches(['\n', '\r']).to_string())
}
