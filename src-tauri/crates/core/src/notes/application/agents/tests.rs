mod changes;

use std::sync::atomic::Ordering;
use std::sync::Arc;

use serde_json::{json, Value};

use super::*;
use crate::notes::domain::{
    agents::MAX_TEXT, Book, MemoryStorage, Note, NoteStatus, NotesStore, INBOX_BOOK,
};
use crate::projects::application::{
    fake::Told,
    tests::{projects, shop},
    Projects,
};
use crate::projects::domain::{AvatarColor, Location, NameCase, ProjectList};

struct Client {
    projects: Projects,
    store: NotesStore,
    files: MemoryStorage,
    book: Book,
    project_id: String,
    list: String,
}

impl Client {
    fn new() -> Self {
        let project = shop();
        let book = project_book(&project);
        let project_id = project.id.clone();
        let list = ProjectList {
            projects: vec![project],
            active: None,
        };
        let (projects, _) = projects(list, &Arc::new(Told::default()));
        let store = NotesStore::default();
        let files = MemoryStorage::default();
        let list = store.notes(&files, &book).unwrap().open_list;
        Self {
            projects,
            store,
            files,
            book,
            project_id,
            list,
        }
    }
    fn notes(&self) -> Notes<'_> {
        Notes::new(&self.projects, &self.store, &self.files)
    }
    fn request(&self, name: &str, args: Value) -> Answer {
        let op = serde_json::from_value(json!({"name":name,"arguments":args})).unwrap();
        self.notes().for_agent(
            None,
            (name != "list_projects").then_some(self.project_id.as_str()),
            op,
            |_| panic!(),
            &|| false,
        )
    }
    fn call(&self, name: &str, args: Value) -> Result<Value, Failure> {
        let Reply::Text(text) = self.request(name, args).result? else {
            panic!()
        };
        assert!(serde_json::to_vec(&text).unwrap().len() <= MAX_TEXT);
        Ok(serde_json::from_str(&text).unwrap())
    }
    /// A new card at the bottom of the list, as the answer tells it.
    fn create(&self, title: &str) -> Value {
        let args = json!({"listId":self.list,"todos":[{"title":title}]});
        self.call("create_todos", args).unwrap()["todos"][0].clone()
    }
    /// A card given a status at the revision of `card`, as the answer tells it.
    fn set(&self, card: &Value, status: &str) -> Result<Value, Failure> {
        let todos = json!([{"id":card["id"],"revision":card["revision"]}]);
        let answer = self.call("update_todos", json!({"todos":todos,"status":status}))?;
        Ok(answer["todos"][0].clone())
    }
    fn read(&self, id: &Value) -> Value {
        self.call("get_todo", json!({"todoId":id})).unwrap()
    }
}

fn id_of(card: &Value) -> &str {
    card["id"].as_str().unwrap()
}

fn missing(id: &str) -> Failure {
    Failure::Missing(id.into())
}

fn conflict(card: &Value) -> Failure {
    Failure::Conflict(id_of(card).into())
}

#[test]
fn the_deepest_unique_resolved_directory_selects_the_project() {
    let dir = tempfile::tempdir().unwrap();
    let nested = dir.path().join("nested");
    let folder = |p: &Path| Location::Local {
        root: p.to_str().unwrap().into(),
    };
    let mut list = ProjectList::default();
    let parent = list
        .add("parent", vec![folder(dir.path())], NameCase::Kept)
        .unwrap();
    let child = list
        .add("child", vec![folder(&nested)], NameCase::Kept)
        .unwrap();
    let here = nested.join("src");
    let matched = |list: &ProjectList, path: &Path| {
        list.project_for_directory(path, NameCase::Kept, |p| Some(p.into()))
            .map(|project| project.id.clone())
    };
    assert_eq!(matched(&list, dir.path()), Some(parent.id));
    assert_eq!(matched(&list, &here), Some(child.id));
    assert!(list
        .project_for_directory(&here, NameCase::Kept, |p| (p != nested)
            .then(|| p.to_path_buf()))
        .is_none());
    list.projects.push(Project::new(
        "other".into(),
        [folder(&nested)],
        AvatarColor::FIRST,
    ));
    assert_eq!(matched(&list, &here), None);
}

#[test]
fn project_pages_include_new_and_folderless_projects_and_no_folder_path() {
    let c = Client::new();
    let review = Project::new(
        "Review".into(),
        [Location::Wsl {
            distro: "Ubuntu".into(),
            root: "/private/path".into(),
        }],
        AvatarColor::FIRST,
    );
    let id = review.id.clone();
    c.projects
        .update_stored(|list| {
            list.projects.push(review);
            for i in 1..MAX_ROWS {
                list.projects.push(Project::new(
                    format!("Folderless {i}"),
                    [],
                    AvatarColor::FIRST,
                ));
            }
            Ok(())
        })
        .unwrap();
    let first = c.call("list_projects", json!({})).unwrap();
    assert_eq!(first["projects"].as_array().unwrap().len(), MAX_ROWS);
    assert_eq!(first["currentProjectId"], Value::Null);
    assert_eq!(first["projects"][1], json!({"id":id, "name":"Review"}));
    assert!(!first.to_string().contains("/private/path"));
    let next = json!({"cursor":first["cursor"]});
    let last = c.call("list_projects", next.clone()).unwrap();
    assert_eq!(last["projects"].as_array().unwrap().len(), 1);
    assert!(last.get("cursor").is_none());
    let lists = |project_id: &str| {
        c.notes()
            .for_agent(
                None,
                Some(project_id),
                Operation::ListLists { cursor: None },
                |_| panic!(),
                &|| false,
            )
            .result
    };
    let Reply::Text(text) = lists(&id).unwrap() else {
        panic!()
    };
    assert!(!text.contains("/private/path"));
    assert_eq!(
        serde_json::from_str::<Value>(&text).unwrap()["projectId"],
        id
    );
    assert!(lists(last["projects"][0]["id"].as_str().unwrap()).is_ok());
    assert!(matches!(lists(INBOX_BOOK), Err(Failure::Unavailable)));
    c.projects
        .update_stored(|list| {
            list.projects[0].name.push('!');
            Ok(())
        })
        .unwrap();
    assert_eq!(c.call("list_projects", next), Err(Failure::Cursor));
    let every = Operation::ListProjects { cursor: None };
    let named = c
        .notes()
        .for_agent(None, Some(&id), every, |_| panic!(), &|| false);
    assert!(matches!(named.result, Err(Failure::Invalid(_))));
}

#[test]
fn a_submitted_project_save_survives_the_end_of_the_editor() {
    let c = Client::new();
    let card = c.create("review");
    let id = id_of(&card);
    let editing = Err(Failure::Editing(id.into()));
    assert!(c.store.pending_save(INBOX_BOOK, id).is_none());
    c.store.edit_started(c.book.key(), id, "editor".into());
    let saving = c.store.pending_save(c.book.key(), id);
    c.store.edit_finished("editor");
    assert_eq!(c.set(&card, "done"), editing);
    drop(saving);
    assert_eq!(c.set(&card, "done").unwrap()["status"], "done");
}

#[test]
fn two_writers_share_a_revision_and_the_editor_owns_it_until_saved() {
    let c = Client::new();
    let card = c.create("review");
    let id = id_of(&card);
    c.store.edit_started(c.book.key(), id, "token".into());
    c.store.edit_finished("other");
    let editing = Err(Failure::Editing(id.into()));
    assert_eq!(c.set(&card, "in_progress"), editing);
    c.store
        .set_note_text(&c.files, &c.book, id, "edited".into())
        .unwrap();
    c.store.edit_finished("token");
    assert_eq!(c.set(&card, "in_progress"), Err(conflict(&card)));
    let now = c.read(&card["id"]);
    c.create("second");
    c.store
        .place_note(&c.files, &c.book, id, &c.list, None)
        .unwrap();
    std::thread::scope(|s| {
        let take = || c.set(&now, "in_progress");
        let a = s.spawn(take);
        let b = s.spawn(take);
        let replies = [a.join().unwrap(), b.join().unwrap()];
        assert_eq!(replies.iter().filter(|r| r.is_ok()).count(), 1);
        assert!(replies.contains(&Err(conflict(&card))));
    });
    let taken = c.read(&card["id"]);
    assert_eq!(
        (&taken["title"], &taken["status"]),
        (&json!("edited"), &json!("in_progress"))
    );

    // the status it has already is no change, so nothing is written
    c.files.fail_writes.store(true, Ordering::Relaxed);
    let same = json!({"todos":[{"id":id,"revision":taken["revision"]}],"status":"in_progress"});
    let same = c.request("update_todos", same);
    assert!(same.result.is_ok() && same.changed.is_none());
    assert_eq!(c.set(&taken, "done"), Err(Failure::Storage));
    c.files.fail_writes.store(false, Ordering::Relaxed);
    assert_eq!(c.set(&taken, "done"), Err(conflict(&card)));
    assert_eq!(c.store.count(&c.files, &c.book).unwrap().done, 0);
}

#[test]
fn a_status_or_its_start_changed_alone_breaks_a_revision_a_place_does_not() {
    let c = Client::new();
    let card = c.create("review");
    let id = id_of(&card);
    let below = c.create("below");
    let revision = || c.read(&card["id"])["revision"].clone();
    c.store
        .place_note(&c.files, &c.book, id, &c.list, below["id"].as_str())
        .unwrap();
    assert_eq!(revision(), card["revision"]);

    let started = c
        .store
        .set_note_status(&c.files, &c.book, id, NoteStatus::InProgress, Some(5))
        .unwrap();
    let in_progress = revision();
    assert_ne!(in_progress, card["revision"]);
    let since = started.since + 1;
    c.store
        .restore_note(&c.files, &c.book, Note { since, ..started })
        .unwrap();
    assert_ne!(revision(), in_progress);
}

#[test]
fn a_late_match_and_tied_positions_page_without_gaps_or_repeats() {
    let c = Client::new();
    for (text, position) in [("a", 2.), ("b", 2.), ("c", 2.), ("first", 1.)] {
        let mut note = c
            .store
            .add_note(&c.files, &c.book, &c.list, text.into())
            .unwrap();
        note.position = position;
        c.store.restore_note(&c.files, &c.book, note).unwrap();
    }

    let mut cursor = Value::Null;
    let mut seen = Vec::new();
    for _ in 0..4 {
        let page = c
            .call(
                "list_todos",
                json!({"listId":c.list,"limit":1,"cursor":cursor}),
            )
            .unwrap();
        let rows = page["todos"].as_array().unwrap();
        assert_eq!(rows.len(), 1);
        seen.push(rows[0]["title"].as_str().unwrap().to_owned());
        cursor = page["cursor"].clone();
        if cursor.is_null() {
            break;
        }
    }
    assert!(cursor.is_null());
    assert_eq!(seen.first().map(String::as_str), Some("first"));
    seen.sort();
    assert_eq!(seen, ["a", "b", "c", "first"]);
}

#[test]
fn a_row_has_the_start_of_a_card_and_the_whole_comes_in_pages() {
    let c = Client::new();
    let title = "🪴".repeat(161);
    let description = "  - \\\"bùg\"\n\n".repeat(9000);
    let text = format!("\n{title}\n\n{description}");
    let note = c.store.add_note(&c.files, &c.book, &c.list, text).unwrap();
    let rows = c.call("list_todos", json!({"listId":c.list})).unwrap();
    let row = &rows["todos"][0];
    let chars = |part: &Value| part.as_str().unwrap().chars().count();
    assert_eq!(
        (chars(&row["title"]), chars(&row["description"])),
        (160, 160)
    );
    assert_eq!(row["truncated"], true);

    let mut cursor = Value::Null;
    let mut whole = [String::new(), String::new()];
    let mut pages = 0;
    loop {
        let page = c
            .call("get_todo", json!({"todoId":note.id,"cursor":cursor}))
            .unwrap();
        for (part, whole) in ["title", "description"].iter().zip(&mut whole) {
            whole.push_str(page[part].as_str().unwrap());
        }
        pages += 1;
        cursor = page["cursor"].clone();
        if cursor.is_null() {
            break;
        }
    }
    assert!(pages > 1);
    assert_eq!(whole, [title.as_str(), description.trim_end()]);

    let short = c.create("short");
    let query = json!({"listId":c.list,"query":"short"});
    let rows = c.call("list_todos", query).unwrap();
    assert_eq!(
        rows["todos"],
        json!([{"id":short["id"],"title":"short","description":"","truncated":false,
            "status":"todo","number":2,"revision":short["revision"],"imageCount":0}])
    );
}

#[test]
fn pages_bind_filters_and_order_and_keep_the_inbox_private() {
    let c = Client::new();
    for _ in 0..6 {
        c.create("BÙG");
    }
    let first = c
        .call("list_todos", json!({"listId":c.list,"query":"bùg"}))
        .unwrap();
    assert_eq!(first["todos"].as_array().unwrap().len(), 5);
    assert_eq!(
        c.call(
            "list_todos",
            json!({"listId":c.list,"cursor":first["cursor"]})
        ),
        Err(Failure::Cursor)
    );
    let second = json!({"listId":c.list,"query":"bùg","cursor":first["cursor"]});
    let last = c.call("list_todos", second.clone()).unwrap();
    assert_eq!(last["todos"].as_array().unwrap().len(), 1);
    assert!(last.get("cursor").is_none());
    c.create("another");
    assert_eq!(c.call("list_todos", second), Err(Failure::Cursor));
    let inbox = c.store.notes(&c.files, &Book::Inbox).unwrap().open_list;
    let private = c
        .store
        .add_note(&c.files, &Book::Inbox, &inbox, "private".into())
        .unwrap();
    assert_eq!(
        c.call("get_todo", json!({"todoId":private.id})),
        Err(missing(&private.id))
    );
    assert_eq!(
        c.call("list_todos", json!({"listId":c.list,"query":"private"}))
            .unwrap(),
        json!({"todos":[]})
    );
}

#[test]
fn a_card_in_to_do_has_its_number_whatever_the_filter_or_the_page() {
    let c = Client::new();
    let [_, started, ..] = ["a", "b", "c", "d", "e"].map(|title| c.create(title));
    c.set(&started, "in_progress").unwrap();
    let numbers = |args: Value| {
        let mut all = json!({"listId":c.list});
        all.as_object_mut()
            .unwrap()
            .extend(args.as_object().unwrap().clone());
        let page = c.call("list_todos", all).unwrap();
        let numbers: Vec<(String, Value)> = page["todos"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| (row["title"].as_str().unwrap().into(), row["number"].clone()))
            .collect();
        (numbers, page["cursor"].clone())
    };
    let row = |title: &str, number: Value| (title.to_string(), number);
    let (first, cursor) = numbers(json!({"limit":3}));
    assert_eq!(
        first,
        [
            row("a", json!(1)),
            row("b", Value::Null),
            row("c", json!(2))
        ]
    );
    let (second, _) = numbers(json!({"limit":3,"cursor":cursor}));
    assert_eq!(second, [row("d", json!(3)), row("e", json!(4))]);
    assert_eq!(numbers(json!({"query":"d"})).0, [row("d", json!(3))]);
    assert_eq!(
        numbers(json!({"status":"in_progress"})).0,
        [row("b", Value::Null)]
    );
    assert_eq!(numbers(json!({"status":"todo"})).0.len(), 4);
}

#[test]
fn a_marked_image_only_card_exposes_just_its_displayed_files() {
    use crate::notes::domain::{agents::MAX_IMAGE, ImageKind, ImageTarget, Mark, PreparedImage};
    let c = Client::new();
    let png = |original, thumb| PreparedImage {
        kind: ImageKind::Png,
        width: 64,
        height: 32,
        original,
        thumb,
    };
    let card = c
        .store
        .add_images(
            &c.files,
            &c.book,
            ImageTarget::New {
                list: c.list.clone(),
            },
            vec![png(vec![1], vec![2]), png(vec![0; MAX_IMAGE + 1], vec![3])],
        )
        .unwrap();
    let original = &card.images[0].id;
    let before = c.call("get_todo", json!({"todoId":card.id})).unwrap();
    let marked = c
        .store
        .mark_image(
            &c.files,
            &c.book,
            &card.id,
            original,
            vec![Mark {
                x: 10,
                y: 10,
                text: "A".into(),
                tail: None,
            }],
            Some(png(vec![4], vec![5])),
        )
        .unwrap();
    let public = &marked.images[0].id;
    let detail = c.call("get_todo", json!({"todoId":card.id})).unwrap();
    assert_eq!(
        (&detail["title"], &detail["description"]),
        (&json!(""), &json!(""))
    );
    assert_ne!(before["revision"], detail["revision"]);
    assert_eq!(&detail["images"][0]["id"], public);
    assert!(!detail.to_string().contains(original));
    let image = |id: &str, image_id: &str, size: &str| {
        let args = json!({"todoId":id,"imageId":image_id,"size":size});
        c.request("get_image", args).result.map(|reply| {
            let Reply::Image(ImageKind::Png, bytes) = reply else {
                panic!()
            };
            bytes
        })
    };
    c.files.fail_reads.store(true, Ordering::Relaxed);
    assert_eq!(image(&card.id, public, "full"), Err(Failure::Storage));
    assert_eq!(image(&card.id, public, "preview"), Err(Failure::Storage));
    c.files.fail_reads.store(false, Ordering::Relaxed);
    assert_eq!(image(&card.id, public, "full"), Ok(vec![4]));
    assert_eq!(image(&card.id, public, "preview"), Ok(vec![5]));
    assert_eq!(image(&card.id, original, "full"), Err(missing(original)));
    assert_eq!(
        image(&card.id, &marked.images[1].id, "full"),
        Err(Failure::TooLarge)
    );
    assert_eq!(
        image(&card.id, &marked.images[1].id, "preview"),
        Ok(vec![3])
    );
    assert_eq!(
        image(id_of(&c.create("other")), public, "full"),
        Err(missing(public))
    );
    assert_eq!(image("gone", public, "full"), Err(missing("gone")));
    c.store
        .remove_image(&c.files, &c.book, &card.id, public)
        .unwrap();
    assert_eq!(image(&card.id, public, "full"), Err(missing(public)));
}

#[test]
fn duplicate_list_names_and_cross_project_moves_and_merges_use_ids() {
    use crate::notes::domain::ListTarget;
    let c = Client::new();
    let lists = || c.call("list_lists", json!({})).unwrap()["lists"].clone();
    let name = lists()[0]["name"].as_str().unwrap().to_string();
    let extra = c.store.add_list(&c.files, &c.book, &name).unwrap();
    let finding = json!({"listId":extra.id,"todos":[{"title":"finding"}]});
    let created = c.call("create_todos", finding).unwrap()["todos"][0].clone();
    assert_eq!(lists()[0]["openCount"], 0);
    assert_eq!(lists()[1], json!({"id":extra.id,"name":name,"openCount":1}));
    let other = c
        .projects
        .update(|list, case| list.add("Review", vec![], case))
        .unwrap()
        .0;
    let target = project_book(&other);
    let id = id_of(&created);
    c.store
        .move_note(&c.files, &c.book, id, &target, ListTarget::Open)
        .unwrap();
    assert_eq!(c.call("get_todo", json!({"todoId":id})), Err(missing(id)));
    let read = || {
        c.notes()
            .for_agent(
                None,
                Some(&other.id),
                Operation::GetTodo {
                    todo_id: id.into(),
                    cursor: None,
                },
                |_| panic!(),
                &|| false,
            )
            .result
    };
    assert!(read().is_ok());
    c.notes()
        .merge_projects(c.book.key(), target.key())
        .unwrap();
    assert!(matches!(read(), Err(Failure::Unavailable)));
    assert!(c.projects.project(target.key()).is_err());
    let after = c.read(&created["id"]);
    assert_eq!(after["title"], "finding");
    assert_ne!(after["revision"], created["revision"]);
    c.notes().remove_project(c.book.key()).unwrap();
    assert_eq!(c.call("list_lists", json!({})), Err(Failure::Unavailable));
}

#[test]
fn list_pages_and_reopening_follow_the_display_order_and_undo_breaks_a_revision() {
    let c = Client::new();
    for i in 1..=20 {
        c.store
            .add_list(&c.files, &c.book, &format!("list {i}"))
            .unwrap();
    }
    let first = c.call("list_lists", json!({})).unwrap();
    assert_eq!(first["lists"].as_array().unwrap().len(), 20);
    let next = json!({"cursor":first["cursor"]});
    let last = c.call("list_lists", next.clone()).unwrap();
    assert_eq!(last["lists"][0]["name"], "list 20");
    assert!(last.get("cursor").is_none());

    let [top, middle, bottom] = ["top", "middle", "bottom"].map(|title| c.create(title));
    assert_eq!(c.call("list_lists", next), Err(Failure::Cursor));
    let done = c.set(&middle, "done").unwrap();
    let all = || {
        c.call("list_todos", json!({"listId":c.list, "status":"all"}))
            .unwrap()["todos"]
            .as_array()
            .unwrap()
            .iter()
            .map(|n| n["id"].clone())
            .collect::<Vec<_>>()
    };
    assert_eq!(all(), [&top, &bottom, &middle].map(|n| n["id"].clone()));
    let reopened = c.set(&done, "todo").unwrap();
    assert_ne!(middle["revision"], reopened["revision"]);
    assert_eq!(all(), [&top, &middle, &bottom].map(|n| n["id"].clone()));
    let id = id_of(&middle);
    let previous = c
        .store
        .notes(&c.files, &c.book)
        .unwrap()
        .notes
        .into_iter()
        .find(|n| n.id == id)
        .unwrap();
    c.store.delete_note(&c.files, &c.book, id).unwrap();
    c.store.restore_note(&c.files, &c.book, previous).unwrap();
    assert_eq!(c.set(&reopened, "done"), Err(conflict(&middle)));
}
