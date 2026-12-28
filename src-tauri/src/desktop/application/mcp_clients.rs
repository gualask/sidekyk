//! Registrations belong to the desktop session. Reading and changing one client share a
//! lock through verification. A slow client leaves the other client and MCP calls free.

use std::path::Path;
use std::sync::Mutex;

use anyhow::{ensure, Context};
use sidekyk_core::settings::domain::{McpClient, McpClientStatus};
use sidekyk_core::shared::sync::lock;

use super::settings::agent_executable;
use crate::desktop::infrastructure::mcp_clients::ClientCli;

#[derive(Default)]
pub(crate) struct McpClients {
    codex: Mutex<()>,
    claude: Mutex<()>,
}

impl McpClients {
    pub(crate) fn status(&self, client: McpClient) -> anyhow::Result<McpClientStatus> {
        self.with_client(client, ClientCli::status)
    }

    pub(crate) fn set_installed(
        &self,
        client: McpClient,
        install: bool,
        enabled: impl FnOnce() -> bool,
    ) -> anyhow::Result<McpClientStatus> {
        self.with_client(client, |cli, executable| {
            let revision = cli.revision()?;
            reconcile(
                install,
                enabled,
                || cli.status(executable),
                || cli.change(executable, install, revision),
            )
        })
    }

    fn with_client(
        &self,
        client: McpClient,
        run: impl FnOnce(&ClientCli, &str) -> anyhow::Result<McpClientStatus>,
    ) -> anyhow::Result<McpClientStatus> {
        let _guard = lock(match client {
            McpClient::Codex => &self.codex,
            McpClient::ClaudeCode => &self.claude,
        });
        let Some(cli) = ClientCli::find(client)? else {
            return Ok(McpClientStatus::CliMissing);
        };
        let executable = agent_executable()
            .filter(|path| Path::new(path).is_absolute())
            .context("MCP executable unavailable")?;
        run(&cli, &executable)
    }
}

/// A stale button gets the current state. Check access after the potentially slow CLI read.
fn reconcile(
    install: bool,
    enabled: impl FnOnce() -> bool,
    read: impl Fn() -> anyhow::Result<McpClientStatus>,
    write: impl FnOnce() -> anyhow::Result<()>,
) -> anyhow::Result<McpClientStatus> {
    use McpClientStatus::{Available, Installed};
    let current = read()?;
    let requested = if install { Installed } else { Available };
    if current.target(true) != Some(requested) {
        return Ok(current);
    }
    ensure!(current.target(enabled()) == Some(requested), "MCP disabled");
    write()?;
    let actual = read()?;
    ensure!(
        actual == requested,
        "MCP client registration could not be verified"
    );
    Ok(actual)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use McpClientStatus::*;

    #[test]
    fn only_a_fresh_matching_state_allows_a_change() {
        for status in [Manual, Conflict, CliMissing, Installed, Available] {
            for install in [true, false] {
                let allowed = matches!((status, install), (Available, true) | (Installed, false));
                let state = Cell::new(status);
                let result = reconcile(
                    install,
                    || true,
                    || Ok(state.get()),
                    || {
                        assert!(allowed);
                        state.set(if install { Installed } else { Available });
                        Ok(())
                    },
                )
                .unwrap();
                assert_eq!(result != status, allowed);
                assert_eq!(result, state.get());
            }
        }
    }

    #[test]
    fn access_revoked_during_the_read_blocks_install_but_allows_removal() {
        let access = Cell::new(true);
        assert!(reconcile(
            true,
            || access.get(),
            || {
                access.set(false);
                Ok(Available)
            },
            || panic!("installed while disabled")
        )
        .is_err());
        let state = Cell::new(Installed);
        let result = reconcile(
            false,
            || access.get(),
            || Ok(state.get()),
            || {
                state.set(Available);
                Ok(())
            },
        );
        assert_eq!(result.unwrap(), Available);
    }

    #[test]
    fn failed_reads_block_writes_and_an_unverified_write_fails() {
        assert!(reconcile(true, || true, || anyhow::bail!("unreadable"), || panic!()).is_err());
        assert!(reconcile(true, || true, || Ok(Available), || Ok(())).is_err());
        assert!(reconcile(false, || true, || Ok(Installed), || anyhow::bail!("failed")).is_err());
    }
}
