use super::*;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, DuplexStream};

#[test]
fn only_the_standalone_mcp_flag_starts_stdio() {
    let parse = |args: &[&str]| launch(&args.iter().map(OsString::from).collect::<Vec<_>>());
    assert_eq!(parse(&["."]), Ok(false));
    assert_eq!(parse(&["--mcp"]), Ok(true));
    for args in [&["--mcp", "/tmp"][..], &[".", "--mcp"], &["--mcp=1"]] {
        assert!(parse(args).is_err());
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
            Operation::ListTodos { .. } => request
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
    assert_eq!(tools.len(), 6);
    for tool in tools {
        assert_eq!(
            tool["inputSchema"]["properties"]["projectId"].is_object(),
            tool["name"] != "list_projects"
        );
    }
    // a tool that is not there is the protocol's error, wrong arguments are the tool's answer
    let invalid = client.call("get_notes").await;
    assert_eq!(invalid["error"]["code"], -32602);
    for (name, arguments, reason) in [
        (
            "list_todos",
            json!({"projectId":5}),
            "projectId is a string",
        ),
        ("get_todo", json!({}), "missing field `todoId`"),
    ] {
        let params = json!({"name":name, "arguments":arguments});
        let reply = client.request("tools/call", params).await;
        assert_eq!(reply["result"]["isError"], true);
        assert_eq!(
            reply["result"]["content"][0]["text"],
            format!("Invalid arguments: {reason}.")
        );
    }
    let projects = client.call("list_projects").await;
    assert_eq!(projects["result"]["content"][0]["text"], "catalog");
    let missing = client.call("list_todos").await;
    assert_eq!(missing["result"]["isError"], true);
    assert_eq!(
        missing["result"]["content"][0]["text"],
        Failure::Unavailable.to_string()
    );
    for id in ["first", "second"] {
        let reply = client
            .request(
                "tools/call",
                json!({"name":"list_todos", "arguments":{"projectId":id}}),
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

/// Every argument filled, serializing the decoded operation back catches one that discovery lost,
/// or that the operation did.
#[test]
fn advertised_arguments_match_the_operation_contract() {
    let tools = catalog();
    let names: std::collections::BTreeSet<_> = tools.iter().map(|t| t.name.as_ref()).collect();
    assert_eq!(names.len(), 6);
    for tool in &tools {
        let schema = Value::Object(tool.input_schema.as_ref().clone());
        let decoded = |arguments: &Value| {
            let arguments = arguments.as_object().unwrap().clone();
            let call = CallToolRequestParams::new(tool.name.clone()).with_arguments(arguments);
            let (project, operation) = decode(call)?;
            assert_eq!(
                (operation.accepts_project(), operation.writes()),
                (
                    schema["properties"]["projectId"].is_object(),
                    tool.annotations.as_ref().unwrap().read_only_hint == Some(false)
                )
            );
            let mut wire = serde_json::to_value(operation).unwrap()["arguments"].take();
            if let Some(id) = project {
                wire["projectId"] = id.into();
            }
            Ok::<_, Failure>(wire)
        };
        let whole = sample(&schema);
        assert_eq!(decoded(&whole).unwrap(), whole, "{}", tool.name);
        for argument in arguments(&schema, "") {
            let Argument { at, required, .. } = &argument;
            let mut omitted = whole.clone();
            let (parent, key) = at.rsplit_once('/').unwrap();
            let parent = omitted.pointer_mut(parent).unwrap();
            parent.as_object_mut().unwrap().remove(key).unwrap();
            let without = decoded(&omitted);
            assert_eq!(without.is_err(), *required, "{} {at}", tool.name);
            let Some(values) = argument.schema["enum"].as_array() else {
                continue;
            };
            assert_eq!(
                without.unwrap().pointer(at).unwrap(),
                &argument.schema["default"]
            );
            for value in values {
                let mut variant = whole.clone();
                *variant.pointer_mut(at).unwrap() = value.clone();
                assert_eq!(decoded(&variant).unwrap(), variant, "{} {at}", tool.name);
            }
        }
    }
}

/// An argument of a tool, inside another too, and where a call has it.
struct Argument {
    at: String,
    required: bool,
    schema: Value,
}

fn arguments(schema: &Value, at: &str) -> Vec<Argument> {
    if schema["type"] == "array" {
        return arguments(&schema["items"], &format!("{at}/0"));
    }
    let Some(properties) = schema["properties"].as_object() else {
        return Vec::new();
    };
    assert_eq!(schema["additionalProperties"], false);
    let required = schema["required"].as_array().unwrap();
    assert!(required
        .iter()
        .all(|key| properties.contains_key(key.as_str().unwrap())));
    let mut found = Vec::new();
    for (key, schema) in properties {
        let at = format!("{at}/{key}");
        found.extend(arguments(schema, &at));
        found.push(Argument {
            at,
            required: required.contains(&json!(key)),
            schema: schema.clone(),
        });
    }
    found
}

/// A value for a schema, with everything it can hold.
fn sample(schema: &Value) -> Value {
    match schema["type"].as_str().unwrap() {
        "string" => schema["enum"]
            .as_array()
            .map_or_else(|| json!("sample"), |values| values[0].clone()),
        "integer" => schema["default"].clone(),
        "boolean" => json!(true),
        "array" => json!([sample(&schema["items"])]),
        "object" => {
            let properties = schema["properties"].as_object().unwrap().iter();
            properties
                .map(|(key, schema)| (key.clone(), sample(schema)))
                .collect()
        }
        other => panic!("missing sample for {other}"),
    }
}

/// Clients cut longer texts, may read the start of the instructions alone, and drop every
/// description of a schema past a size.
#[test]
fn every_tool_and_argument_is_described_within_what_clients_read_whole() {
    let purpose = INSTRUCTIONS.split("\n\n").next().unwrap();
    assert!(purpose.len() <= 512 && INSTRUCTIONS.len() <= 2048);
    for tool in catalog() {
        let name = &tool.name;
        let description = tool.description.as_deref().unwrap();
        assert!(description.contains("Use this "), "{name}");
        assert!(description.len() <= 2048, "{name}");
        assert!(tool.title.is_some(), "{name}");
        let schema = Value::Object(tool.input_schema.as_ref().clone());
        assert!(schema.to_string().len() <= 5000, "{name}");
        for Argument { at, schema, .. } in arguments(&schema, "") {
            assert!(schema["description"].is_string(), "{name} {at}");
        }
    }
}
