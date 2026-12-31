//! What a note's text says of it: its first line is the title, what follows the description. The
//! page splits it the same way (`textParts` in `src/modules/notes/domain/notes.ts`).

use std::ops::Range;

/// A note's title, as a row shows it, is cut past this many characters.
const TITLE_CHARS: usize = 160;

/// Where a note's title and description are in its text: its first line that is not blank, and
/// all from the next such line, without the blanks around them. Empty when there is none.
pub(super) fn text_parts(text: &str) -> (Range<usize>, Range<usize>) {
    let end = text.trim_end().len();
    let start = end - text[..end].trim_start().len();
    let line = text[start..end].lines().next().unwrap_or_default();
    let title = start..start + line.trim_end().len();
    let description = end - without_blank_lines(&text[title.end..]).len()..end;
    (title, description)
}

/// A text without the blank lines around it: a list's first item keeps its indentation.
fn without_blank_lines(text: &str) -> &str {
    let text = text.trim_end();
    let first = text.len() - text.trim_start().len();
    let line = text[..first].rfind('\n').map_or(0, |i| i + 1);
    &text[line..]
}

/// A text with a paragraph more at its end, a blank line before it: a title with its description,
/// or a note with something added.
pub(super) fn with_paragraph(text: &str, paragraph: &str) -> String {
    let parts = [text.trim_end(), without_blank_lines(paragraph)];
    parts
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// Where the one passage equal to `passage` is in a note's text, in its title or in its
/// description; none when it is in neither, or there more than once.
pub(super) fn only_passage(text: &str, passage: &str) -> Option<Range<usize>> {
    let (title, description) = text_parts(text);
    let mut found = [title, description].into_iter().filter_map(|part| {
        let within = &text[part.clone()];
        let first = within.find(passage)?;
        Some((part.start + first, within.rfind(passage) == Some(first)))
    });
    let (start, once) = found.next()?;
    (once && found.next().is_none()).then(|| start..start + passage.len())
}

/// The first `chars` characters of a text, and whether it has more.
pub(super) fn cut(text: &str, chars: usize) -> (&str, bool) {
    match text.char_indices().nth(chars) {
        Some((end, _)) => (&text[..end], true),
        None => (text, false),
    }
}

/// A note's title, cut to fit a row: what names it in the palette.
pub fn note_title(text: &str) -> String {
    let (title, more) = cut(&text[text_parts(text).0], TITLE_CHARS);
    format!("{title}{}", if more { "…" } else { "" })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn split(text: &str) -> (&str, &str) {
        let (title, description) = text_parts(text);
        (&text[title], &text[description])
    }

    #[test]
    fn a_note_is_named_by_its_first_line_cut_to_fit() {
        let long = "x".repeat(TITLE_CHARS + 10);
        assert_eq!(note_title(&long).chars().count(), TITLE_CHARS + 1);
        assert_eq!(note_title("   \n\n"), "");
        assert_eq!(note_title("\n  Watcher plan \n1."), "Watcher plan");
    }

    // The cases of the page's own test (`src/modules/notes/domain/notes.test.ts`).
    #[test]
    fn a_text_is_its_first_line_that_is_not_blank_and_what_follows() {
        for (text, title, description) in [
            (
                "\n  Watcher plan \n1. coalesce",
                "Watcher plan",
                "1. coalesce",
            ),
            ("Plan\n \n  - a\n\n  - b\n\n", "Plan", "  - a\n\n  - b"),
            ("Plan\r\n\r\nAs pasted\r\n", "Plan", "As pasted"),
            ("Plan  \n \n", "Plan", ""),
            ("  \n", "", ""),
        ] {
            assert_eq!(split(text), (title, description), "{text:?}");
        }
    }

    #[test]
    fn a_paragraph_goes_at_the_end_after_a_blank_line() {
        assert_eq!(with_paragraph("Title", "Body"), "Title\n\nBody");
        assert_eq!(
            with_paragraph("Title\n\nBody\n", "\n  - more\n"),
            "Title\n\nBody\n\n  - more"
        );
        assert_eq!(with_paragraph("Title", " \n"), "Title");
        assert_eq!(with_paragraph("", "Seen on macOS"), "Seen on macOS");
    }

    #[test]
    fn a_passage_is_found_only_when_it_is_there_once() {
        let text = "Fix the watcher\n\nThe watcher stops.\nSee aaa.";
        let found = |passage| only_passage(text, passage).map(|at| &text[at]);
        assert_eq!(found("Fix the"), Some("Fix the"));
        assert_eq!(found("watcher stops.\nSee"), Some("watcher stops.\nSee"));
        for passage in ["watcher", "aa", "gone", "", "watcher\n\nThe"] {
            assert_eq!(found(passage), None, "{passage:?}");
        }
    }

    #[test]
    fn a_text_is_cut_between_characters() {
        assert_eq!(cut("però", 4), ("però", false));
        assert_eq!(cut("🪴🪴🪴", 2), ("🪴🪴", true));
    }
}
