//! Wire contracts shared with the frontend (`src/modules/notes/domain/notes.types.ts`), and the
//! forms notes are stored in.
//!
//! A stored form is known by its structure alone, `Note` with what it holds included: a field it
//! does not know, or one missing, refuses the file, so no write loses what another build put
//! there. Serde reads a missing `Option` as `None`: `Option::deserialize` asks for the field.

use serde::{Deserialize, Serialize};

use super::status::Statuses;

/// The Inbox's book on the wire. No project id is it: ids are 16 hex digits.
pub const INBOX_BOOK: &str = "inbox";

/// Whose notes: the Inbox's, or a project's. On the wire a string, `INBOX_BOOK` or the project's
/// id, made a `Book` where the projects are known. Two books are the same when their keys are.
#[derive(Clone, Debug)]
pub enum Book {
    /// Where notes of no project wait to be sorted, all of them to do.
    Inbox,
    /// A project's, by its id; its name names the folder made for them.
    Project { id: String, name: String },
}

impl Book {
    /// Its name on the wire.
    pub fn key(&self) -> &str {
        match self {
            Self::Inbox => INBOX_BOOK,
            Self::Project { id, .. } => id,
        }
    }

    /// Whether its notes have a status: one moved to the Inbox is to do.
    pub fn has_statuses(&self) -> bool {
        !matches!(self, Self::Inbox)
    }
}

/// Where a note goes on its board; an agent writes `top`, `bottom` or the id of the note to follow.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Place {
    Top,
    Bottom,
    #[serde(untagged)]
    After(String),
}

impl Place {
    /// Right after a note, or on top without one.
    pub(super) fn right_after(note: Option<&str>) -> Self {
        note.map_or(Self::Top, |note| Self::After(note.into()))
    }
}

/// The formats a note takes: those every webview shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageKind {
    Png,
    Jpeg,
    Gif,
    Webp,
}

impl ImageKind {
    pub const ALL: [Self; 4] = [Self::Png, Self::Jpeg, Self::Gif, Self::Webp];

    /// The extension of its file.
    pub fn extension(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::Gif => "gif",
            Self::Webp => "webp",
        }
    }

    pub fn mime(self) -> &'static str {
        match self {
            Self::Png => "image/png",
            Self::Jpeg => "image/jpeg",
            Self::Gif => "image/gif",
            Self::Webp => "image/webp",
        }
    }
}

/// An image of a note, kept beside its notes as given, with a thumbnail for the cards.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NoteImage {
    /// Names its files: `<id>.<extension>`, and the thumbnail's `<id>.thumb.png`.
    pub id: String,
    pub kind: ImageKind,
    /// In pixels.
    pub width: u32,
    pub height: u32,
    /// The size of its file.
    pub bytes: u64,
    /// Its marks and the image under them, when it is that image marked.
    #[serde(deserialize_with = "Option::deserialize")]
    pub marked: Option<MarkedImage>,
}

impl NoteImage {
    /// The image as given: itself, or the one under its marks.
    pub fn source(&self) -> NoteImage {
        match &self.marked {
            None => self.clone(),
            Some(marked) => NoteImage {
                id: marked.source.id.clone(),
                kind: marked.source.kind,
                width: self.width,
                height: self.height,
                bytes: marked.source.bytes,
                marked: None,
            },
        }
    }

    /// The ids its files are named by: its own, and the image's under its marks.
    pub fn ids(&self) -> impl Iterator<Item = &str> {
        std::iter::once(self.id.as_str()).chain(self.marked.as_ref().map(|m| m.source.id.as_str()))
    }

    /// The kind of the image `id` names, if it is this one or the one under its marks.
    pub fn kind_of(&self, id: &str) -> Option<ImageKind> {
        match &self.marked {
            _ if self.id == id => Some(self.kind),
            Some(marked) if marked.source.id == id => Some(marked.source.kind),
            _ => None,
        }
    }
}

/// An image marked: a PNG drawn by the frontend, the image as given under the marks it shows, so
/// they stay editable.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MarkedImage {
    /// The image as given, as large as the marked one.
    pub source: SourceImage,
    /// In the order they were placed, the last drawn on top.
    pub marks: Vec<Mark>,
}

/// The image under the marks: its file is `<id>.<extension>`, its thumbnail `<id>.thumb.png`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SourceImage {
    pub id: String,
    pub kind: ImageKind,
    pub bytes: u64,
}

impl SourceImage {
    /// An image as given, kept under marks.
    pub fn of(image: NoteImage) -> Self {
        Self {
            id: image.id,
            kind: image.kind,
            bytes: image.bytes,
        }
    }
}

/// A label on an image, a letter or a text, with a tail pointing at a spot; a tail with no text
/// is a plain arrow. Points in the image's pixels.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Mark {
    /// The label's middle.
    pub x: u32,
    pub y: u32,
    pub text: String,
    /// Where its tail points, if it has one.
    #[serde(deserialize_with = "Option::deserialize")]
    pub tail: Option<MarkPoint>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MarkPoint {
    pub x: u32,
    pub y: u32,
}

/// Whose text and images a change is about: a note's own, or those of one of its sub-tasks.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NotePart {
    pub note: String,
    #[serde(deserialize_with = "Option::deserialize")]
    pub subtask: Option<String>,
}

impl NotePart {
    /// A note's own text and images.
    pub fn own(note: &str) -> Self {
        Self {
            note: note.into(),
            subtask: None,
        }
    }
}

/// Where images go, as the frontend names it: a part of a note there, or a new note on top of the
/// book's, begun with a status.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum ImageTarget {
    Part { part: NotePart },
    New { status: NoteStatus },
}

/// How far a note's work is, spelled alike for the page, the files and the agents. One waiting for
/// the user says why.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NoteStatus {
    #[default]
    Todo,
    InProgress,
    /// It waits for the user's answer.
    Question,
    /// It waits for the user to check it.
    ToConfirm,
    Done,
}

/// A status a note took, and when it began.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StatusEntry {
    pub status: NoteStatus,
    /// In milliseconds since the Unix epoch, as every time here.
    pub since: u64,
}

/// One note: a card of plain text on the board of its book, its images below the text, then its
/// sub-tasks.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Note {
    pub id: String,
    /// Its place among the notes of its book, kept whatever its status: lowest on top, where what
    /// matters most is. Only the order means anything: a note moved between two others takes a
    /// value between theirs.
    pub position: f64,
    pub text: String,
    /// When its text, its images or its sub-tasks last changed.
    pub edited: u64,
    pub statuses: Statuses,
    /// In the order they came in.
    pub images: Vec<NoteImage>,
    /// In the user's order.
    pub subtasks: Vec<Subtask>,
}

/// How far a sub-task is: what waits for the user is its note's to say.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SubtaskStatus {
    #[default]
    Todo,
    InProgress,
    Done,
}

/// A part of a note's work: a card inside it, with no sub-tasks of its own.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Subtask {
    /// From the one space of the notes' ids: either becomes the other and keeps it.
    pub id: String,
    pub text: String,
    pub status: SubtaskStatus,
    /// In the order they came in.
    pub images: Vec<NoteImage>,
}

/// A sub-task to add: with its note, or to one there.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NewSubtask {
    pub text: String,
    pub status: SubtaskStatus,
}

impl Note {
    /// Every image it has: its own, then its sub-tasks', in their order.
    pub fn every_image(&self) -> impl Iterator<Item = &NoteImage> {
        let theirs = self.subtasks.iter().flat_map(|s| &s.images);
        self.images.iter().chain(theirs)
    }
}

/// How many notes a book has: the open ones on a project's row, all of them before its removal.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct NotesCount {
    /// The notes not done.
    pub open: u32,
    pub done: u32,
}

/// A note moved, as it is now, and the book it went to.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedNote {
    pub to: String,
    pub note: Note,
}

/// `project.json`: which project a folder of notes belongs to. Written once, with its folder, it
/// loses nothing: a field it does not know is ignored.
#[derive(Serialize, Deserialize)]
pub(super) struct StoredProject {
    pub(super) id: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_count_uses_the_frontend_field_names() {
        assert_eq!(
            serde_json::to_value(NotesCount { open: 2, done: 1 }).unwrap(),
            serde_json::json!({ "open": 2, "done": 1 })
        );
    }

    fn note() -> Note {
        Note {
            id: "0123456789abcdef".into(),
            position: -1.5,
            text: "Try the rail".into(),
            edited: 2,
            statuses: Statuses::begun(NoteStatus::InProgress, 1),
            images: Vec::new(),
            subtasks: vec![Subtask {
                id: "00112233445566ff".into(),
                text: "On Linux".into(),
                status: SubtaskStatus::Done,
                images: Vec::new(),
            }],
        }
    }

    #[test]
    fn a_note_serializes_with_the_frontend_field_names() {
        assert_eq!(
            serde_json::to_value(note()).unwrap(),
            serde_json::json!({
                "id": "0123456789abcdef",
                "position": -1.5,
                "text": "Try the rail",
                "edited": 2,
                "statuses": [{ "status": "in_progress", "since": 1 }],
                "images": [],
                "subtasks": [{
                    "id": "00112233445566ff",
                    "text": "On Linux",
                    "status": "done",
                    "images": []
                }]
            })
        );
    }

    #[test]
    fn statuses_are_spelled_as_the_frontend_does() {
        use NoteStatus::*;
        assert_eq!(
            serde_json::to_value([Todo, InProgress, Question, ToConfirm, Done]).unwrap(),
            serde_json::json!(["todo", "in_progress", "question", "to_confirm", "done"])
        );
        let own = [
            SubtaskStatus::Todo,
            SubtaskStatus::InProgress,
            SubtaskStatus::Done,
        ];
        assert_eq!(
            serde_json::to_value(own).unwrap(),
            serde_json::json!(["todo", "in_progress", "done"])
        );
    }

    #[test]
    fn a_sub_task_to_add_reads_as_the_frontend_sends_it() {
        let sent = serde_json::json!({ "text": "On Linux", "status": "in_progress" });
        read_whole_or_refused::<NewSubtask>(&sent);
        assert_eq!(
            serde_json::from_value::<NewSubtask>(sent).unwrap(),
            NewSubtask {
                text: "On Linux".into(),
                status: SubtaskStatus::InProgress,
            }
        );
    }

    /// `whole` reads as a `T`; with a field more, or without any one of its own, it does not.
    fn read_whole_or_refused<T: serde::de::DeserializeOwned>(whole: &serde_json::Value) {
        let reads = |fields: &serde_json::Map<_, _>| {
            serde_json::from_value::<T>(fields.clone().into()).is_ok()
        };
        let fields = whole.as_object().unwrap();
        assert!(reads(fields), "{whole}");
        let mut more = fields.clone();
        more.insert("pinned".into(), true.into());
        assert!(!reads(&more), "{whole}");
        for field in fields.keys() {
            let mut less = fields.clone();
            less.remove(field);
            assert!(!reads(&less), "{whole} without {field}");
        }
    }

    #[test]
    fn what_a_stored_file_holds_is_read_whole_or_refused() {
        let mut note = serde_json::json!({
            "id": "0123456789abcdef",
            "position": 0.5,
            "text": "Look",
            "edited": 2,
            "statuses": [{ "status": "todo", "since": 1 }, { "status": "question", "since": 2 }],
            "images": [{
                "id": "1111111111111111",
                "kind": "png",
                "width": 8,
                "height": 6,
                "bytes": 90,
                "marked": {
                    "source": { "id": "00112233445566ff", "kind": "jpeg", "bytes": 70 },
                    "marks": [{ "x": 1, "y": 2, "text": "A", "tail": { "x": 3, "y": 4 } }]
                }
            }],
            "subtasks": [{
                "id": "2222222222222222",
                "text": "One place",
                "status": "in_progress",
                "images": []
            }]
        });
        let image = &note["images"][0];
        let marked = &image["marked"];
        let mark = &marked["marks"][0];
        read_whole_or_refused::<Note>(&note);
        read_whole_or_refused::<NoteImage>(image);
        read_whole_or_refused::<MarkedImage>(marked);
        read_whole_or_refused::<SourceImage>(&marked["source"]);
        read_whole_or_refused::<Mark>(mark);
        read_whole_or_refused::<MarkPoint>(&mark["tail"]);
        read_whole_or_refused::<StatusEntry>(&note["statuses"][0]);
        read_whole_or_refused::<Subtask>(&note["subtasks"][0]);

        // a note has a status, a sub-task one of its own three
        note["statuses"] = serde_json::json!([]);
        assert!(serde_json::from_value::<Note>(note.clone()).is_err());
        note["statuses"] = serde_json::json!([{ "status": "todo", "since": 1 }]);
        note["subtasks"][0]["status"] = "question".into();
        assert!(serde_json::from_value::<Note>(note).is_err());
    }

    #[test]
    fn an_image_target_reads_as_the_frontend_sends_it() {
        let target = |json| serde_json::from_value::<ImageTarget>(json).unwrap();
        assert_eq!(
            target(serde_json::json!({
                "kind": "part",
                "part": { "note": "0123456789abcdef", "subtask": null }
            })),
            ImageTarget::Part {
                part: NotePart::own("0123456789abcdef")
            }
        );
        assert_eq!(
            target(serde_json::json!({
                "kind": "part",
                "part": { "note": "0123456789abcdef", "subtask": "00112233445566ff" }
            })),
            ImageTarget::Part {
                part: NotePart {
                    note: "0123456789abcdef".into(),
                    subtask: Some("00112233445566ff".into()),
                }
            }
        );
        assert_eq!(
            target(serde_json::json!({ "kind": "new", "status": "in_progress" })),
            ImageTarget::New {
                status: NoteStatus::InProgress
            }
        );
    }

    #[test]
    fn a_move_tells_where_it_went() {
        let moved = MovedNote {
            to: INBOX_BOOK.into(),
            note: note(),
        };
        let json = serde_json::to_value(moved).unwrap();
        assert_eq!(json["to"], "inbox");
        assert_eq!(json["note"], serde_json::to_value(note()).unwrap());
    }

    #[test]
    fn an_image_uses_the_frontend_field_names() {
        let image = NoteImage {
            id: "00112233445566ff".into(),
            kind: ImageKind::Jpeg,
            width: 4032,
            height: 3024,
            bytes: 1_008_550,
            marked: None,
        };
        assert_eq!(
            serde_json::to_value(&image).unwrap(),
            serde_json::json!({
                "id": "00112233445566ff",
                "kind": "jpeg",
                "width": 4032,
                "height": 3024,
                "bytes": 1_008_550,
                "marked": null
            })
        );
    }

    #[test]
    fn a_marked_image_uses_the_frontend_field_names_and_gives_its_source_back() {
        let marked = NoteImage {
            id: "1111111111111111".into(),
            kind: ImageKind::Png,
            width: 800,
            height: 600,
            bytes: 90_000,
            marked: Some(MarkedImage {
                source: SourceImage {
                    id: "00112233445566ff".into(),
                    kind: ImageKind::Jpeg,
                    bytes: 70_000,
                },
                marks: vec![Mark {
                    x: 10,
                    y: 20,
                    text: "A".into(),
                    tail: Some(MarkPoint { x: 30, y: 40 }),
                }],
            }),
        };
        let json = serde_json::to_value(&marked).unwrap();
        assert_eq!(
            json["marked"],
            serde_json::json!({
                "source": { "id": "00112233445566ff", "kind": "jpeg", "bytes": 70_000 },
                "marks": [{ "x": 10, "y": 20, "text": "A", "tail": { "x": 30, "y": 40 } }]
            })
        );
        assert_eq!(serde_json::from_value::<NoteImage>(json).unwrap(), marked);
        let source = marked.source();
        assert_eq!(
            (source.id.as_str(), source.kind, source.bytes, source.width),
            ("00112233445566ff", ImageKind::Jpeg, 70_000, 800)
        );
        assert!(source.marked.is_none());
        assert_eq!(
            marked.ids().collect::<Vec<_>>(),
            ["1111111111111111", "00112233445566ff"]
        );
        assert_eq!(source.ids().collect::<Vec<_>>(), ["00112233445566ff"]);
        assert_eq!(marked.kind_of("1111111111111111"), Some(ImageKind::Png));
        assert_eq!(marked.kind_of("00112233445566ff"), Some(ImageKind::Jpeg));
        assert_eq!(marked.kind_of("2222222222222222"), None);
        assert_eq!(SourceImage::of(source), marked.marked.unwrap().source);
    }
}
