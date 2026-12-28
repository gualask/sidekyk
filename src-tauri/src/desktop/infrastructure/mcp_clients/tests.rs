use super::*;
use McpClientStatus::*;

const EXE: &str = "/path with spaces/Sidekyk";

fn output(code: i32, stdout: Value, stderr: &str) -> ProcessOutput {
    ProcessOutput {
        code,
        stdout: stdout.to_string().into_bytes(),
        stderr: stderr.to_string(),
        truncated: false,
    }
}

#[test]
fn codex_requires_an_unambiguous_absence_before_adding() {
    let absent = output(
        1,
        Value::Null,
        "Warning\nError: No MCP server named 'sidekyk' found.\n",
    );
    assert_eq!(codex_status(absent, EXE).unwrap(), Available);
    for failure in [
        output(1, Value::Null, "invalid config: SECRET"),
        output(0, json!({"name": "other"}), ""),
        output(0, json!({"name": "sidekyk"}), ""),
    ] {
        let error = codex_status(failure, EXE).unwrap_err();
        assert!(!format!("{error:#}").contains("SECRET"));
    }
}

#[test]
fn only_our_stdio_registration_is_removable() {
    let server = json!({
        "name":"sidekyk",
        "transport":{"type":"stdio", "command":EXE, "args":["--mcp"], "env":{"SIDEKYK_MANAGED":"1"}}
    });
    let status = |server| codex_status(output(0, server, ""), EXE).unwrap();
    assert_eq!(status(server.clone()), Installed);
    for (field, value, expected) in [
        ("type", json!("http"), Conflict),
        ("command", json!("/elsewhere"), Conflict),
        ("args", json!(["--mcp", "extra"]), Conflict),
        ("env", Value::Null, Manual),
        (
            "env",
            json!({"SIDEKYK_MANAGED":"1", "USER_OPTION":"1"}),
            Manual,
        ),
    ] {
        let mut changed = server.clone();
        changed["transport"][field] = value;
        assert_eq!(status(changed), expected);
    }
}

#[test]
fn claude_reads_only_user_scope_and_refuses_broken_or_oversized_settings() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(".claude.json");
    assert_eq!(claude_status(&path, EXE).unwrap(), Available);
    let status = |config: Value| {
        std::fs::write(&path, config.to_string()).unwrap();
        claude_status(&path, EXE)
    };
    let mut server = json!({"command":EXE, "args":["--mcp"]});
    assert_eq!(
        status(json!({"projects":{"repo":{"mcpServers":{"sidekyk": server}}}})).unwrap(),
        Available
    );
    assert_eq!(
        status(json!({"mcpServers":{"sidekyk": server}})).unwrap(),
        Manual
    );
    server["env"] = json!({"SIDEKYK_MANAGED":"1"});
    assert_eq!(
        status(json!({"mcpServers":{"sidekyk":server}})).unwrap(),
        Installed
    );
    assert_eq!(
        status(json!({"mcpServers":{"sidekyk":{"url":"other"}}})).unwrap(),
        Conflict
    );
    assert!(status(json!({"mcpServers":true})).is_err());
    assert!(status(json!([])).is_err());
    assert!(claude_status(dir.path(), EXE).is_err());
    std::fs::write(&path, "{").unwrap();
    assert!(claude_status(&path, EXE).is_err());
    std::fs::File::create(&path)
        .unwrap()
        .set_len(MAX_CLAUDE_CONFIG + 1)
        .unwrap();
    assert!(claude_status(&path, EXE).is_err());
}

#[cfg(unix)]
fn recording_cli(home: &Path, config_dir: &Path, client: McpClient) -> ClientCli {
    use std::os::unix::fs::PermissionsExt;
    let program = home.join("fake cli");
    std::fs::write(&program, "#!/bin/sh\nprintf '%s\\n' \"$@\" > args\n").unwrap();
    std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o700)).unwrap();
    ClientCli {
        client,
        program,
        script: None,
        home: home.into(),
        path: "/usr/bin:/bin".into(),
        config_dir: Some(config_dir.into()),
    }
}

#[cfg(unix)]
#[test]
fn writes_use_the_user_scope_and_pass_a_path_as_one_argument() {
    let dir = tempfile::tempdir().unwrap();
    let mut cli = recording_cli(dir.path(), dir.path(), McpClient::Codex);
    let args = || std::fs::read_to_string(dir.path().join("args")).unwrap();
    let executable = "/path with $HOME & spaces/Sidekyk";
    cli.change(executable, true, cli.revision().unwrap())
        .unwrap();
    assert_eq!(
        args(),
        format!("mcp\nadd\nsidekyk\n--env\nSIDEKYK_MANAGED=1\n--\n{executable}\n--mcp\n")
    );
    cli.change(executable, false, cli.revision().unwrap())
        .unwrap();
    assert_eq!(args(), "mcp\nremove\nsidekyk\n");
    cli.client = McpClient::ClaudeCode;
    cli.change(executable, true, cli.revision().unwrap())
        .unwrap();
    assert_eq!(args(), format!("mcp\nadd\n--scope\nuser\n--env\nSIDEKYK_MANAGED=1\n--transport\nstdio\nsidekyk\n--\n{executable}\n--mcp\n"));
    cli.change(executable, false, cli.revision().unwrap())
        .unwrap();
    assert_eq!(args(), "mcp\nremove\n--scope\nuser\nsidekyk\n");
}

#[cfg(unix)]
#[test]
fn an_external_edit_during_preflight_stops_the_write_before_launching_the_cli() {
    for (client, name) in [
        (McpClient::Codex, "config.toml"),
        (McpClient::ClaudeCode, ".claude.json"),
    ] {
        let dir = tempfile::tempdir().unwrap();
        let home = tempfile::tempdir().unwrap();
        let cli = recording_cli(home.path(), dir.path(), client);
        let path = dir.path().join(name);
        for (install, bytes) in [(true, "manual entry"), (false, "different server")] {
            let before = cli.revision().unwrap();
            std::fs::write(&path, bytes).unwrap();
            assert!(cli.change(EXE, install, before).is_err());
            assert!(!home.path().join("args").exists());
            assert_eq!(std::fs::read_to_string(&path).unwrap(), bytes);
        }
        let before = cli.revision().unwrap();
        std::fs::remove_file(&path).unwrap();
        assert!(cli.change(EXE, false, before).is_err());
        assert!(!home.path().join("args").exists());
    }
}
