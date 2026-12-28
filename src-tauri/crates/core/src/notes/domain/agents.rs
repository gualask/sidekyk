//! Local MCP operations on the project catalog and project notes.
use super::ImageKind;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
#[serde(
    tag = "name",
    content = "arguments",
    rename_all = "snake_case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Operation {
    ListProjects {
        cursor: Option<String>,
    },
    ListLists {
        cursor: Option<String>,
    },
    ListTodos {
        list_id: String,
        #[serde(default)]
        status: Status,
        query: Option<String>,
        limit: Option<usize>,
        cursor: Option<String>,
    },
    GetTodo {
        id: String,
        cursor: Option<String>,
    },
    GetImage {
        id: String,
        image_id: String,
        #[serde(default)]
        size: Size,
    },
    CreateTodo {
        list_id: String,
        text: String,
    },
    SetTodoDone {
        id: String,
        done: bool,
        revision: String,
    },
}

impl Operation {
    pub fn accepts_project(&self) -> bool {
        !matches!(self, Self::ListProjects { .. })
    }

    pub fn writes(&self) -> bool {
        matches!(self, Self::CreateTodo { .. } | Self::SetTodoDone { .. })
    }
}

#[derive(Clone, Copy, Debug, Default, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    #[default]
    Open,
    Done,
    All,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Size {
    #[default]
    Preview,
    Full,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, thiserror::Error)]
#[serde(rename_all = "camelCase")]
pub enum Failure {
    #[error("Enable MCP in Sidekyk settings to work with project notes.")]
    Disabled,
    #[error("Project unavailable or ambiguous. Call list_projects and pass a projectId.")]
    Unavailable,
    #[error("Item unavailable.")]
    Missing,
    #[error("The card changed. Read it again before setting its state.")]
    Conflict,
    #[error("This card is being edited. Try again after the editor closes.")]
    Editing,
    #[error("Pagination expired. Restart without a cursor.")]
    Cursor,
    #[error("Invalid arguments or note size.")]
    Invalid,
    #[error("Full image is too large. Request the preview.")]
    TooLarge,
    #[error("The saved data could not be read or written. Read again before retrying.")]
    Storage,
    #[error("The request was cancelled or timed out.")]
    Cancelled,
    #[error("Too many requests. Try again later.")]
    Busy,
    #[error("Start Sidekyk and retry.")]
    Offline,
    #[error("The reply was lost. Read before retrying. Do not repeat a create automatically.")]
    Uncertain,
    #[error("Incompatible Sidekyk version. Restart both processes with the same build.")]
    Version,
}

pub const DEFAULT_ROWS: usize = 5;
pub const MAX_ROWS: usize = 20;
pub const MAX_TEXT: usize = 32 * 1024;
// Raw bytes before the bridge encodes them, reserving room for the image block.
pub const MAX_IMAGE: usize = (4 * 1024 * 1024 - 1024) / 4 * 3;

/// How many UTF-8 bytes and image descriptors fit one text reply. Allow for
/// the envelope and both levels of escaping (JSON within a text block).
pub(super) fn text_window(text: &str) -> (usize, usize) {
    let mut end = 0;
    let mut remaining = MAX_TEXT - 512;
    for c in text.chars() {
        let bytes = match c {
            '"' | '\\' => 4,
            c if c < ' ' => 7,
            _ => c.len_utf8(),
        };
        if bytes > remaining {
            break;
        }
        remaining -= bytes;
        end += c.len_utf8();
    }
    (end, MAX_ROWS.min(remaining / 192))
}

#[derive(Debug)]
pub enum Reply {
    Text(String),
    Image(ImageKind, Vec<u8>),
}

impl Reply {
    pub(in crate::notes) fn page(body: serde_json::Value) -> Outcome {
        let text = body.to_string();
        if text.len() > MAX_TEXT {
            return Err(Failure::Invalid);
        }
        Ok(Self::Text(text))
    }
}

pub type Outcome = Result<Reply, Failure>;
