//! What local agents ask over MCP: the projects, and a project's notes as the cards of its boards.
use serde::{Deserialize, Serialize};

use super::{ImageKind, NoteStatus, Place};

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
        status: StatusFilter,
        query: Option<String>,
        limit: Option<usize>,
        cursor: Option<String>,
    },
    GetTodo {
        todo_id: String,
        cursor: Option<String>,
    },
    GetImage {
        todo_id: String,
        image_id: String,
        #[serde(default)]
        size: Size,
    },
    CreateTodos(NewTodos),
    UpdateTodos(TodoChanges),
}

impl Operation {
    pub fn accepts_project(&self) -> bool {
        !matches!(self, Self::ListProjects { .. })
    }

    pub fn writes(&self) -> bool {
        matches!(self, Self::CreateTodos(_) | Self::UpdateTodos(_))
    }
}

/// Cards to add to one list, given by id or by name.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NewTodos {
    pub list_id: Option<String>,
    pub list_name: Option<String>,
    pub todos: Vec<NewTodo>,
    /// The bottom when not given.
    pub place: Option<Place>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NewTodo {
    pub title: String,
    pub description: Option<String>,
    #[serde(default)]
    pub status: NoteStatus,
}

/// Changes to cards: what they share given once, the text of each its own.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TodoChanges {
    pub todos: Vec<TodoChange>,
    pub status: Option<NoteStatus>,
    pub list_id: Option<String>,
    pub list_name: Option<String>,
    pub place: Option<Place>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TodoChange {
    pub id: String,
    pub revision: String,
    pub edit: Option<Edit>,
}

/// `new` in the place of the one passage equal to `old`, or a paragraph more at the end.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Edit {
    pub old: Option<String>,
    pub new: String,
}

/// Which cards a list gives: those not done, all of them, or those of one status.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StatusFilter {
    #[default]
    Open,
    All,
    Todo,
    InProgress,
    Question,
    ToConfirm,
    Done,
}

impl StatusFilter {
    pub const ALL: [Self; 7] = [
        Self::Open,
        Self::All,
        Self::Todo,
        Self::InProgress,
        Self::Question,
        Self::ToConfirm,
        Self::Done,
    ];

    pub(super) fn includes(self, status: NoteStatus) -> bool {
        match self {
            Self::Open => status.is_open(),
            Self::All => true,
            one => one == status.into(),
        }
    }
}

impl From<NoteStatus> for StatusFilter {
    fn from(status: NoteStatus) -> Self {
        match status {
            NoteStatus::Todo => Self::Todo,
            NoteStatus::InProgress => Self::InProgress,
            NoteStatus::Question => Self::Question,
            NoteStatus::ToConfirm => Self::ToConfirm,
            NoteStatus::Done => Self::Done,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Size {
    #[default]
    Preview,
    Full,
}

impl Size {
    pub const ALL: [Self; 2] = [Self::Preview, Self::Full];
}

/// Why a call is refused, told to the model: what is wrong, and what to do about it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, thiserror::Error)]
#[serde(rename_all = "camelCase")]
pub enum Failure {
    #[error("MCP is off in Sidekyk. Ask the user to enable it in Sidekyk's settings.")]
    Disabled,
    #[error("Project unavailable or ambiguous. Call list_projects and pass a projectId.")]
    Unavailable,
    /// The id of a list, a card or an image.
    #[error("{0} is not in this project. It may be gone, or in another project: check projectId and list again.")]
    Missing(String),
    /// The card's id, as in the next two.
    #[error("Card {0} changed after that revision, so nothing was changed. Read it again.")]
    Conflict(String),
    #[error(
        "The user is editing card {0}, so nothing was changed. Try again after the editor closes."
    )]
    Editing(String),
    #[error("old must match exactly one passage in the title or the description of card {0}. Read it again and copy a longer passage.")]
    Passage(String),
    #[error(
        "The cursor expired: the notes or the arguments changed. Start again without a cursor."
    )]
    Cursor,
    /// The rule the arguments break.
    #[error("Invalid arguments: {0}.")]
    Invalid(String),
    #[error("The full image is too large for a reply. Ask for the preview.")]
    TooLarge,
    #[error("The saved data could not be read or written. Read again before retrying.")]
    Storage,
    #[error("The request was cancelled or timed out.")]
    Cancelled,
    #[error("Sidekyk did not answer in time. Wait a moment, then try again.")]
    NoAnswer,
    #[error("Sidekyk is not running. Ask the user to start it, then try again.")]
    Offline,
    #[error("The reply was lost and the change may have been saved. List or read the cards again before retrying.")]
    Uncertain,
    #[error("This client and Sidekyk run different versions. Ask the user to restart both.")]
    Version,
}

impl Failure {
    pub fn invalid(rule: impl Into<String>) -> Self {
        Self::Invalid(rule.into())
    }
}

pub const DEFAULT_ROWS: usize = 5;
/// The most rows of a page, and cards of a write.
pub const MAX_ROWS: usize = 20;
/// A row's title and description are cut at this many characters.
pub const SNIPPET: usize = 160;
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
            return Err(Failure::invalid(
                "the reply is too long, ask for less with limit",
            ));
        }
        Ok(Self::Text(text))
    }
}

pub type Outcome = Result<Reply, Failure>;

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn the_cards_of_every_status_can_be_asked_for_by_its_name() {
        for status in NoteStatus::ALL {
            let filter = StatusFilter::from(status);
            assert!(StatusFilter::ALL.contains(&filter));
            assert_eq!(json!(filter), json!(status));
            for other in NoteStatus::ALL {
                assert_eq!(filter.includes(other), other == status);
            }
        }
    }
}
