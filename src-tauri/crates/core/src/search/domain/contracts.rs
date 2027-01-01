//! The palette's wire contracts, shared with the frontend (`src/modules/search/domain/search.types.ts`).

use serde::{Deserialize, Serialize};

use crate::project_folder::domain::search::{FileMatch, Highlight};
use crate::projects::domain::Project;

/// What the command palette asks for, at every key typed.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub query: String,
    /// The id of the project whose files are searched: the one on screen, none when all projects
    /// show.
    pub project_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMatch {
    /// As the projects' list has it: its folders tell two of one name apart.
    #[serde(flatten)]
    pub project: Project,
    /// How well it matched, comparable with the other matches of the query: the palette mixes
    /// them by it.
    pub score: u32,
    /// In the name.
    pub highlights: Vec<Highlight>,
}

/// Part of a note around the text found in it, on one line, `…` where cut.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snippet {
    pub text: String,
    pub highlights: Vec<Highlight>,
}

/// A note of the project searched, or of any book at all projects, or a sub-task of one, holding
/// every word typed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMatch {
    /// Its book: its project's id, or `INBOX_BOOK`.
    pub book: String,
    /// The note, or the one the sub-task found is in.
    pub id: String,
    /// The sub-task found; none for the note itself.
    pub subtask: Option<FoundSubtask>,
    /// The first line that is not blank of what was found.
    pub title: String,
    /// As `ProjectMatch::score`.
    pub score: u32,
    /// In the title; none when the words are not all in it.
    pub highlights: Vec<Highlight>,
    /// Where the first word is in the text, when they are not all in the title.
    pub snippet: Option<Snippet>,
}

/// Which sub-task of a note was found, and that note's title, which its row says.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundSubtask {
    pub id: String,
    pub note_title: String,
}

/// The matches, best first in each group. Typed: the projects, with the notes of every book, when
/// no project is searched; a project's own files and notes when one is, no other project. With
/// nothing typed: every project, inside one too (where to go), no files nor notes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub projects: Vec<ProjectMatch>,
    pub files: Vec<FileMatch>,
    /// The files that matched past the ones sent.
    pub more_files: u32,
    pub notes: Vec<NoteMatch>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project_folder::domain::search::ChangeMark;
    use crate::projects::domain::{Avatar, AvatarColor, Location, ProjectFolder};

    #[test]
    fn request_and_results_use_the_frontend_field_names() {
        let request: SearchRequest = serde_json::from_value(serde_json::json!({
            "query": "tot",
            "projectId": "/r"
        }))
        .unwrap();
        assert_eq!(
            request,
            SearchRequest {
                query: "tot".into(),
                project_id: Some("/r".into()),
            }
        );

        let results = SearchResults {
            projects: vec![ProjectMatch {
                project: Project {
                    id: "/r".into(),
                    name: "r".into(),
                    folders: vec![ProjectFolder {
                        id: "/r".into(),
                        location: Location::Wsl {
                            distro: "Ubuntu".into(),
                            root: "/r".into(),
                        },
                    }],
                    avatar: Avatar {
                        color: AvatarColor::FIRST,
                        letters: Some("R".into()),
                    },
                },
                score: 30,
                highlights: vec![[0, 1]],
            }],
            files: vec![
                FileMatch {
                    path: "src/total.ts".into(),
                    mark: Some(ChangeMark::Added),
                    score: 70,
                    highlights: vec![[4, 7]],
                },
                FileMatch {
                    path: "README.md".into(),
                    mark: None,
                    score: 0,
                    highlights: vec![],
                },
            ],
            more_files: 2,
            notes: vec![
                NoteMatch {
                    book: "inbox".into(),
                    id: "n1".into(),
                    subtask: None,
                    title: "Bump version".into(),
                    score: 50,
                    highlights: vec![],
                    snippet: Some(Snippet {
                        text: "…the version…".into(),
                        highlights: vec![[5, 12]],
                    }),
                },
                NoteMatch {
                    book: "/r".into(),
                    id: "n2".into(),
                    subtask: Some(FoundSubtask {
                        id: "s1".into(),
                        note_title: "Release".into(),
                    }),
                    title: "Total".into(),
                    score: 40,
                    highlights: vec![[0, 3]],
                    snippet: None,
                },
            ],
        };
        assert_eq!(
            serde_json::to_value(&results).unwrap(),
            serde_json::json!({
                "projects": [{
                    "id": "/r",
                    "name": "r",
                    "folders": [{ "id": "/r", "kind": "wsl", "distro": "Ubuntu", "root": "/r" }],
                    "avatar": { "color": 1, "letters": "R" },
                    "score": 30,
                    "highlights": [[0, 1]]
                }],
                "files": [
                    { "path": "src/total.ts", "mark": "added", "score": 70, "highlights": [[4, 7]] },
                    { "path": "README.md", "mark": null, "score": 0, "highlights": [] }
                ],
                "moreFiles": 2,
                "notes": [
                    {
                        "book": "inbox",
                        "id": "n1",
                        "subtask": null,
                        "title": "Bump version",
                        "score": 50,
                        "highlights": [],
                        "snippet": { "text": "…the version…", "highlights": [[5, 12]] }
                    },
                    {
                        "book": "/r",
                        "id": "n2",
                        "subtask": { "id": "s1", "noteTitle": "Release" },
                        "title": "Total",
                        "score": 40,
                        "highlights": [[0, 3]],
                        "snippet": null
                    }
                ]
            })
        );
    }
}
