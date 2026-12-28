//! The supported clients and changes Sidekyk may make to a user registration.

use serde::{Deserialize, Serialize};

/// The only local clients the desktop can configure. The page never supplies a command or path.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum McpClient {
    Codex,
    ClaudeCode,
}

/// Registration in this user's client, independent of the desktop's access switch.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum McpClientStatus {
    CliMissing,
    Available,
    Installed,
    /// Points at this executable but belongs to the user.
    Manual,
    /// Another command already owns the name.
    Conflict,
}

impl McpClientStatus {
    /// A removal stays possible when access is off. Other registrations belong to the user.
    pub fn target(self, enabled: bool) -> Option<Self> {
        match self {
            Self::Available if enabled => Some(Self::Installed),
            Self::Installed => Some(Self::Available),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcp_clients_accept_only_known_names_and_report_registration() {
        for (name, client) in [
            ("codex", McpClient::Codex),
            ("claudeCode", McpClient::ClaudeCode),
        ] {
            assert_eq!(
                serde_json::from_value::<McpClient>(name.into()).unwrap(),
                client
            );
        }
        assert!(serde_json::from_value::<McpClient>("arbitrary".into()).is_err());
        use McpClientStatus::*;
        assert_eq!(
            serde_json::to_value([CliMissing, Available, Installed, Manual, Conflict]).unwrap(),
            serde_json::json!(["cliMissing", "available", "installed", "manual", "conflict"])
        );
    }

    #[test]
    fn only_a_managed_entry_can_be_removed_even_with_access_off() {
        use McpClientStatus::*;
        for enabled in [false, true] {
            for status in [CliMissing, Conflict, Manual] {
                assert_eq!(status.target(enabled), None);
            }
            assert_eq!(Installed.target(enabled), Some(Available));
        }
        assert_eq!(Available.target(false), None);
        assert_eq!(Available.target(true), Some(Installed));
    }
}
