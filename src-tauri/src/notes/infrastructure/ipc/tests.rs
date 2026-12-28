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
use sidekyk_core::notes::domain::{agents::Status, NotesStore};
use sidekyk_core::project_folder::application::reader::LocalFolders;
use sidekyk_core::project_folder::infrastructure::{
    git_cli::LocalFolderBackend, watcher::LocalFolderWatcher,
};
use sidekyk_core::projects::application::{machines::Machines, Projects};
use sidekyk_core::projects::domain::{Location, Project};
use sidekyk_core::projects::infrastructure::machines::local::LocalMachine;

fn lists() -> Request {
    Request {
        directory: None,
        project_id: Some(new_id()),
        operation: Operation::ListLists { cursor: None },
    }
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
    pipe.write_u8(VERSION + 1).await.unwrap();
    assert_eq!(pipe.read_u8().await.unwrap(), VERSION);
    let error: Header =
        serde_json::from_slice(&read_frame(&mut pipe, REPLY_LIMIT).await.unwrap()).unwrap();
    assert!(matches!(error, Err(Failure::Version)));
    drop(pipe);
    let mut pipe = system::connect(&name).await.unwrap();
    pipe.write_u8(VERSION).await.unwrap();
    pipe.write_u32(u32::MAX).await.unwrap();
    assert!(pipe.read_u8().await.is_err());
    drop(pipe);
    let mut pipe = system::connect(&name).await.unwrap();
    assert!(matches!(
        exchange(&mut pipe, br#"{"command":"get_notes","book":"inbox"}"#)
            .await
            .unwrap(),
        Err(Failure::Invalid)
    ));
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
    client.write_u8(VERSION).await.unwrap();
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
        assert_eq!(pipe.read_u8().await.unwrap(), VERSION);
        let frame = read_frame(&mut pipe, REQUEST_LIMIT).await.unwrap();
        assert!(serde_json::from_slice::<Request>(&frame)
            .unwrap()
            .operation
            .writes());
    });
    let request = Request {
        operation: Operation::CreateTodo {
            list_id: new_id(),
            text: "example".into(),
        },
        ..lists()
    };
    assert!(matches!(
        call_at(&name, request).await,
        Err(Failure::Uncertain)
    ));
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
    assert_eq!(project_id, host.project.agent_id());
    assert_eq!(response["lists"][0]["openCount"], 0);
    let list = response["lists"][0]["id"].as_str().unwrap().to_string();
    let create = host.request(Operation::CreateTodo {
        list_id: list.clone(),
        text: "Review this".into(),
    });
    let card = text(call_at(&name, create).await);
    let read = || Request {
        directory: None,
        project_id: Some(project_id.into()),
        operation: Operation::ListTodos {
            list_id: list.clone(),
            status: Status::Open,
            limit: None,
            cursor: None,
            query: None,
        },
    };
    let page = text(call_at(&name, read()).await);
    assert_eq!(page["todos"][0]["revision"], card["revision"]);
    let complete = || {
        host.request(Operation::SetTodoDone {
            id: card["id"].as_str().unwrap().into(),
            done: true,
            revision: card["revision"].as_str().unwrap().into(),
        })
    };
    let (a, b) = tokio::join!(call_at(&name, complete()), call_at(&name, complete()));
    let (ok, conflict) = if a.is_ok() { (a, b) } else { (b, a) };
    assert_eq!(text(ok)["done"], true);
    assert!(matches!(conflict, Err(Failure::Conflict)));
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
    let write = host.request(Operation::CreateTodo {
        list_id: list.clone(),
        text: "blocked".into(),
    });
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
        let op = Operation::ListTodos {
            list_id: list.clone(),
            status: Status::Open,
            limit: None,
            cursor: None,
            query: None,
        };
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
