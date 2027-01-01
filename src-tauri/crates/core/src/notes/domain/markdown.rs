//! Notes as they leave the app: one copied, or a project's as one Markdown file. A note is its text
//! as typed, then its images, then its sub-tasks as a Markdown task list, each one's description
//! and images indented under its title.
//!
//! The file has a heading per column of the board that has notes, under it the column's in their
//! order (`board_order`). Why a note is in review goes on a line above its text; images are linked
//! from `images/` beside the file.

use super::contracts::{Note, NoteImage, NoteStatus, SubtaskStatus};
use super::images::image_file;
use super::status::{board_order, Column};
use super::text::with_paragraph;

/// The folder beside the Markdown file that an export's images are in.
pub const EXPORT_IMAGES: &str = "images";

/// Between two notes: a thematic break, which no note's text can be mistaken for once blank
/// lines surround it.
const BETWEEN: &str = "\n\n---\n\n";

/// What keeps the lines after a sub-task's title under it.
const INDENT: &str = "  ";

/// A note copied, `images` where each of `every_image` is, a line each. Only what the user wrote: a
/// sub-task in progress is just not checked. Without images nor sub-tasks, the text as it is.
pub fn copy_text(note: &Note, images: &[String]) -> String {
    if images.is_empty() && note.subtasks.is_empty() {
        return note.text.clone();
    }
    let mut images = images.iter();
    let mut with_images = |text: &str, count: usize| {
        let images: Vec<&str> = images.by_ref().take(count).map(String::as_str).collect();
        with_paragraph(text, &images.join("\n"))
    };
    let own = with_images(&note.text, note.images.len());
    let subtasks = note.subtasks.iter();
    let subtasks = subtasks.map(|s| (s.status, with_images(&s.text, s.images.len())));
    with_paragraph(&own, &task_list(subtasks))
}

/// Sub-tasks as a Markdown task list, each with what goes under its box; the done ones checked.
fn task_list(subtasks: impl Iterator<Item = (SubtaskStatus, String)>) -> String {
    let items: Vec<String> = subtasks
        .map(|(status, content)| {
            let checked = match status {
                SubtaskStatus::Done => 'x',
                SubtaskStatus::Todo | SubtaskStatus::InProgress => ' ',
            };
            format!("- [{checked}] {}", indented(content.trim()))
        })
        .collect();
    items.join("\n")
}

/// A text with its lines after the first indented; blank ones stay empty.
fn indented(text: &str) -> String {
    let lines: Vec<String> = text
        .lines()
        .enumerate()
        .map(|(n, line)| match line.trim_end() {
            "" => String::new(),
            _ if n == 0 => line.into(),
            _ => format!("{INDENT}{line}"),
        })
        .collect();
    lines.join("\n")
}

/// The words an export adds to the notes, in the UI's language.
pub struct ExportWords {
    /// After the project's name, in the title: `# shop: notes`.
    pub notes: &'static str,
    /// A project without notes.
    pub no_notes: &'static str,
    /// The columns' headings.
    pub todo: &'static str,
    /// Before a sub-task's title too, while it is.
    pub in_progress: &'static str,
    pub review: &'static str,
    pub done: &'static str,
    /// Above a note, why it is in review.
    pub question: &'static str,
    pub to_confirm: &'static str,
}

impl ExportWords {
    fn heading(&self, column: Column) -> &'static str {
        match column {
            Column::Todo => self.todo,
            Column::InProgress => self.in_progress,
            Column::Review => self.review,
            Column::Done => self.done,
        }
    }

    /// Why a note is in review; the other statuses are their column's heading.
    fn reason(&self, status: NoteStatus) -> Option<&'static str> {
        match status {
            NoteStatus::Question => Some(self.question),
            NoteStatus::ToConfirm => Some(self.to_confirm),
            NoteStatus::Todo | NoteStatus::InProgress | NoteStatus::Done => None,
        }
    }
}

/// The Markdown of a project's notes, `name` its title.
pub fn to_markdown(name: &str, notes: &[Note], words: &ExportWords) -> String {
    let mut parts = vec![format!("# {name}: {}", words.notes)];
    let mut notes: Vec<&Note> = notes.iter().collect();
    notes.sort_by(|a, b| board_order(a, b));
    if notes.is_empty() {
        parts.push(words.no_notes.into());
    }
    for column in Column::ALL {
        let texts: Vec<String> = notes
            .iter()
            .filter(|n| n.status().column() == column)
            .map(|n| note_markdown(n, words))
            .collect();
        if !texts.is_empty() {
            parts.push(format!("## {}", words.heading(column)));
            parts.push(texts.join(BETWEEN));
        }
    }
    parts.join("\n\n") + "\n"
}

/// Why a note is in review, its text and images, then its sub-tasks: those it has, a blank line
/// between.
fn note_markdown(note: &Note, words: &ExportWords) -> String {
    let reason = words.reason(note.status());
    let reason = reason.map(|reason| format!("*{reason}*"));
    let subtasks = note.subtasks.iter().map(|subtask| {
        let content = content_markdown(&subtask.text, &subtask.images);
        let content = match subtask.status {
            SubtaskStatus::InProgress => {
                format!("*{}*: {}", words.in_progress, content.trim_start())
            }
            SubtaskStatus::Todo | SubtaskStatus::Done => content,
        };
        (subtask.status, content)
    });
    let parts = [
        content_markdown(&note.text, &note.images),
        task_list(subtasks),
    ];
    parts.iter().fold(reason.unwrap_or_default(), |text, part| {
        with_paragraph(&text, part)
    })
}

/// A text as typed, then its images, a paragraph each.
fn content_markdown(text: &str, images: &[NoteImage]) -> String {
    images.iter().fold(text.trim_end().into(), |text, image| {
        let link = format!("![]({EXPORT_IMAGES}/{})", image_file(image));
        with_paragraph(&text, &link)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::domain::{done_at, test_note, test_subtask, ImageKind, Statuses, Subtask};

    const WORDS: ExportWords = ExportWords {
        notes: "notes",
        no_notes: "No notes.",
        todo: "To do",
        in_progress: "In progress",
        review: "Review",
        done: "Done",
        question: "Question",
        to_confirm: "To confirm",
    };

    fn image(id: &str, kind: ImageKind) -> NoteImage {
        NoteImage {
            id: id.into(),
            kind,
            width: 1,
            height: 1,
            bytes: 1,
            marked: None,
        }
    }

    /// A note with a sub-task of each status, the one in progress with a description and images.
    fn split_note() -> Note {
        let given = |id: &str, text: &str, status| Subtask {
            status,
            ..test_subtask(id, text)
        };
        let shown = Subtask {
            images: vec![image("00112233445566ff", ImageKind::Png)],
            ..given(
                "2",
                "Coalesce\n\nper directory:\n- the last wins\n",
                SubtaskStatus::InProgress,
            )
        };
        Note {
            images: vec![image("ffeeddccbbaa9988", ImageKind::Jpeg)],
            subtasks: vec![
                given("1", "Watch", SubtaskStatus::Done),
                shown,
                given("3", "Log", SubtaskStatus::Todo),
            ],
            ..note(1.0, "Watcher\n")
        }
    }

    #[test]
    fn a_copy_is_the_text_then_a_line_per_image() {
        let paths = ["/n/a.png".to_string(), "/n/b.jpg".to_string()];
        let with = |text: &str, images: usize| Note {
            images: vec![image("00112233445566ff", ImageKind::Png); images],
            ..note(1.0, text)
        };
        assert_eq!(
            copy_text(&with("look\n", 2), &paths),
            "look\n\n/n/a.png\n/n/b.jpg"
        );
        assert_eq!(copy_text(&with("  \n", 1), &paths[..1]), "/n/a.png");
        assert_eq!(copy_text(&with("only text\n", 0), &[]), "only text\n");
    }

    #[test]
    fn a_copy_has_the_sub_tasks_as_a_task_list_each_image_with_its_own() {
        let paths = ["/n/own.jpg".to_string(), "/n/theirs.png".to_string()];
        assert_eq!(
            copy_text(&split_note(), &paths),
            "Watcher\n\n/n/own.jpg\n\n\
             - [x] Watch\n\
             - [ ] Coalesce\n\n  per directory:\n  - the last wins\n\n  /n/theirs.png\n\
             - [ ] Log"
        );
        // a list alone, and one whose sub-task is an image alone
        let list = Note {
            text: String::new(),
            images: Vec::new(),
            subtasks: vec![Subtask {
                images: vec![image("00112233445566ff", ImageKind::Png)],
                ..test_subtask("1", "")
            }],
            ..split_note()
        };
        assert_eq!(copy_text(&list, &paths[..1]), "- [ ] /n/own.jpg");
    }

    #[test]
    fn an_export_has_the_same_task_list_under_its_note_saying_what_is_in_progress() {
        let notes = [split_note(), note(2.0, "Next")];
        assert_eq!(
            to_markdown("shop", &notes, &WORDS),
            "# shop: notes\n\n\
             ## To do\n\n\
             Watcher\n\n![](images/ffeeddccbbaa9988.jpg)\n\n\
             - [x] Watch\n\
             - [ ] *In progress*: Coalesce\n\n  per directory:\n  - the last wins\n\n  \
             ![](images/00112233445566ff.png)\n\
             - [ ] Log\n\n---\n\n\
             Next\n"
        );
    }

    fn note(position: f64, text: &str) -> Note {
        Note {
            position,
            ..test_note(&format!("{position}"), text)
        }
    }

    #[test]
    fn open_notes_go_by_place_then_the_done_ones() {
        let notes = [
            note(2.0, "Second\n"),
            note(1.0, "First\nwith a line"),
            done_at(note(3.0, "Old"), 1),
            done_at(note(4.0, "Older"), 0),
        ];
        assert_eq!(
            to_markdown("shop", &notes, &WORDS),
            "# shop: notes\n\n\
             ## To do\n\n\
             First\nwith a line\n\n---\n\nSecond\n\n\
             ## Done\n\n\
             Old\n\n---\n\nOlder\n"
        );
        assert_eq!(
            to_markdown("shop", &[], &WORDS),
            "# shop: notes\n\nNo notes.\n"
        );
    }

    #[test]
    fn a_heading_for_each_column_with_notes_and_why_one_is_in_review_above_it() {
        let given = |position, text, status| Note {
            statuses: Statuses::begun(status, 0),
            ..note(position, text)
        };
        let notes = [
            given(1.0, "Checked?", NoteStatus::ToConfirm),
            given(2.0, "Which one?", NoteStatus::Question),
            given(3.0, "Started", NoteStatus::InProgress),
            given(4.0, "Next", NoteStatus::Todo),
        ];
        assert_eq!(
            to_markdown("shop", &notes, &WORDS),
            "# shop: notes\n\n\
             ## To do\n\n\
             Next\n\n\
             ## In progress\n\n\
             Started\n\n\
             ## Review\n\n\
             *To confirm*\n\nChecked?\n\n---\n\n\
             *Question*\n\nWhich one?\n"
        );
    }

    #[test]
    fn a_note_s_images_follow_its_text() {
        let notes = [
            Note {
                images: vec![image("00112233445566ff", ImageKind::Png)],
                ..note(1.0, "Look\n")
            },
            Note {
                images: vec![image("ffeeddccbbaa9988", ImageKind::Jpeg)],
                ..note(2.0, "")
            },
        ];
        assert_eq!(
            to_markdown("shop", &notes, &WORDS),
            "# shop: notes\n\n\
             ## To do\n\n\
             Look\n\n![](images/00112233445566ff.png)\n\n---\n\n\
             ![](images/ffeeddccbbaa9988.jpg)\n"
        );
    }
}
