use super::*;
use crate::desktop::application::settings::AppliedSettings;
use sidekyk_core::notes::domain::agents::Operation;
use sidekyk_core::settings::domain::Settings;
use sidekyk_core::shared::id::new_id;

use crate::notes::infrastructure::notes_files::NotesFiles;
use crate::projects::infrastructure::projects_store::ProjectsStore;
use crate::shared::infrastructure::settings_file::SettingsFile;
use serde_json::{json, Value};
use sidekyk_core::notes::application::{project_book, Notes};
use sidekyk_core::notes::domain::NotesStore;
use sidekyk_core::project_folder::application::reader::LocalFolders;
use sidekyk_core::project_folder::infrastructure::{
    git_cli::LocalFolderBackend, watcher::LocalFolderWatcher,
};
use sidekyk_core::projects::application::{machines::Machines, Projects};
use sidekyk_core::projects::domain::{Location, Project};
use sidekyk_core::projects::infrastructure::machines::local::LocalMachine;
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};

fn lists() -> Request {
    Request {
        directory: None,
        project_id: Some(new_id()),
        operation: Operation::ListLists { cursor: None },
    }
}

fn operation(name: &str, arguments: Value) -> Operation {
    serde_json::from_value(json!({"name":name,"arguments":arguments})).unwrap()
}

fn create(list: &str, title: &str) -> Operation {
    let arguments = json!({"listId":list,"todos":[{"title":title}]});
    operation("create_todos", arguments)
}

#[tokio::test]
async fn a_private_listener_rejects_bad_frames_and_the_same_client_can_reconnect() {
    let name = new_id();
    let listener = system::Listener::bind(&name).await.unwrap();
    let serve = |listener| {
        tokio::spawn(accept(
            listener,
            Arc::new(|request, _| {
                assert!(matches!(request.operation, Operation::ListLists { .. }));
                Ok(Reply::Text("{}".into()))
            }),
        ))
    };
    let task = serve(listener);
    assert!(matches!(
        call_at(&new_id(), lists()).await,
        Err(Failure::Offline)
    ));
    let mut pipe = system::connect(&name).await.unwrap();
    pipe.write_u32(u32::MAX).await.unwrap();
    assert!(pipe.read_u8().await.is_err());
    drop(pipe);
    // what another build asks gets the answer that says so
    let mut pipe = system::connect(&name).await.unwrap();
    let other = br#"{"directory":null,"project_id":null,"operation":{"name":"get_notes"}}"#;
    let answer = exchange(&mut pipe, other).await.unwrap();
    assert!(matches!(answer, Err(Failure::Version)));
    drop(pipe);
    let (a, b) = tokio::join!(call_at(&name, lists()), call_at(&name, lists()));
    for result in [a, b] {
        assert!(matches!(result,Ok(Reply::Text(t)) if t=="{}"));
    }
    task.abort();
    let _ = task.await;
    assert!(matches!(
        call_at(&name, lists()).await,
        Err(Failure::Offline)
    ));
    let task = serve(system::Listener::bind(&name).await.unwrap());
    assert!(matches!(call_at(&name, lists()).await, Ok(Reply::Text(t)) if t=="{}"));
    task.abort();
}

#[tokio::test]
async fn disconnect_cancels_waiting_work_and_a_lost_write_reply_is_uncertain() {
    let (mut client, server) = tokio::io::duplex(8192);
    let (entered, started) = std::sync::mpsc::channel();
    let (observed, done) = oneshot::channel();
    let observed = std::sync::Mutex::new(Some(observed));
    let work: Handler = Arc::new(move |_, cancelled| {
        entered.send(()).unwrap();
        let start = Instant::now();
        while !cancelled() && start.elapsed() < Duration::from_secs(2) {
            std::thread::yield_now();
        }
        observed
            .lock()
            .unwrap()
            .take()
            .unwrap()
            .send(cancelled())
            .unwrap();
        Err(Failure::Cancelled)
    });
    let permit = Arc::new(Semaphore::new(1)).try_acquire_owned().unwrap();
    let task = tokio::spawn(serve(server, work, permit));
    send(&mut client, &serde_json::to_vec(&lists()).unwrap())
        .await
        .unwrap();
    tokio::task::spawn_blocking(move || started.recv_timeout(Duration::from_secs(3)).unwrap())
        .await
        .unwrap();
    drop(client);
    task.await.unwrap().unwrap();
    assert!(done.await.unwrap());

    let name = new_id();
    let mut listener = system::Listener::bind(&name).await.unwrap();
    let task = tokio::spawn(async move {
        let mut pipe = listener.accept().await.unwrap();
        let frame = read_frame(&mut pipe, REQUEST_LIMIT).await.unwrap();
        assert!(serde_json::from_slice::<Request>(&frame)
            .unwrap()
            .operation
            .writes());
    });
    let request = Request {
        operation: create(&new_id(), "example"),
        ..lists()
    };
    assert!(matches!(
        call_at(&name, request).await,
        Err(Failure::Uncertain)
    ));
    task.await.unwrap();
}

#[tokio::test]
async fn a_client_gone_before_its_turn_leaves_the_others_served() {
    let name = new_id();
    let listener = system::Listener::bind(&name).await.unwrap();
    drop(system::connect(&name).await.unwrap());
    let task = tokio::spawn(accept(
        listener,
        Arc::new(|_, _| Ok(Reply::Text("{}".into()))),
    ));
    assert!(matches!(call_at(&name, lists()).await, Ok(Reply::Text(_))));
    task.abort();
}

#[tokio::test]
async fn calls_over_the_limits_wait_and_are_all_served() {
    let name = new_id();
    let (now, most) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (serving, at_once) = (now.clone(), most.clone());
    let work: Handler = Arc::new(move |_, _| {
        at_once.fetch_max(serving.fetch_add(1, SeqCst) + 1, SeqCst);
        std::thread::sleep(Duration::from_millis(2));
        serving.fetch_sub(1, SeqCst);
        Ok(Reply::Text("{}".into()))
    });
    let task = tokio::spawn(accept(system::Listener::bind(&name).await.unwrap(), work));
    let start = Instant::now();
    let calls: Vec<_> = (0..RATE + CAPACITY)
        .map(|_| {
            let name = name.clone();
            tokio::spawn(async move { call_at(&name, lists()).await })
        })
        .collect();
    for call in calls {
        assert!(matches!(call.await.unwrap(), Ok(Reply::Text(_))));
    }
    assert!(start.elapsed() > Duration::from_millis(900));
    assert!(most.load(SeqCst) <= CAPACITY);
    task.abort();
}

#[tokio::test]
async fn an_answer_of_another_build_says_so_to_a_read_and_leaves_a_write_uncertain() {
    let name = new_id();
    let mut listener = system::Listener::bind(&name).await.unwrap();
    let task = tokio::spawn(async move {
        for _ in 0..2 {
            let mut pipe = listener.accept().await.unwrap();
            read_frame(&mut pipe, REQUEST_LIMIT).await.unwrap();
            send(&mut pipe, br#"{"Ok":{"Table":[]}}"#).await.unwrap();
            // open until the client has read it
            let _ = pipe.read_u8().await;
        }
    });
    let write = Request {
        operation: create(&new_id(), "example"),
        ..lists()
    };
    let read = call_at(&name, lists()).await;
    assert!(matches!(read, Err(Failure::Version)));
    let write = call_at(&name, write).await;
    assert!(matches!(write, Err(Failure::Uncertain)));
    task.await.unwrap();
}

struct Desktop {
    settings: AppliedSettings,
    files: NotesFiles,
    projects: Projects,
    store: NotesStore,
    project: Project,
    _dir: tempfile::TempDir,
}

impl Desktop {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let reader = LocalFolders::new(
            Arc::new(LocalFolderBackend::default()),
            Arc::new(LocalFolderWatcher::default()),
        );
        let machines = Machines::new(
            Arc::new(LocalMachine::new(reader)),
            LocalMachine::NAME_CASE,
            vec![],
        );
        let settings = Arc::new(SettingsFile::open(dir.path()));
        let projects = Projects::new(
            machines,
            Arc::new(ProjectsStore(settings)),
            Arc::new(|_, _| panic!()),
        );
        let root = dir.path().to_str().unwrap().to_string();
        let (project, _) = projects
            .update(|list, case| list.add("test", vec![Location::Local { root }], case))
            .unwrap();
        Self {
            settings: AppliedSettings::new(Settings {
                mcp_enabled: true,
                ..Settings::default()
            }),
            files: NotesFiles::new(dir.path()),
            projects,
            store: NotesStore::default(),
            project,
            _dir: dir,
        }
    }

    fn enable(&self, mcp_enabled: bool) {
        self.settings
            .change(
                Settings {
                    mcp_enabled,
                    ..Settings::default()
                },
                |_, _| Ok(()),
                |_| Ok(()),
            )
            .unwrap();
    }

    fn handler(self: &Arc<Self>) -> Handler {
        let host = self.clone();
        Arc::new(move |request, cancelled| {
            host.settings
                .for_agent(|| {
                    Notes::new(&host.projects, &host.store, &host.files).for_agent(
                        request.directory.as_deref(),
                        request.project_id.as_deref(),
                        request.operation,
                        resolve,
                        cancelled,
                    )
                })?
                .result
        })
    }

    fn request(&self, op: Operation) -> Request {
        Request {
            directory: Some(self._dir.path().to_path_buf()),
            project_id: None,
            operation: op,
        }
    }
}

fn text(response: Outcome) -> Value {
    let Reply::Text(text) = response.unwrap() else {
        panic!()
    };
    serde_json::from_str(&text).unwrap()
}

#[tokio::test]
async fn two_clients_share_the_desktops_saved_book_and_revocation() {
    let host = Arc::new(Desktop::new());
    let name = new_id();
    let task = tokio::spawn(accept(
        system::Listener::bind(&name).await.unwrap(),
        host.handler(),
    ));
    let response = text(call_at(&name, host.request(Operation::ListLists { cursor: None })).await);
    let project_id = response["projectId"].as_str().unwrap();
    assert_eq!(project_id, host.project.id);
    assert_eq!(response["lists"][0]["openCount"], 0);
    let list = response["lists"][0]["id"].as_str().unwrap().to_string();
    let created = call_at(&name, host.request(create(&list, "Review this"))).await;
    let card = text(created)["todos"][0].clone();
    let read = || Request {
        directory: None,
        project_id: Some(project_id.into()),
        operation: operation("list_todos", json!({ "listId": list })),
    };
    let page = text(call_at(&name, read()).await);
    assert_eq!(page["todos"][0]["revision"], card["revision"]);
    let complete = || {
        let todos = json!([{"id":card["id"],"revision":card["revision"]}]);
        let arguments = json!({"todos":todos,"status":"done"});
        host.request(operation("update_todos", arguments))
    };
    let (a, b) = tokio::join!(call_at(&name, complete()), call_at(&name, complete()));
    let (ok, conflict) = if a.is_ok() { (a, b) } else { (b, a) };
    assert_eq!(text(ok)["todos"][0]["status"], "done");
    assert!(matches!(conflict, Err(Failure::Conflict(id)) if card["id"] == id.as_str()));
    assert_eq!(text(call_at(&name, read()).await), json!({"todos":[]}));
    let project = project_book(&host.project);
    assert_eq!(
        NotesStore::default()
            .count(&host.files, &project)
            .unwrap()
            .done,
        1
    );
    host.enable(false);
    assert!(matches!(
        call_at(&name, read()).await,
        Err(Failure::Disabled)
    ));
    let discovery = host.request(Operation::ListProjects { cursor: None });
    let write = host.request(create(&list, "blocked"));
    assert!(matches!(
        call_at(&name, discovery).await,
        Err(Failure::Disabled)
    ));
    assert!(matches!(
        call_at(&name, write).await,
        Err(Failure::Disabled)
    ));
    host.enable(true);
    assert_eq!(text(call_at(&name, read()).await), json!({"todos":[]}));
    task.abort();
}

#[tokio::test]
async fn the_same_client_can_select_another_project_even_from_a_registered_folder() {
    let host = Arc::new(Desktop::new());
    let name = new_id();
    let task = tokio::spawn(accept(
        system::Listener::bind(&name).await.unwrap(),
        host.handler(),
    ));
    let projects = || host.request(Operation::ListProjects { cursor: None });
    let catalog = text(call_at(&name, projects()).await);
    assert_eq!(catalog["currentProjectId"], host.project.id);
    let (other, _) = host
        .projects
        .update(|list, case| list.add("Other", vec![], case))
        .unwrap();
    let catalog = text(call_at(&name, projects()).await);
    assert_eq!(catalog["projects"].as_array().unwrap().len(), 2);
    let explicit = |id: &str| Request {
        project_id: Some(id.to_string()),
        ..host.request(Operation::ListLists { cursor: None })
    };
    assert_eq!(
        text(call_at(&name, explicit(&other.id)).await)["project"],
        "Other"
    );
    assert!(matches!(
        call_at(&name, explicit("missing")).await,
        Err(Failure::Unavailable)
    ));
    let implicit = host.request(Operation::ListLists { cursor: None });
    assert_eq!(text(call_at(&name, implicit).await)["project"], "test");
    task.abort();
}

#[tokio::test]
#[ignore = "benchmark"]
async fn agent_book_timings() {
    let host = Arc::new(Desktop::new());
    let book = project_book(&host.project);
    let writer = NotesStore::default();
    let list = writer.notes(&host.files, &book).unwrap().open_list;
    for i in 0..1000 {
        writer
            .add_note(
                &host.files,
                &book,
                &list,
                "word ".repeat(if i % 10 == 0 { 600 } else { 40 }),
            )
            .unwrap();
    }
    drop(writer);
    let name = new_id();
    let task = tokio::spawn(accept(
        system::Listener::bind(&name).await.unwrap(),
        host.handler(),
    ));
    let mut warm = Vec::new();
    for i in 0..32 {
        let op = operation("list_todos", json!({ "listId": list }));
        let start = Instant::now();
        let page = text(call_at(&name, host.request(op)).await);
        assert_eq!(page["todos"].as_array().unwrap().len(), 5);
        let elapsed = start.elapsed();
        if i == 0 {
            println!("First page over IPC with 1,000 notes: {elapsed:?}");
        } else {
            warm.push(elapsed);
        }
    }
    warm.sort();
    println!("Warm IPC page median {:?}, p95 {:?}", warm[15], warm[29]);
    let todos: Vec<Value> = (1..=20)
        .map(|i| json!({"title":format!("Card {i}")}))
        .collect();
    let add = operation("create_todos", json!({"listId":list,"todos":todos}));
    // the pages took all the calls the channel serves in a second
    tokio::time::sleep(Duration::from_secs(1)).await;
    let start = Instant::now();
    let mut cards = text(call_at(&name, host.request(add)).await)["todos"].take();
    println!("Twenty cards added: {:?}", start.elapsed());
    for card in cards.as_array_mut().unwrap() {
        card.as_object_mut().unwrap().remove("status");
    }
    let start_on = operation(
        "update_todos",
        json!({"todos":cards,"status":"in_progress"}),
    );
    let start = Instant::now();
    text(call_at(&name, host.request(start_on)).await);
    println!("Twenty cards given a status: {:?}", start.elapsed());
    task.abort();
}

#[cfg(unix)]
#[test]
fn a_link_to_an_unregistered_directory_cannot_select_its_parent() {
    let host = Arc::new(Desktop::new());
    let outside = tempfile::tempdir().unwrap();
    let link = host._dir.path().join("link");
    std::os::unix::fs::symlink(outside.path(), &link).unwrap();
    let response = host.handler()(
        Request {
            directory: Some(link),
            project_id: None,
            ..lists()
        },
        &|| false,
    );
    assert!(matches!(response, Err(Failure::Unavailable)));
}
