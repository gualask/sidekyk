//! The agents' two writes: what each does to the cards, and what it refuses whole.
use super::*;
use crate::notes::domain::MAX_NOTE_BYTES;

impl Client {
    /// The titles of the board's cards, from the top whatever the status, each with it unless to
    /// do.
    fn board(&self) -> Vec<String> {
        let mut notes = self.store.notes(&self.files, &self.book).unwrap();
        notes.sort_by(|a, b| a.position.total_cmp(&b.position));
        let shown = |note: &Note| match note.status() {
            NoteStatus::Todo => note.text.clone(),
            status => format!("{} ({status:?})", note.text),
        };
        notes.iter().map(shown).collect()
    }

    fn text(&self, card: &Value) -> String {
        let notes = self.store.notes(&self.files, &self.book).unwrap();
        let note = notes.into_iter().find(|n| n.id == id_of(card)).unwrap();
        note.text
    }

    /// One card's text edited, at the revision of `card`.
    fn edit(&self, card: &Value, edit: Value) -> Result<Value, Failure> {
        let todos = json!([{"id":card["id"],"revision":card["revision"],"edit":edit}]);
        let answer = self.call("update_todos", json!({ "todos": todos }))?;
        Ok(answer["todos"][0].clone())
    }
}

#[test]
fn new_cards_go_under_the_others_in_the_order_given_each_with_its_status() {
    let c = Client::new();
    c.create("there");
    let written = c.files.writes.load(Ordering::Relaxed);
    let todos = json!([
        {"title":" Palette with 10k files ","description":"\nSlow on Linux.\n"},
        {"title":"Which project opens first?","status":"question"},
        {"title":"Third"},
    ]);
    let answer = c.call("create_todos", json!({ "todos": todos })).unwrap();
    assert_eq!(
        c.board(),
        [
            "there",
            "Palette with 10k files\n\nSlow on Linux.",
            "Which project opens first? (Question)",
            "Third"
        ]
    );
    let cards = answer["todos"].as_array().unwrap();
    assert_eq!(cards.len(), 3);
    for (card, status) in cards.iter().zip(["todo", "question", "todo"]) {
        let read = c.read(&card["id"]);
        assert_eq!(card["status"], status);
        assert_eq!(read["revision"], card["revision"]);
    }
    // a file each, whatever a card went through
    assert_eq!(c.files.writes.load(Ordering::Relaxed) - written, 3);
}

#[test]
fn a_change_gives_every_card_its_status_and_place_and_each_its_own_text() {
    let c = Client::new();
    let [a, b, last] = ["a", "b", "last"].map(|title| c.create(title));
    let written = c.files.writes.load(Ordering::Relaxed);
    let mut todos = at_revision(&[&b, &a]);
    todos[0]["edit"] = json!({"new":"Coalesced per folder."});
    let args = json!({"todos":todos,"status":"to_confirm","place":"bottom"});
    let answer = c.request("update_todos", args);
    assert_eq!(answer.changed.as_ref(), Some(&c.project_id));
    let Reply::Text(answer) = answer.result.unwrap() else {
        panic!()
    };
    let answer: Value = serde_json::from_str(&answer).unwrap();
    assert_eq!(
        c.board(),
        [
            "last",
            "b\n\nCoalesced per folder. (ToConfirm)",
            "a (ToConfirm)"
        ]
    );
    assert_eq!(c.files.writes.load(Ordering::Relaxed) - written, 2);
    // the revisions answered are those the next change needs, a card moved alone keeps its own
    c.set(&answer["todos"][0], "done").unwrap();
    let place = json!({"todos":at_revision(&[&last]),"place":"bottom"});
    let moved = c.call("update_todos", place).unwrap();
    assert_eq!(moved["todos"][0]["revision"], last["revision"]);
}

#[test]
fn cards_go_together_on_top_or_after_an_open_card() {
    let c = Client::new();
    let [a, b, d, e] = ["a", "b", "d", "e"].map(|title| c.create(title));
    let put = |cards: &[&Value], place: &str| {
        let args = json!({"todos":at_revision(cards),"place":place});
        c.call("update_todos", args).unwrap();
        c.board()
    };
    assert_eq!(put(&[&e, &d], "top"), ["e", "d", "a", "b"]);
    assert_eq!(put(&[&e, &d], id_of(&a)), ["a", "e", "d", "b"]);
    let new = json!({"todos":[{"title":"x"},{"title":"y"}],"place":b["id"]});
    c.call("create_todos", new).unwrap();
    assert_eq!(c.board(), ["a", "e", "d", "b", "x", "y"]);
}

#[test]
fn an_edit_replaces_one_passage_or_adds_a_paragraph() {
    let c = Client::new();
    let card = json!({"title":"Fix the watcher","description":"It stops.\n\n- on Linux"});
    let card = c.call("create_todos", json!({"todos":[card]})).unwrap()["todos"][0].clone();
    let card = c.edit(&card, json!({"old":"Fix","new":"Restart"})).unwrap();
    let card = c
        .edit(&card, json!({"old":"It stops.","new":"It stops\nat once."}))
        .unwrap();
    let card = c
        .edit(&card, json!({"new":"\nDone: one per folder.\n"}))
        .unwrap();
    assert_eq!(
        c.text(&card),
        "Restart the watcher\n\nIt stops\nat once.\n\n- on Linux\n\nDone: one per folder."
    );
    let card = c
        .edit(
            &card,
            json!({"old":"- on Linux\n\nDone: one per folder.","new":""}),
        )
        .unwrap();
    assert_eq!(c.text(&card), "Restart the watcher\n\nIt stops\nat once.");

    let passage = Err(Failure::Passage(id_of(&card).into()));
    for old in ["gone", "t", "watcher\n\nIt"] {
        assert_eq!(
            c.edit(&card, json!({"old":old,"new":"x"})),
            passage,
            "{old}"
        );
    }
    let title = Err(Failure::invalid("a title is one line, not blank"));
    for (old, new) in [("Restart the watcher", " "), ("the", "the\nwhole")] {
        assert_eq!(c.edit(&card, json!({"old":old,"new":new})), title, "{old}");
    }
}

#[test]
fn a_call_refused_leaves_cards_and_files_as_they_were() {
    let c = Client::new();
    let [a, b] = ["a", "b"].map(|title| c.create(title));
    let stale = c.create("stale");
    c.set(&stale, "in_progress").unwrap();
    let done = c.create("done");
    c.set(&done, "done").unwrap();
    let before = c.store.notes(&c.files, &c.book).unwrap();
    let files = c.files.files.lock().unwrap().clone();

    let place = Failure::invalid("place must be top, bottom, or the ID of another card, not done");
    let two = at_revision(&[&a, &b]);
    let edits = |edit: Value| {
        let mut todos = two.clone();
        todos[0]["edit"] = json!({"new":"kept out"});
        todos[1]["edit"] = edit;
        json!({"todos":todos,"status":"done"})
    };
    let new = |place: &str| json!({"todos":[{"title":"x"},{"title":"y"}],"place":place});
    for (tool, args, refusal) in [
        (
            "update_todos",
            json!({"todos":at_revision(&[&a, &stale]),"status":"done"}),
            conflict(&stale),
        ),
        (
            "update_todos",
            json!({"todos":[two[0], {"id":"gone","revision":"0"}],"status":"done"}),
            missing("gone"),
        ),
        (
            "update_todos",
            edits(json!({"old":"gone","new":"x"})),
            Failure::Passage(id_of(&b).into()),
        ),
        (
            "update_todos",
            edits(json!({"old":"b","new":""})),
            Failure::invalid("a title is one line, not blank"),
        ),
        (
            "update_todos",
            json!({"todos":two,"place":"gone"}),
            place.clone(),
        ),
        (
            "update_todos",
            json!({"todos":two,"place":a["id"]}),
            place.clone(),
        ),
        (
            "update_todos",
            json!({"todos":two,"place":done["id"]}),
            place.clone(),
        ),
        ("create_todos", new("gone"), place.clone()),
        ("create_todos", new(id_of(&done)), place),
    ] {
        assert_eq!(c.call(tool, args.clone()), Err(refusal), "{args}");
    }
    assert_eq!(c.store.notes(&c.files, &c.book).unwrap(), before);
    assert_eq!(*c.files.files.lock().unwrap(), files);
}

#[test]
fn a_rule_broken_is_told_before_any_card_is_read() {
    let c = Client::new();
    let card = json!({"id":"a","revision":"0"});
    let long = "x".repeat(MAX_NOTE_BYTES);
    for (tool, args, rule) in [
        (
            "create_todos",
            json!({"todos":[]}),
            "a call takes from 1 to 20 cards",
        ),
        (
            "create_todos",
            json!({"todos":vec![json!({"title":"x"}); 21]}),
            "a call takes from 1 to 20 cards",
        ),
        (
            "create_todos",
            json!({"todos":[{"title":" "}]}),
            "a title is one line, not blank",
        ),
        (
            "create_todos",
            json!({"todos":[{"title":"x\ny"}]}),
            "a title is one line, not blank",
        ),
        (
            "create_todos",
            json!({"todos":[{"title":"x","description":long}]}),
            "a card, or a sub-task, holds at most 1048576 bytes of text",
        ),
        (
            "update_todos",
            json!({"todos":[]}),
            "a call takes from 1 to 20 cards",
        ),
        (
            "update_todos",
            json!({"todos":[card]}),
            "nothing to change in card a, give an edit, sub-tasks, a status, a place or into",
        ),
        (
            "update_todos",
            json!({"todos":[card, card],"status":"done"}),
            "a is there twice",
        ),
        (
            "update_todos",
            json!({"todos":[{"id":"a","revision":"0","edit":{"new":" "}}]}),
            "new is blank, there is nothing to add",
        ),
        (
            "update_todos",
            json!({"todos":[{"id":"a","revision":"0","edit":{"old":"","new":"x"}}]}),
            "old is empty, leave it out to add new at the end",
        ),
        ("list_todos", json!({"limit":21}), "limit goes from 1 to 20"),
    ] {
        assert_eq!(c.call(tool, args), Err(Failure::invalid(rule)));
    }
    assert_eq!(
        Failure::invalid("a title is one line, not blank").to_string(),
        "Invalid arguments: a title is one line, not blank."
    );
}
