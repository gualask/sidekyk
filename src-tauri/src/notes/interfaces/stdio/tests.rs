use super::*;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, DuplexStream};

#[test]
fn only_the_standalone_mcp_flag_starts_stdio() {
    let parse = |args: &[&str]| launch(&args.iter().map(OsString::from).collect::<Vec<_>>());
    assert_eq!(parse(&["."]), Ok(false));
    assert_eq!(parse(&["--mcp"]), Ok(true));
    for args in [
        vec!["--mcp", "--project", "0123456789abcdef"],
        vec!["--project", "abc"],
        vec![".", "--mcp"],
        vec!["--mcp", "--project", "/tmp"],
        vec!["--mcp=1"],
    ] {
        assert!(parse(&args).is_err());
    }
}

struct Client {
    wire: BufReader<DuplexStream>,
    modern: bool,
    id: u64,
}

impl Client {
    async fn request(&mut self, method: &str, mut params: Value) -> Value {
        self.id += 1;
        if self.modern {
            params["_meta"] = json!({
                "io.modelcontextprotocol/protocolVersion":"2026-07-28",
                "io.modelcontextprotocol/clientInfo":{"name":"test","version":"1"},
                "io.modelcontextprotocol/clientCapabilities":{}
            });
        }
        let message = json!({"jsonrpc":"2.0","id":self.id,"method":method,"params":params});
        self.wire
            .write_all(format!("{message}\n").as_bytes())
            .await
            .unwrap();
        let mut line = String::new();
        self.wire.read_line(&mut line).await.unwrap();
        let reply: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(reply["id"], self.id);
        reply
    }

    async fn call(&mut self, name: &str) -> Value {
        self.request("tools/call", json!({"name":name,"arguments":{}}))
            .await
    }
}

async fn session(modern: bool) {
    let (client, server) = tokio::io::duplex(8192);
    let mut client = Client {
        wire: BufReader::new(client),
        modern,
        id: 0,
    };
    let (input, output) = tokio::io::split(server);
    let bridge = Bridge::new(None, |request: Request| async move {
        match request.operation {
            Operation::ListProjects { .. } => Ok(Reply::Text("catalog".into())),
            Operation::ListLists { .. } => request
                .project_id
                .map(Reply::Text)
                .ok_or(Failure::Unavailable),
            _ => panic!(),
        }
    });
    let task = tokio::spawn(async move {
        let wire = AsyncRwTransport::<RoleServer, _, _>::new(input, output);
        let service = bridge.serve(wire).await.unwrap();
        service.waiting().await.unwrap();
    });
    if modern {
        let discovery = client.request("server/discover", json!({})).await;
        assert_eq!(
            discovery["result"]["supportedVersions"],
            json!(["2026-07-28", "2025-11-25"])
        );
    } else {
        let init = client.request("initialize",json!({
            "protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1"}
        })).await;
        assert_eq!(init["result"]["protocolVersion"], "2025-11-25");
        let notification = json!({"jsonrpc":"2.0","method":"notifications/initialized"});
        client
            .wire
            .write_all(format!("{notification}\n").as_bytes())
            .await
            .unwrap();
    }
    let catalog = client.request("tools/list", json!({})).await;
    let tools = catalog["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 7);
    for tool in tools {
        assert_eq!(
            tool["inputSchema"]["properties"]["projectId"].is_object(),
            tool["name"] != "list_projects"
        );
    }
    let invalid = client.call("get_notes").await;
    assert_eq!(invalid["error"]["code"], -32602);
    for (name, id) in [("list_projects", json!("bad")), ("list_lists", json!(5))] {
        let reply = client
            .request(
                "tools/call",
                json!({"name":name, "arguments":{"projectId":id}}),
            )
            .await;
        assert_eq!(reply["error"]["code"], -32602);
    }
    let projects = client.call("list_projects").await;
    assert_eq!(projects["result"]["content"][0]["text"], "catalog");
    let missing = client.call("list_lists").await;
    assert_eq!(missing["result"]["isError"], true);
    assert_eq!(
        missing["result"]["content"][0]["text"],
        Failure::Unavailable.to_string()
    );
    for id in ["first", "second"] {
        let reply = client
            .request(
                "tools/call",
                json!({"name":"list_lists", "arguments":{"projectId":id}}),
            )
            .await;
        assert_eq!(reply["result"]["content"][0]["text"], id);
    }
    drop(client);
    task.await.unwrap();
}

#[tokio::test]
async fn both_protocols_allow_project_selection_per_call_and_stop_at_eof() {
    for modern in [true, false] {
        tokio::time::timeout(Duration::from_secs(5), session(modern))
            .await
            .unwrap();
    }
}

/// Fill even optional arguments. Serializing the decoded operation back catches
/// optional properties that disappeared from discovery, in either direction.
#[test]
fn advertised_arguments_match_the_operation_contract() {
    let tools = catalog();
    let names = tools
        .iter()
        .map(|t| t.name.as_ref())
        .collect::<std::collections::BTreeSet<_>>();
    assert_eq!(names.len(), 7);
    for tool in &tools {
        let schema = &tool.input_schema;
        assert_eq!(schema["additionalProperties"], false);
        let fields = schema["properties"].as_object().unwrap();
        let args: serde_json::Map<_, _> = fields
            .iter()
            .map(|(key, field)| (key.clone(), sample(field)))
            .collect();
        let parse =
            |values| decode(CallToolRequestParams::new(tool.name.clone()).with_arguments(values));
        let (project, operation) = parse(args.clone()).unwrap();
        assert_eq!(
            operation.accepts_project(),
            fields.contains_key("projectId")
        );
        let mut wire = serde_json::to_value(operation).unwrap();
        assert_eq!(wire["name"], tool.name.as_ref());
        if let Some(id) = project {
            wire["arguments"]["projectId"] = id.into();
        }
        assert_eq!(wire["arguments"], json!(args), "{}", tool.name);
        let required = schema["required"].as_array().unwrap();
        assert!(required
            .iter()
            .all(|key| fields.contains_key(key.as_str().unwrap())));
        for (key, field) in fields {
            let mut omitted = args.clone();
            omitted.remove(key);
            let missing = parse(omitted);
            assert_eq!(
                missing.is_err(),
                required.contains(&json!(key)),
                "{} {key}",
                tool.name
            );
            if let Some(values) = field["enum"].as_array() {
                let (_, defaults) = missing.unwrap();
                let expected = match key.as_str() {
                    "status" => "open",
                    "size" => "preview",
                    other => panic!("missing default for {other}"),
                };
                assert_eq!(
                    serde_json::to_value(defaults).unwrap()["arguments"][key],
                    expected
                );
                for value in values {
                    let mut variant = args.clone();
                    variant.insert(key.clone(), value.clone());
                    let (_, decoded) = parse(variant).unwrap();
                    assert_eq!(
                        &serde_json::to_value(decoded).unwrap()["arguments"][key],
                        value
                    );
                }
            }
        }
    }
}

fn sample(field: &Value) -> Value {
    match field["type"].as_str().unwrap() {
        "string" => field["enum"]
            .as_array()
            .map_or_else(|| json!("sample"), |v| v[0].clone()),
        "boolean" => json!(true),
        "integer" => {
            assert_eq!(field["minimum"], 1);
            assert_eq!(field["maximum"], MAX_ROWS);
            assert_eq!(field["default"], DEFAULT_ROWS);
            field["default"].clone()
        }
        other => panic!("missing sample for {other}"),
    }
}
