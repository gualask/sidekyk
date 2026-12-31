//! MCP discovery and both protocol lifecycles stay local to the stdio process.
mod catalog;

use std::borrow::Cow;
use std::ffi::OsString;
use std::future::Future;

use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation,
    ListToolsResult, PaginatedRequestParams, PromptMessage, ProtocolVersion, Role,
    ServerCapabilities, ServerConfig,
};
use rmcp::service::RequestContext;
use rmcp::transport::{async_rw::AsyncRwTransport, stdio_pipes};
use rmcp::{ErrorData, RoleServer, ServerHandler, ServiceExt};
use serde_json::{json, Value};

use self::catalog::{catalog, INSTRUCTIONS};
use crate::notes::application::{Bridge, Request, REQUEST_LIMIT};
use sidekyk_core::notes::domain::agents::{Failure, Operation, Outcome, Reply};
use sidekyk_core::shared::mcp::{SERVER_NAME, STDIO_FLAG};

/// Whether the app is started as the server; the flag with anything beside it is refused.
pub(crate) fn launch(args: &[OsString]) -> Result<bool, ()> {
    let is_flag = |arg: &OsString| {
        let name = arg.to_str().and_then(|arg| arg.split('=').next());
        name == Some(STDIO_FLAG)
    };
    match args {
        [flag] if flag == STDIO_FLAG => Ok(true),
        _ if args.iter().any(is_flag) => Err(()),
        _ => Ok(false),
    }
}

pub(crate) fn run<F, Fut>(call: F)
where
    F: Fn(Request) -> Fut + Send + Sync + 'static,
    Fut: Future<Output = Outcome> + Send + 'static,
{
    let Ok(runtime) = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    else {
        return;
    };
    runtime.block_on(async move {
        let (input, output) = stdio_pipes();
        let transport = AsyncRwTransport::<RoleServer, _, _>::new(input, output)
            .with_max_line_length(REQUEST_LIMIT);
        let directory = std::env::current_dir()
            .ok()
            .filter(|path| path.to_str().is_some());
        let bridge = Bridge::new(directory, call);
        if let Ok(service) = bridge.serve(transport).await {
            let _ = service.waiting().await;
        }
    });
}

/// What a call asks, with the project it names. The core says whether the tool takes one.
fn decode(params: CallToolRequestParams) -> Result<(Option<String>, Operation), Failure> {
    let mut arguments = params.arguments.unwrap_or_default();
    let project_id = match arguments.remove("projectId") {
        None => None,
        Some(Value::String(id)) => Some(id),
        Some(_) => return Err(Failure::invalid("projectId is a string")),
    };
    let call = json!({"name": params.name, "arguments": arguments});
    let operation = serde_json::from_value(call).map_err(|e| Failure::invalid(e.to_string()))?;
    Ok((project_id, operation))
}

fn result(reply: Result<Reply, Failure>) -> CallToolResponse {
    match reply {
        Ok(Reply::Text(text)) => CallToolResult::success(vec![ContentBlock::text(text)]),
        Ok(Reply::Image(kind, bytes)) => CallToolResult::success(vec![
            PromptMessage::new_image(Role::User, &bytes, kind.mime(), None, None).content,
        ]),
        Err(reason) => CallToolResult::error(vec![ContentBlock::text(reason.to_string())]),
    }
    .into()
}

impl<F, Fut> ServerHandler for Bridge<F>
where
    F: Fn(Request) -> Fut + Send + Sync + 'static,
    Fut: Future<Output = Outcome> + Send + 'static,
{
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(SERVER_NAME, env!("CARGO_PKG_VERSION")))
            .with_protocol_version(ProtocolVersion::V_2025_11_25)
            .with_instructions(INSTRUCTIONS)
    }
    fn supported_protocol_versions(&self) -> Cow<'static, [ProtocolVersion]> {
        Cow::Borrowed(&[ProtocolVersion::V_2026_07_28, ProtocolVersion::V_2025_11_25])
    }
    async fn list_tools(
        &self,
        _: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        Ok(ListToolsResult::with_all_items(catalog()))
    }
    async fn call_tool(
        &self,
        params: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let name = params.name.clone();
        let (project_id, operation) = match decode(params) {
            Ok(call) => call,
            // Wrong arguments are the tool's own answer: the model reads it and corrects itself.
            Err(reason) if catalog().iter().any(|tool| tool.name == name) => {
                return Ok(result(Err(reason)));
            }
            Err(_) => {
                return Err(ErrorData::invalid_params(
                    format!("Unknown tool: {name}"),
                    None,
                ));
            }
        };
        let answer = tokio::select! {
            biased;
            _ = context.ct.cancelled() => Err(Failure::Cancelled),
            answer = self.invoke(project_id, operation) => answer,
        };
        Ok(result(answer))
    }
}

#[cfg(test)]
mod tests;
