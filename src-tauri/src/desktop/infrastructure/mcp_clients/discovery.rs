//! A desktop launch can inherit a minimal PATH. Include common user and package manager
//! locations for the clients and for the Node interpreter their launchers may need.

use std::env;
use std::path::{Path, PathBuf};

use anyhow::{ensure, Context};
use sidekyk_core::settings::domain::McpClient;

use super::ClientCli;

pub(super) fn config_variable(client: McpClient) -> &'static str {
    match client {
        McpClient::Codex => "CODEX_HOME",
        McpClient::ClaudeCode => "CLAUDE_CONFIG_DIR",
    }
}

impl ClientCli {
    pub(crate) fn find(client: McpClient) -> anyhow::Result<Option<Self>> {
        let home = env::home_dir()
            .filter(|p| p.is_absolute())
            .context("no home directory")?;
        let dirs = search_dirs(&home);
        let Some((program, script)) = find_program(&dirs, client) else {
            return Ok(None);
        };
        let config_dir = env::var_os(config_variable(client))
            .filter(|s| !s.is_empty())
            .map(PathBuf::from);
        ensure!(
            config_dir.as_ref().is_none_or(|dir| dir.is_absolute()),
            "relative MCP client configuration directory"
        );
        Ok(Some(Self {
            client,
            program,
            script,
            path: env::join_paths(dirs)?,
            home,
            config_dir,
        }))
    }
}

fn search_dirs(home: &Path) -> Vec<PathBuf> {
    let mut dirs: Vec<_> = env::split_paths(&env::var_os("PATH").unwrap_or_default())
        .filter(|dir| dir.is_absolute() && !dir.ends_with("node_modules/.bin"))
        .collect();
    dirs.extend(
        [".local/bin", ".volta/bin", ".npm-global/bin", ".bun/bin"].map(|dir| home.join(dir)),
    );
    #[cfg(unix)]
    dirs.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].map(PathBuf::from));
    #[cfg(windows)]
    if let Some(app_data) = env::var_os("APPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
    {
        dirs.push(app_data.join("npm"));
    }
    dirs
}

fn find_program(dirs: &[PathBuf], client: McpClient) -> Option<(PathBuf, Option<PathBuf>)> {
    let name = match client {
        McpClient::Codex => "codex",
        McpClient::ClaudeCode => "claude",
    };
    let binary = format!("{name}{}", env::consts::EXE_SUFFIX);
    if let Some(program) = dirs
        .iter()
        .map(|dir| dir.join(&binary))
        .find(|p| executable(p))
    {
        return Some((program, None));
    }
    #[cfg(windows)]
    {
        npm_program(dirs, client)
    }
    #[cfg(not(windows))]
    None
}

/// Run the Node entry point directly. A .cmd shim would pass the executable path to a shell.
#[cfg(windows)]
fn npm_program(dirs: &[PathBuf], client: McpClient) -> Option<(PathBuf, Option<PathBuf>)> {
    let entry = match client {
        McpClient::Codex => "node_modules/@openai/codex/bin/codex.js",
        McpClient::ClaudeCode => "node_modules/@anthropic-ai/claude-code/cli.js",
    };
    let find = |name: &str| dirs.iter().map(|dir| dir.join(name)).find(|p| p.is_file());
    Some((find("node.exe")?, Some(find(entry)?)))
}

fn executable(path: &Path) -> bool {
    let Ok(metadata) = path.metadata() else {
        return false;
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o111 == 0 {
            return false;
        }
    }
    metadata.is_file()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_user_install_is_found_even_with_a_minimal_launcher_path() {
        let home = tempfile::tempdir().unwrap();
        let bin = home.path().join(".local/bin");
        std::fs::create_dir_all(&bin).unwrap();
        let dirs: Vec<_> = search_dirs(home.path())
            .into_iter()
            .filter(|dir| dir.starts_with(home.path()))
            .collect();
        assert!(find_program(&dirs, McpClient::ClaudeCode).is_none());
        let program = bin.join(format!("claude{}", env::consts::EXE_SUFFIX));
        std::fs::write(&program, "").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert!(find_program(&dirs, McpClient::ClaudeCode).is_none());
            std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o700)).unwrap();
        }
        assert_eq!(
            find_program(&dirs, McpClient::ClaudeCode),
            Some((program, None))
        );
        assert!(find_program(&dirs, McpClient::Codex).is_none());
    }

    #[cfg(windows)]
    #[test]
    fn npm_uses_node_and_the_script_without_a_command_shell() {
        let dir = tempfile::tempdir().unwrap();
        let bin = dir.path();
        let script = bin.join("node_modules/@openai/codex/bin/codex.js");
        std::fs::create_dir_all(script.parent().unwrap()).unwrap();
        std::fs::write(&script, "").unwrap();
        let node = bin.join("node.exe");
        std::fs::write(&node, "").unwrap();
        assert_eq!(
            find_program(&[bin.into()], McpClient::Codex),
            Some((node, Some(script)))
        );
    }
}
