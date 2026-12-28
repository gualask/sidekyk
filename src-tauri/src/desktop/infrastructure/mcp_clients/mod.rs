//! User-scoped MCP registrations. Only the clients' CLIs write their configuration.
//! Never forward command output or configuration to the log or the page: both can hold secrets.

mod discovery;

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};

use anyhow::{ensure, Context};
use serde::Deserialize;
use serde_json::{json, Value};
use sidekyk_core::settings::domain::{McpClient, McpClientStatus};
use sidekyk_core::shared::infrastructure::run_hidden;
use sidekyk_core::shared::mcp::{SERVER_NAME, STDIO_FLAG};
use sidekyk_core::shared::process::ProcessOutput;

use crate::shared::infrastructure::files::read_within;

const MAX_CLI_OUTPUT: usize = 64 * 1024;
const CLI_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_CLAUDE_CONFIG: u64 = 8 * 1024 * 1024;
const MARKER: (&str, &str) = ("SIDEKYK_MANAGED", "1");

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct ConfigRevision(Option<(SystemTime, u64)>);

pub(crate) struct ClientCli {
    client: McpClient,
    program: PathBuf,
    script: Option<PathBuf>,
    path: std::ffi::OsString,
    home: PathBuf,
    config_dir: Option<PathBuf>,
}

impl ClientCli {
    fn run(&self, args: &[&str]) -> anyhow::Result<ProcessOutput> {
        // Never inherit a project's working directory or a relative PATH entry.
        let mut command = Command::new(&self.program);
        command
            .current_dir(&self.home)
            .env("PATH", &self.path)
            .args(&self.script)
            .args(args);
        if let Some(dir) = &self.config_dir {
            command.env(discovery::config_variable(self.client), dir);
        }
        let output = run_hidden(&mut command, MAX_CLI_OUTPUT, CLI_TIMEOUT)?;
        ensure!(!output.truncated, "MCP client output too large");
        Ok(output)
    }

    fn config_path(&self) -> PathBuf {
        match self.client {
            McpClient::Codex => self
                .config_dir
                .clone()
                .unwrap_or_else(|| self.home.join(".codex"))
                .join("config.toml"),
            McpClient::ClaudeCode => self
                .config_dir
                .as_ref()
                .unwrap_or(&self.home)
                .join(".claude.json"),
        }
    }

    /// Catch edits during the preflight read without reading other Codex settings or secrets.
    /// Neither CLI supports a conditional write once started.
    pub(crate) fn revision(&self) -> anyhow::Result<ConfigRevision> {
        match self.config_path().metadata() {
            Ok(meta) => {
                ensure!(meta.is_file(), "invalid MCP configuration file");
                Ok(ConfigRevision(Some((meta.modified()?, meta.len()))))
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(ConfigRevision(None)),
            Err(error) => Err(error.into()),
        }
    }

    pub(crate) fn status(&self, executable: &str) -> anyhow::Result<McpClientStatus> {
        match self.client {
            McpClient::Codex => codex_status(
                self.run(&["mcp", "get", SERVER_NAME, "--json"])?,
                executable,
            ),
            // Claude's 'get' and 'list' can start a server for a health check, even a
            // different program registered under our name. Read only the user entry.
            McpClient::ClaudeCode => claude_status(&self.config_path(), executable),
        }
    }

    pub(crate) fn change(
        &self,
        executable: &str,
        install: bool,
        revision: ConfigRevision,
    ) -> anyhow::Result<()> {
        let marker = format!("{}={}", MARKER.0, MARKER.1);
        let args = change_args(self.client, install, executable, &marker);
        ensure!(
            self.revision()? == revision,
            "MCP configuration changed during the check"
        );
        let output = self.run(&args)?;
        ensure!(output.code == 0, "MCP client refused the change");
        Ok(())
    }
}

fn change_args<'a>(
    client: McpClient,
    install: bool,
    executable: &'a str,
    marker: &'a str,
) -> Vec<&'a str> {
    let mut args = match (client, install) {
        (McpClient::Codex, false) => return vec!["mcp", "remove", SERVER_NAME],
        (McpClient::ClaudeCode, false) => {
            return vec!["mcp", "remove", "--scope", "user", SERVER_NAME]
        }
        (McpClient::Codex, true) => vec!["mcp", "add", SERVER_NAME, "--env", marker],
        (McpClient::ClaudeCode, true) => vec![
            "mcp",
            "add",
            "--scope",
            "user",
            "--env",
            marker,
            "--transport",
            "stdio",
            SERVER_NAME,
        ],
    };
    args.extend(["--", executable, STDIO_FLAG]);
    args
}

fn codex_status(output: ProcessOutput, executable: &str) -> anyhow::Result<McpClientStatus> {
    // A parse error or a policy failure also exits with 1. Only a definite absence
    // permits 'add', which would silently replace an existing server.
    if output.code == 1
        && output.stderr.lines().last().is_some_and(|line| {
            line == format!("Error: No MCP server named '{SERVER_NAME}' found.")
        })
    {
        return Ok(McpClientStatus::Available);
    }
    ensure!(output.code == 0, "could not query the Codex MCP server");
    let server: Value = serde_json::from_slice(&output.stdout)
        .map_err(|_| anyhow::anyhow!("invalid Codex MCP response"))?;
    ensure!(
        server["name"] == SERVER_NAME,
        "unexpected Codex MCP response"
    );
    let transport = server
        .get("transport")
        .context("missing Codex MCP transport")?;
    Ok(classify(transport, executable))
}

fn claude_status(path: &Path, executable: &str) -> anyhow::Result<McpClientStatus> {
    #[derive(Deserialize)]
    struct UserConfig {
        #[serde(rename = "mcpServers", default)]
        servers: serde_json::Map<String, Value>,
    }

    // Opening a pipe would wait for a writer before the byte limit could apply.
    match path.metadata() {
        Ok(meta) => ensure!(meta.is_file(), "invalid Claude Code configuration file"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(McpClientStatus::Available)
        }
        Err(e) => return Err(e.into()),
    }
    let Some(bytes) = read_within(path, MAX_CLAUDE_CONFIG)? else {
        return Ok(McpClientStatus::Available);
    };
    // Serde also accepts a sequence for a struct. Only an object is a user config.
    ensure!(
        bytes.trim_ascii_start().starts_with(b"{"),
        "invalid Claude Code user configuration"
    );
    let config: UserConfig = serde_json::from_slice(&bytes)
        .map_err(|_| anyhow::anyhow!("invalid Claude Code user configuration"))?;
    Ok(config
        .servers
        .get(SERVER_NAME)
        .map_or(McpClientStatus::Available, |server| {
            classify(server, executable)
        }))
}

fn classify(server: &Value, executable: &str) -> McpClientStatus {
    if server.get("type").is_some_and(|kind| kind != "stdio")
        || server["command"] != executable
        || server["args"] != json!([STDIO_FLAG])
    {
        return McpClientStatus::Conflict;
    }
    if server["env"] == json!({(MARKER.0): MARKER.1}) {
        McpClientStatus::Installed
    } else {
        McpClientStatus::Manual
    }
}

#[cfg(test)]
mod tests;
