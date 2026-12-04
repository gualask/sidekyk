//! Wire contracts of a project folder's searches, shared with the frontend
//! (`src/modules/search/domain/search.types.ts`).

use serde::{Deserialize, Serialize};

/// Where the query's letters are in a text: UTF-16 offsets `[start, end)`, as JavaScript counts
/// (`Highlight` in `src/shared/format/highlight-parts.ts`).
pub type Highlight = [u32; 2];

/// How a file found changed, as the Files panel colors it; the strongest when it changed in both
/// areas.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ChangeMark {
    Deleted,
    Added,
    Modified,
}

/// A file of the project searched: one git lists, or one deleted that Changes lists.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMatch {
    pub path: String,
    /// None when it did not change.
    pub mark: Option<ChangeMark>,
    /// As `ProjectMatch::score`.
    pub score: u32,
    /// In the path.
    pub highlights: Vec<Highlight>,
}

/// The files of a project that matched best, and how many more did.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMatches {
    pub files: Vec<FileMatch>,
    pub more: u32,
}

/// A line where the text searched is: its number, its text (cut around the first match when
/// long, `…` marking a cut) and where the text is in it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentLine {
    pub number: u32,
    pub text: String,
    pub highlights: Vec<Highlight>,
}

/// A file's lines where the text searched is, in order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentFile {
    pub path: String,
    pub lines: Vec<ContentLine>,
}

/// How a search in contents ended, once its files were all sent.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentEnd {
    /// More lines matched than were sent: the search stopped there.
    pub more: bool,
    /// A newer search, or the palette closing, stopped this one.
    pub cancelled: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contents_use_the_frontend_field_names() {
        let files = vec![ContentFile {
            path: "src/a.ts".into(),
            lines: vec![ContentLine {
                number: 12,
                text: "let total;".into(),
                highlights: vec![[4, 9]],
            }],
        }];
        assert_eq!(
            serde_json::to_value(&files).unwrap(),
            serde_json::json!([{
                "path": "src/a.ts",
                "lines": [{ "number": 12, "text": "let total;", "highlights": [[4, 9]] }]
            }])
        );
        let end = ContentEnd {
            more: true,
            cancelled: false,
        };
        assert_eq!(
            serde_json::to_value(&end).unwrap(),
            serde_json::json!({ "more": true, "cancelled": false })
        );
    }
}
