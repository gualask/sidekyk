//! Static values needed before the first settings read or without a desktop (browser fixtures).
//! Refresh deliberately with SIDEKYK_UPDATE_SETTINGS_CONTRACT=1 and this test alone.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;
use serde_json::{json, ser::PrettyFormatter, Serializer, Value};

use super::contracts::COPY_FIELDS;
use super::{McpClientStatus, Settings};
use crate::shared::mcp::{SERVER_NAME, STDIO_FLAG};

fn view_defaults() -> Value {
    let settings = Settings::default();
    json!({
        "fileView": settings.file_view,
        "diffScrollbar": settings.diff_scrollbar,
        "codeLines": settings.code_lines,
        "copyTemplate": settings.copy_template,
        "commitsPlace": settings.commits_place,
        "repositoryView": settings.repository_view,
        "onlyChanged": settings.only_changed,
        "noteLines": settings.note_lines,
    })
}

fn targets(enabled: bool) -> BTreeMap<String, Option<McpClientStatus>> {
    use McpClientStatus::*;
    [CliMissing, Available, Installed, Manual, Conflict]
        .into_iter()
        .map(|status| {
            let key = json!(status).as_str().unwrap().to_owned();
            (key, status.target(enabled))
        })
        .collect()
}

#[test]
fn frontend_settings_contract() {
    check(
        "shared/settings/contract.json",
        json!({
            "view": view_defaults(),
            "copyFields": BTreeMap::from(COPY_FIELDS),
        }),
    );
    // Load the MCP table only with the settings dialog.
    check(
        "modules/settings/domain/mcp-contract.json",
        json!({
            "server": SERVER_NAME,
            "flag": STDIO_FLAG,
            "enabled": targets(true),
            "disabled": targets(false),
        }),
    );
}

fn check(relative: &str, expected: Value) {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../src")
        .join(relative);
    if std::env::var("SIDEKYK_UPDATE_SETTINGS_CONTRACT").as_deref() == Ok("1") {
        refresh(&path, &expected);
    }
    let actual: Value = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
    assert_eq!(
        actual, expected,
        "refresh {relative} with SIDEKYK_UPDATE_SETTINGS_CONTRACT=1"
    );
}

fn refresh(path: &Path, expected: &Value) {
    let mut bytes = Vec::new();
    let format = PrettyFormatter::with_indent(b"    ");
    expected
        .serialize(&mut Serializer::with_formatter(&mut bytes, format))
        .unwrap();
    bytes.push(b'\n');
    std::fs::write(path, bytes).unwrap();
}
