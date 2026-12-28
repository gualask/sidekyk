//! Exercise the real executable with inherited pipes, including on headless CI.
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::{json, Value};

#[test]
fn discovery_over_stdio_needs_no_desktop_and_exits_on_eof() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_sidekyk"))
        .arg("--mcp")
        .current_dir(env!("CARGO_MANIFEST_DIR"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut input = child.stdin.take().unwrap();
    let output = child.stdout.take().unwrap();
    // Closing stdin after the reply also checks EOF handling. Keep the child
    // handle here so a broken launch cannot leave CI blocked on a pipe.
    let (send, receive) = mpsc::channel();
    let read = std::thread::spawn(move || {
        let request = json!({
            "jsonrpc": "2.0", "id": 1, "method": "tools/list",
            "params": {"_meta": {
                "io.modelcontextprotocol/protocolVersion": "2026-07-28",
                "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"},
                "io.modelcontextprotocol/clientCapabilities": {}
            }}
        });
        writeln!(input, "{request}").unwrap();
        let mut lines = BufReader::new(output.take(32 * 1024)).lines();
        let reply = lines.next().unwrap().unwrap();
        drop(input);
        assert!(lines.next().is_none());
        let _ = send.send(reply);
    });
    let reply = receive.recv_timeout(Duration::from_secs(10));
    if reply.is_err() {
        let _ = child.kill();
    }
    let status = child.wait().unwrap();
    read.join().unwrap();
    assert!(status.success());
    let reply: Value = serde_json::from_str(&reply.unwrap()).unwrap();
    assert_eq!(reply["id"], 1);
    let names = reply["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tool| tool["name"].as_str().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(
        names,
        [
            "list_projects",
            "list_lists",
            "list_todos",
            "get_todo",
            "get_image",
            "create_todo",
            "set_todo_done"
        ]
    );
    let mut error = [0];
    assert_eq!(child.stderr.unwrap().read(&mut error).unwrap(), 0);
}
