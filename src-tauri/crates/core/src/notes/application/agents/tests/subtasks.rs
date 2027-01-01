//! What the agents read and change of a card's sub-tasks.
use super::*;
use crate::notes::domain::agents::MAX_ANSWERED;
use crate::notes::domain::{ImageKind, ImageTarget, PreparedImage, Subtask, MAX_SUBTASKS};

impl Client {
    /// A card with these sub-tasks to do, as the answer tells it.
    fn split(&self, title: &str, subtasks: &[&str]) -> Value {
        let subtasks: Vec<_> = subtasks
            .iter()
            .map(|title| json!({"title": title}))
            .collect();
        let todos = json!([{"title": title, "subtasks": subtasks}]);
        let answer = self.call("create_todos", json!({ "todos": todos }));
        answer.unwrap()["todos"][0].clone()
    }

    /// The board's cards from the top, each with its sub-tasks: `title (status) [sub-task
    /// (status)]`.
    fn whole(&self) -> Vec<String> {
        shown(self.store.notes(&self.files, &self.book).unwrap())
    }

    /// One card changed at the revision of `card`: its answer.
    fn change(&self, card: &Value, mut change: Value) -> Result<Value, Failure> {
        change["id"] = card["id"].clone();
        change["revision"] = card["revision"].clone();
        self.call("update_todos", json!({ "todos": [change] }))
    }

    /// Cards put into another, at their revisions.
    fn put_into(&self, cards: &[&Value], into: &Value) -> Result<Value, Failure> {
        let args = json!({"todos": at_revision(cards), "into": into["id"]});
        self.call("update_todos", args)
    }
}

fn shown(mut notes: Vec<Note>) -> Vec<String> {
    notes.sort_by(|a, b| a.position.total_cmp(&b.position));
    let status = |status: Value| match status.as_str().unwrap() {
        "todo" => String::new(),
        other => format!(" ({other})"),
    };
    let part = |s: &Subtask| s.text.clone() + &status(json!(s.status));
    let card = |note: &Note| {
        let parts: Vec<_> = note.subtasks.iter().map(part).collect();
        let parts = parts.join(", ");
        let own = note.text.clone() + &status(json!(note.status()));
        if parts.is_empty() {
            own
        } else {
            format!("{own} [{parts}]")
        }
    };
    notes.iter().map(card).collect()
}

fn png() -> PreparedImage {
    PreparedImage {
        kind: ImageKind::Png,
        width: 64,
        height: 32,
        original: vec![1],
        thumb: vec![2],
    }
}

#[test]
fn a_card_is_added_with_its_subtasks_in_one_file_and_read_with_them() {
    let c = Client::new();
    let todos = json!([
        {"title": "Release", "subtasks": [
            {"title": " macOS ", "description": "Signed.", "status": "done"},
            {"title": "Linux", "status": "in_progress"},
            {"title": "Windows"},
        ]},
        {"title": "Alone"},
    ]);
    let answer = c.call("create_todos", json!({ "todos": todos })).unwrap();
    assert_eq!(c.files.writes.load(Ordering::Relaxed), 3); // the project's own, then one a card
    let [release, alone] = [0, 1].map(|i| answer["todos"][i].clone());
    assert!(alone.get("subtasks").is_none());

    let read = c.read(&release["id"]);
    assert_eq!(read["revision"], release["revision"]);
    let id = |i: usize| release["subtasks"][i]["id"].clone();
    assert_eq!(
        read["subtasks"],
        json!([
            {"id": id(0), "status": "done", "title": "macOS", "description": "Signed.", "images": []},
            {"id": id(1), "status": "in_progress", "title": "Linux", "description": "", "images": []},
            {"id": id(2), "status": "todo", "title": "Windows", "description": "", "images": []},
        ])
    );
    let told: Vec<_> = (0..3)
        .map(|i| json!({"id": id(i), "status": read["subtasks"][i]["status"]}))
        .collect();
    assert_eq!(release["subtasks"], json!(told));

    let rows = c.call("list_todos", json!({})).unwrap();
    let counts = |i: usize| {
        [
            &rows["todos"][i]["subtaskCount"],
            &rows["todos"][i]["subtasksDone"],
        ]
    };
    assert_eq!(counts(0), [&json!(3), &json!(1)]);
    assert_eq!(counts(1), [&Value::Null, &Value::Null]);
}

#[test]
fn a_phrase_in_a_subtask_finds_its_card() {
    let c = Client::new();
    c.split("Release", &["macOS", "Finestra VUÒTA"]);
    c.create("other");
    let found = |query: &str| {
        let page = c.call("list_todos", json!({ "query": query })).unwrap();
        let rows = page["todos"].as_array().unwrap().iter();
        rows.map(|row| row["title"].clone()).collect::<Vec<_>>()
    };
    assert_eq!(found("vuòta"), ["Release"]);
    assert_eq!(found("other"), ["other"]);
    assert!(found("gone").is_empty());
}

#[test]
fn a_card_is_read_to_the_end_of_its_last_subtask_whatever_a_page_cuts() {
    let c = Client::new();
    // each about half a page once escaped, and one with nothing in it
    let long = |name: &str| format!("{name}\n\n{}", "\"è\"\n".repeat(1200));
    let note = c.write(&c.book, &long("card"));
    let shop = (&c.files, &c.book);
    let add = |part: NotePart, images: usize| {
        let images = (0..images).map(|_| png()).collect();
        let target = ImageTarget::Part { part };
        c.store.add_images(shop.0, shop.1, target, images).unwrap();
    };
    add(NotePart::own(&note.id), 2);
    for (text, images) in [(long("one"), 90), (String::new(), 0), (long("three"), 1)] {
        let changed = c.store.add_subtask(shop.0, shop.1, &note.id, text);
        let subtask = changed.unwrap()[0].subtasks.last().unwrap().id.clone();
        if images > 0 {
            let note = note.id.clone();
            add(
                NotePart {
                    note,
                    subtask: Some(subtask),
                },
                images,
            );
        }
    }
    let note = c.store.notes(shop.0, shop.1).unwrap().remove(0);

    let mut whole = json!({"title": "", "description": "", "images": [], "subtasks": []});
    let append = |to: &mut Value, page: &Value| {
        for text in ["title", "description"] {
            let more = to[text].as_str().unwrap().to_owned() + page[text].as_str().unwrap();
            to[text] = more.into();
        }
        let images = page["images"].as_array().unwrap().iter();
        let ids = images.map(|image| image["id"].clone());
        to["images"].as_array_mut().unwrap().extend(ids);
    };
    let (mut cursor, mut pages, mut again) = (Value::Null, 0, 0);
    loop {
        let args = json!({"todoId": note.id, "cursor": cursor});
        let page = c.call("get_todo", args).unwrap();
        append(&mut whole, &page);
        for part in page["subtasks"].as_array().unwrap() {
            let subtasks = whole["subtasks"].as_array_mut().unwrap();
            if subtasks.last().is_some_and(|last| last["id"] == part["id"]) {
                again += 1;
            } else {
                let id = &part["id"];
                subtasks.push(json!({"id": id, "title": "", "description": "", "images": []}));
            }
            append(subtasks.last_mut().unwrap(), part);
        }
        pages += 1;
        assert!(pages < 9);
        cursor = page["cursor"].clone();
        if cursor.is_null() {
            break;
        }
    }
    assert!(pages > 2 && again > 0, "{pages} pages, {again} cut");
    let ids = |images: &[crate::notes::domain::NoteImage]| -> Vec<String> {
        images.iter().map(|i| i.id.clone()).collect()
    };
    let split = |text: &str| {
        let (title, description) = text.split_once("\n\n").unwrap_or_default();
        (title.to_owned(), description.trim_end().to_owned())
    };
    let (title, description) = split(&note.text);
    let subtasks: Vec<_> = note
        .subtasks
        .iter()
        .map(|s| {
            let (title, description) = split(&s.text);
            json!({"id": s.id, "title": title, "description": description, "images": ids(&s.images)})
        })
        .collect();
    let expected = json!({"title": title, "description": description,
        "images": ids(&note.images), "subtasks": subtasks});
    assert_eq!(whole, expected);
}

#[test]
fn an_image_of_a_subtask_is_seen_by_its_card_s_id() {
    let c = Client::new();
    let card = c.split("Release", &["Linux"]);
    let part = NotePart {
        note: id_of(&card).into(),
        subtask: Some(id_of(&card["subtasks"][0]).into()),
    };
    let target = ImageTarget::Part { part };
    let images = vec![png()];
    c.store
        .add_images(&c.files, &c.book, target, images)
        .unwrap();
    let read = c.read(&card["id"]);
    assert_eq!(read["images"], json!([]));
    let image = &read["subtasks"][0]["images"][0];
    assert_eq!(image["mimeType"], "image/png");
    let seen = |todo: &Value| {
        let args = json!({"todoId": todo, "imageId": image["id"], "size": "full"});
        c.request("get_image", args).result
    };
    assert!(matches!(seen(&card["id"]), Ok(Reply::Image(ImageKind::Png, bytes)) if bytes == [1]));
    let subtask = &card["subtasks"][0];
    assert!(matches!(seen(&subtask["id"]), Err(Failure::Invalid(_))));
}

#[test]
fn a_call_changes_a_card_and_its_subtasks_together() {
    let c = Client::new();
    let card = c.split("Release", &["macOS", "Linux", "Windows"]);
    c.create("below");
    let id = |i: usize| card["subtasks"][i]["id"].clone();
    let written = c.files.writes.load(Ordering::Relaxed);
    let args = json!({
        "status": "to_confirm",
        "todos": [{
            "id": card["id"], "revision": card["revision"],
            "edit": {"new": "Two of three."},
            "subtasks": [
                {"id": id(0), "status": "done", "edit": {"new": "Signed."}},
                {"id": id(1), "status": "in_progress", "edit": {"old": "Linux", "new": "Debian"}},
            ],
            "addSubtasks": [{"title": "FreeBSD", "description": "If it builds."}],
        }],
    });
    let answer = c.call("update_todos", args).unwrap();
    assert_eq!(
        c.whole(),
        [
            "Release\n\nTwo of three. (to_confirm) [macOS\n\nSigned. (done), Debian (in_progress), \
             Windows, FreeBSD\n\nIf it builds.]",
            "below"
        ]
    );
    assert_eq!(c.files.writes.load(Ordering::Relaxed) - written, 1);
    let told = &answer["todos"][0];
    assert_eq!(told["subtasks"].as_array().unwrap().len(), 4);
    // the answer is what the next change needs, the one before is stale
    let next = json!({"subtasks": [{"id": told["subtasks"][3]["id"], "status": "done"}]});
    assert_eq!(c.change(&card, next.clone()), Err(conflict(&card)));
    c.change(told, next).unwrap();
}

#[test]
fn subtasks_taken_out_are_cards_below_theirs_wherever_it_goes() {
    let c = Client::new();
    c.create("above");
    let card = c.split("Release", &["macOS", "Linux", "Windows"]);
    let id = |i: usize| card["subtasks"][i]["id"].clone();
    let args = json!({
        "place": "top",
        "todos": [{
            "id": card["id"], "revision": card["revision"],
            "subtasks": [
                {"id": id(0), "takeOut": true, "status": "in_progress"},
                {"id": id(2), "takeOut": true, "edit": {"new": "Not signed."}},
            ],
        }],
    });
    let answer = c.call("update_todos", args).unwrap();
    assert_eq!(
        c.whole(),
        [
            "Release [Linux]",
            "macOS (in_progress)",
            "Windows\n\nNot signed.",
            "above"
        ]
    );
    let told = answer["todos"].as_array().unwrap();
    let ids: Vec<_> = told.iter().map(|card| card["id"].clone()).collect();
    assert_eq!(ids, [card["id"].clone(), id(0), id(2)]);
    c.set(&told[1], "to_confirm").unwrap();
}

#[test]
fn cards_put_into_another_are_its_last_subtasks_in_their_order() {
    let c = Client::new();
    let into = c.split("Release", &["macOS"]);
    let [a, b, d] = ["asked", "started", "closed"].map(|title| c.create(title));
    let a = c.set(&a, "question").unwrap();
    let b = c.set(&b, "in_progress").unwrap();
    let d = c.set(&d, "done").unwrap();
    let mut todos = at_revision(&[&b, &d, &a]);
    todos[2]["edit"] = json!({"new": "Which one?"});
    let args = json!({"todos": todos, "into": into["id"]});
    let answer = c.call("update_todos", args).unwrap();
    assert_eq!(
        c.whole(),
        ["Release [macOS, started (in_progress), closed (done), asked\n\nWhich one?]"]
    );
    // the one card left tells them by the ids they had
    let told = answer["todos"].as_array().unwrap();
    assert_eq!((told.len(), &told[0]["id"]), (1, &into["id"]));
    let subtasks = told[0]["subtasks"].as_array().unwrap().iter();
    let ids: Vec<_> = subtasks.map(|s| s["id"].clone()).skip(1).collect();
    assert_eq!(ids, [&b, &d, &a].map(|card| card["id"].clone()));
    let where_now = format!(
        "{} is a sub-task of card {}, use its ID",
        id_of(&a),
        id_of(&into)
    );
    assert_eq!(
        c.call("get_todo", json!({"todoId": a["id"]})),
        Err(Failure::invalid(where_now))
    );
}

#[test]
fn a_change_to_subtasks_refused_leaves_every_card_as_it_was() {
    let c = Client::new();
    let card = c.split("Release", &["macOS", "Linux"]);
    let other = c.split("Other", &["theirs"]);
    let single = c.create("single");
    let part = |i: usize| card["subtasks"][i]["id"].clone();
    let before = c.store.notes(&c.files, &c.book).unwrap();
    let files = c.files.contents();
    let id = |value: &Value| value.as_str().unwrap().to_owned();
    let rule = |rule: String| Failure::invalid(rule);

    let theirs = &other["subtasks"][0]["id"];
    let many = vec![json!({"title": "x"}); MAX_SUBTASKS - 1];
    for (change, refusal) in [
        (
            json!({"subtasks": [{"id": part(0), "status": "done"}, {"id": theirs, "status": "done"}]}),
            rule(format!(
                "card {} has no sub-task {}, read it again",
                id_of(&card),
                id(theirs)
            )),
        ),
        (
            json!({"subtasks": [{"id": part(0), "status": "done"},
                {"id": part(1), "edit": {"old": "gone", "new": "x"}}]}),
            Failure::Passage(id(&part(1))),
        ),
        (
            json!({"subtasks": [{"id": part(1), "edit": {"old": "Linux", "new": " "}}]}),
            rule("a title is one line, not blank".into()),
        ),
        (
            json!({ "addSubtasks": many }),
            rule(format!("a card holds at most {MAX_SUBTASKS} sub-tasks")),
        ),
    ] {
        assert_eq!(c.change(&card, change.clone()), Err(refusal), "{change}");
    }
    let too_many =
        json!([{"title": "x", "subtasks": vec![json!({"title": "x"}); MAX_SUBTASKS + 1]}]);
    assert!(c
        .call("create_todos", json!({ "todos": too_many }))
        .is_err());

    let gone = json!({"id": "gone"});
    assert_eq!(c.put_into(&[&single], &gone), Err(missing("gone")));
    assert_eq!(
        c.put_into(&[&single, &other], &card),
        Err(rule(format!(
            "card {} has sub-tasks, so it goes into no other card",
            id_of(&other)
        )))
    );
    assert_eq!(
        c.put_into(&[&single, &card], &card),
        Err(rule(format!(
            "card {} cannot go into itself, leave it out of todos",
            id_of(&card)
        )))
    );
    assert!(matches!(
        c.put_into(&[&single], &card["subtasks"][0]),
        Err(Failure::Invalid(_))
    ));
    // what the user has open is neither changed nor given anything
    c.store
        .edit_started(c.book.key(), id_of(&card), "box".into());
    let editing = Err(Failure::Editing(id_of(&card).into()));
    let done = json!({"subtasks": [{"id": part(0), "status": "done"}]});
    assert_eq!(c.change(&card, done), editing);
    assert_eq!(c.put_into(&[&single], &card), editing);

    assert_eq!(c.store.notes(&c.files, &c.book).unwrap(), before);
    assert_eq!(c.files.contents(), files);
}

#[test]
fn a_rule_of_subtasks_broken_is_told_before_any_card_is_read() {
    let c = Client::new();
    let its_card_s =
        "a sub-task is todo, in_progress or done, give question or to_confirm to its card";
    let new = |subtask: Value| json!({"todos": [{"title": "x", "subtasks": [subtask]}]});
    let changed = |key: &str, subtasks: Value| json!({"todos": [{"id": "a", "revision": "0", key: subtasks}]});
    let into = |more: Value| {
        let mut args = json!({"todos": [{"id": "a", "revision": "0"}], "into": "b"});
        args.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        args
    };
    let alone = "into goes without status and place, the cards go last in the one it names";
    for (tool, args, rule) in [
        (
            "create_todos",
            new(json!({"title": "x", "status": "to_confirm"})),
            its_card_s,
        ),
        (
            "create_todos",
            new(json!({"title": "x\ny"})),
            "a title is one line, not blank",
        ),
        (
            "update_todos",
            changed("addSubtasks", json!([{"title": "x", "status": "question"}])),
            its_card_s,
        ),
        (
            "update_todos",
            changed("subtasks", json!([{"id": "b", "status": "to_confirm"}])),
            its_card_s,
        ),
        (
            "update_todos",
            changed("subtasks", json!([{"id": "b", "takeOut": false}])),
            "nothing to change in sub-task b, give an edit, a status or takeOut",
        ),
        (
            "update_todos",
            changed(
                "subtasks",
                json!([{"id": "b", "takeOut": true}, {"id": "b", "status": "done"}]),
            ),
            "b is there twice",
        ),
        (
            "update_todos",
            changed("subtasks", json!([])),
            "nothing to change in card a, give an edit, sub-tasks, a status, a place or into",
        ),
        ("update_todos", into(json!({"status": "todo"})), alone),
        ("update_todos", into(json!({"place": "top"})), alone),
    ] {
        assert_eq!(
            c.call(tool, args.clone()),
            Err(Failure::invalid(rule)),
            "{args}"
        );
    }
}

#[test]
fn a_disk_that_fails_between_the_files_of_a_call_leaves_one_copy_of_everything() {
    let texts = |c: &Client| {
        // as the next session reads them
        let notes = NotesStore::default().notes(&c.files, &c.book).unwrap();
        let parts = notes.iter().flat_map(|n| &n.subtasks).map(|s| &s.text);
        let title = |text: &String| text.lines().next().unwrap().to_owned();
        let mut texts: Vec<_> = notes
            .iter()
            .map(|n| &n.text)
            .chain(parts)
            .map(title)
            .collect();
        texts.sort_unstable();
        texts
    };
    for (into, files) in [(false, 3), (true, 3)] {
        for kept in 0..files {
            let c = Client::new();
            let card = c.split("Release", &["macOS", "Linux"]);
            let [a, b] = ["a", "b"].map(|title| c.create(title));
            let before = texts(&c);
            c.files.fail_after(kept);
            // the text of a card that gives is changed before it does
            let mut todos = if into {
                at_revision(&[&a, &b])
            } else {
                at_revision(&[&card])
            };
            todos[0]["edit"] = json!({"new": "Changed."});
            let result = if into {
                c.call("update_todos", json!({"todos": todos, "into": card["id"]}))
            } else {
                let out = |i: usize| json!({"id": card["subtasks"][i]["id"], "takeOut": true});
                todos[0]["subtasks"] = json!([out(0), out(1)]);
                c.call("update_todos", json!({ "todos": todos }))
            };
            assert_eq!(result, Err(Failure::Storage), "{into} {kept}");
            c.files.works_again();
            assert_eq!(texts(&c), before, "{into} {kept}");
        }
    }
}

#[test]
fn an_answer_as_long_as_it_can_be_fits_a_reply_and_one_longer_changes_nothing() {
    let c = Client::new();
    let full = |cards: usize, rows: usize| {
        let subtasks = |i: usize| (rows - cards + i) / cards;
        let card = |i: usize| {
            json!({"title": "x", "subtasks": vec![
                json!({"title": "x", "status": "in_progress"}); subtasks(i)]})
        };
        json!({"todos": (0..cards).map(card).collect::<Vec<_>>()})
    };
    let over = c.call("create_todos", full(4, MAX_ANSWERED + 1));
    assert!(matches!(over, Err(Failure::Invalid(_))));
    assert!(c.files.contents().is_empty());

    let mut cards = c.call("create_todos", full(4, MAX_ANSWERED)).unwrap();
    for card in cards["todos"].as_array_mut().unwrap() {
        card.as_object_mut().unwrap().remove("status");
        for subtask in card["subtasks"].as_array_mut().unwrap() {
            subtask["takeOut"] = true.into();
        }
    }
    let out = c.call("update_todos", cards).unwrap();
    assert_eq!(out["todos"].as_array().unwrap().len(), MAX_ANSWERED);
}

#[test]
fn an_undo_in_the_app_keeps_what_an_agent_wrote_since() {
    let c = Client::new();
    let card = c.split("Release", &["macOS", "Linux"]);
    let (book, files, id) = (&c.book, &c.files, id_of(&card));
    let was = c.store.notes(files, book).unwrap()[0].subtasks[0].clone();
    c.store.delete_subtask(files, book, id, &was.id).unwrap();
    let now = c.read(&card["id"]);
    let change = json!({
        "edit": {"new": "Checked."},
        "subtasks": [{"id": now["subtasks"][0]["id"], "status": "done"}],
        "addSubtasks": [{"title": "Windows"}],
    });
    let agent = c.change(&now, change).unwrap();
    c.store.restore_subtask(files, book, id, was, 0).unwrap();
    assert_eq!(
        c.whole(),
        ["Release\n\nChecked. [macOS, Linux (done), Windows]"]
    );
    // and what the agent knew of the card is stale
    let told = &agent["todos"][0];
    assert_eq!(c.set(told, "done"), Err(conflict(&card)));
}
