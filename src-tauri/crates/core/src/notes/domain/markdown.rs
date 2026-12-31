//! A project's notes as one Markdown file, to keep them outside the app: a section per list in
//! the user's order, in it a heading per column of its board, none over the notes to do, each
//! column's notes in their order (`list_order`). Why a note is in review goes on a line above its
//! text; its images follow it, linked from `images/` beside the file.

use super::contracts::{Note, NoteList, NoteStatus};
use super::images::image_file;
use super::status::{list_order, Column};

/// The folder beside the Markdown file that an export's images are in.
pub const EXPORT_IMAGES: &str = "images";

/// Between two notes: a thematic break, which no note's text can be mistaken for once blank
/// lines surround it.
const BETWEEN: &str = "\n\n---\n\n";

/// The words an export adds to the notes, in the UI's language.
pub struct ExportWords {
    /// After the project's name, in the title: `# shop: notes`.
    pub notes: &'static str,
    /// A list without notes.
    pub no_notes: &'static str,
    /// The columns' headings.
    pub in_progress: &'static str,
    pub review: &'static str,
    pub done: &'static str,
    /// Above a note, why it is in review.
    pub question: &'static str,
    pub to_confirm: &'static str,
}

impl ExportWords {
    /// None over the notes to do, a list's first.
    fn heading(&self, column: Column) -> Option<&'static str> {
        match column {
            Column::Todo => None,
            Column::InProgress => Some(self.in_progress),
            Column::Review => Some(self.review),
            Column::Done => Some(self.done),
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
pub fn to_markdown(name: &str, lists: &[NoteList], notes: &[Note], words: &ExportWords) -> String {
    let mut out = format!("# {name}: {}\n\n", words.notes);
    for list in lists {
        push_list(&mut out, list, notes, words);
    }
    out.truncate(out.trim_end().len());
    out.push('\n');
    out
}

/// A list's section: its name, then its columns that have notes.
fn push_list(out: &mut String, list: &NoteList, notes: &[Note], words: &ExportWords) {
    let mut notes: Vec<&Note> = notes.iter().filter(|n| n.list == list.id).collect();
    notes.sort_by(|a, b| list_order(a, b));
    out.push_str(&format!("## {}\n\n", list.name));
    if notes.is_empty() {
        out.push_str(&format!("{}\n\n", words.no_notes));
    }
    for column in Column::ALL {
        let texts: Vec<String> = notes
            .iter()
            .filter(|n| n.status.column() == column)
            .map(|n| note_markdown(n, words))
            .collect();
        if texts.is_empty() {
            continue;
        }
        if let Some(heading) = words.heading(column) {
            out.push_str(&format!("### {heading}\n\n"));
        }
        out.push_str(&format!("{}\n\n", texts.join(BETWEEN)));
    }
}

/// Why a note is in review, its text as typed, then its images: a paragraph each, those it has.
fn note_markdown(note: &Note, words: &ExportWords) -> String {
    let reason = words.reason(note.status);
    let mut parts: Vec<String> = reason
        .map(|reason| format!("*{reason}*"))
        .into_iter()
        .collect();
    parts.push(note.text.trim_end().to_string());
    for image in &note.images {
        parts.push(format!("![]({EXPORT_IMAGES}/{})", image_file(image)));
    }
    parts.retain(|part| !part.is_empty());
    parts.join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::domain::{done_at, test_note, ImageKind, NoteImage};

    const WORDS: ExportWords = ExportWords {
        notes: "notes",
        no_notes: "No notes.",
        in_progress: "In progress",
        review: "Review",
        done: "Done",
        question: "Question",
        to_confirm: "To confirm",
    };

    fn note(list: &str, position: f64, text: &str) -> Note {
        Note {
            position,
            ..test_note(&format!("{position}"), list, text)
        }
    }

    #[test]
    fn lists_in_order_open_notes_by_place_then_done_ones() {
        let lists = [
            NoteList {
                id: "g".into(),
                name: "General".into(),
            },
            NoteList {
                id: "r".into(),
                name: "Release".into(),
            },
        ];
        let notes = [
            note("g", 2.0, "Second\n"),
            note("g", 1.0, "First\nwith a line"),
            done_at(note("g", 3.0, "Old"), 1),
            done_at(note("g", 4.0, "Older"), 0),
        ];
        assert_eq!(
            to_markdown("shop", &lists, &notes, &WORDS),
            "# shop: notes\n\n\
             ## General\n\n\
             First\nwith a line\n\n---\n\nSecond\n\n\
             ### Done\n\n\
             Old\n\n---\n\nOlder\n\n\
             ## Release\n\n\
             No notes.\n"
        );
    }

    #[test]
    fn a_heading_for_each_column_with_notes_and_why_one_is_in_review_above_it() {
        let lists = [NoteList {
            id: "g".into(),
            name: "General".into(),
        }];
        let given = |position, text, status| Note {
            status,
            ..note("g", position, text)
        };
        let notes = [
            given(1.0, "Checked?", NoteStatus::ToConfirm),
            given(2.0, "Which one?", NoteStatus::Question),
            given(3.0, "Started", NoteStatus::InProgress),
            given(4.0, "Next", NoteStatus::Todo),
        ];
        assert_eq!(
            to_markdown("shop", &lists, &notes, &WORDS),
            "# shop: notes\n\n\
             ## General\n\n\
             Next\n\n\
             ### In progress\n\n\
             Started\n\n\
             ### Review\n\n\
             *To confirm*\n\nChecked?\n\n---\n\n\
             *Question*\n\nWhich one?\n"
        );
    }

    #[test]
    fn a_note_s_images_follow_its_text() {
        let image = |id: &str, kind| NoteImage {
            id: id.into(),
            kind,
            width: 1,
            height: 1,
            bytes: 1,
            marked: None,
        };
        let lists = [NoteList {
            id: "g".into(),
            name: "General".into(),
        }];
        let notes = [
            Note {
                images: vec![image("00112233445566ff", ImageKind::Png)],
                ..note("g", 1.0, "Look\n")
            },
            Note {
                images: vec![image("ffeeddccbbaa9988", ImageKind::Jpeg)],
                ..note("g", 2.0, "")
            },
        ];
        assert_eq!(
            to_markdown("shop", &lists, &notes, &WORDS),
            "# shop: notes\n\n\
             ## General\n\n\
             Look\n\n![](images/00112233445566ff.png)\n\n---\n\n\
             ![](images/ffeeddccbbaa9988.jpg)\n"
        );
    }
}
