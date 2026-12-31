//! The composition root, the only place that names both adapters and entry points: the plugins,
//! the managed state, the core's ports given their adapters, the commands, and what the tray, the
//! global shortcuts and the app's events call.

mod commands;

use std::path::PathBuf;
use std::sync::Arc;

use ::tauri::path::BaseDirectory;
use ::tauri::{Emitter, Manager};

use crate::desktop::application::capture::CaptureSession;
use crate::desktop::application::compact_window::CompactWindow;
use crate::desktop::application::launch::Launch;
use crate::desktop::application::mcp_clients::McpClients;
use crate::desktop::application::settings::{apply_language, AppliedSettings};
use crate::desktop::application::update::Updates;
use crate::desktop::application::window::{self, FirstShow};
use crate::desktop::infrastructure::global_shortcuts;
use crate::desktop::infrastructure::tray;
use crate::desktop::infrastructure::tray::{TrayActions, TrayLabels};
use crate::desktop::interfaces::cli::{self, TOGGLE_FLAG};
use crate::desktop::interfaces::lifecycle;
use crate::desktop::interfaces::shortcuts;
use crate::notes::infrastructure::host_files::HostFiles;
use crate::notes::infrastructure::ipc;
use crate::notes::infrastructure::notes_files::NotesFiles;
use crate::notes::interfaces::access::Ports;
use crate::notes::interfaces::{local, stdio};
use crate::projects::infrastructure::projects_store::ProjectsStore;
use crate::settings::infrastructure::settings_store;
use crate::shared::infrastructure::logging;
use crate::shared::infrastructure::settings_file::SettingsFile;
use sidekyk_core::notes::domain::NotesStore;
use sidekyk_core::project_folder::application::ports::{FolderLookup, FolderReader, Start};
use sidekyk_core::project_folder::application::reader::{Folders, LocalFolders};
use sidekyk_core::project_folder::domain::{FolderChangedEvent, FOLDER_CHANGED_EVENT};
use sidekyk_core::project_folder::infrastructure::git_cli::LocalFolderBackend;
use sidekyk_core::project_folder::infrastructure::watcher::LocalFolderWatcher;
use sidekyk_core::projects::application::machines::Machines;
use sidekyk_core::projects::application::Projects;
use sidekyk_core::projects::infrastructure::machines::local::LocalMachine;
use sidekyk_core::projects::infrastructure::machines::wsl::WslFolders;
use sidekyk_core::shared::mcp::{SERVER_NAME, STDIO_FLAG};

/// This machine's folders, read here. A dev build started with `SIDEKYK_AGENT=local` reads them
/// through the helper instead, a child process beside the app's binary, as it reads a WSL
/// distro's (`docs/features/wsl-helper.md`).
fn local_reader() -> Arc<dyn Folders> {
    #[cfg(debug_assertions)]
    if std::env::var_os("SIDEKYK_AGENT").is_some_and(|agent| agent == "local") {
        use sidekyk_core::project_folder::infrastructure::helper::{
            helper_beside_this_binary, AgentFolders,
        };
        return Arc::new(AgentFolders::new(|| Ok(helper_beside_this_binary())));
    }
    LocalFolders::new(
        Arc::new(LocalFolderBackend::default()),
        Arc::new(LocalFolderWatcher::default()),
    )
}

/// The project list, stored in `settings`, its folders read on this machine and in WSL distros
/// (`helper`, the Linux helper the installer ships); a change of the folder on screen goes to the
/// page.
fn projects(app: &::tauri::AppHandle, settings: Arc<SettingsFile>, helper: PathBuf) -> Projects {
    let machines = Machines::new(
        Arc::new(LocalMachine::new(local_reader())),
        LocalMachine::NAME_CASE,
        vec![Arc::new(WslFolders::new(helper))],
    );
    let page = app.clone();
    Projects::new(
        machines,
        Arc::new(ProjectsStore(settings)),
        Arc::new(move |folder_id, change| {
            let event = FolderChangedEvent::new(folder_id, change);
            let _ = page.emit(FOLDER_CHANGED_EVENT, event);
        }),
    )
}

/// Select the process before any window or single-instance state exists.
pub(crate) fn run() {
    match stdio::launch(&std::env::args_os().skip(1).collect::<Vec<_>>()) {
        Ok(true) => stdio::run(ipc::call),
        Err(()) => {
            eprintln!("Usage: {SERVER_NAME} {STDIO_FLAG}");
            std::process::exit(2);
        }
        Ok(false) => desktop(),
    }
}

fn desktop() {
    let builder = ::tauri::Builder::default();

    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        cli::launched_again(app, &args, &cwd);
    }));

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol(
            crate::project_folder::interfaces::file_scheme::SCHEME,
            |context, request, responder| {
                crate::project_folder::interfaces::file_scheme::respond(
                    context.app_handle(),
                    request.uri().path(),
                    request.uri().query(),
                    responder,
                )
            },
        )
        .register_asynchronous_uri_scheme_protocol(
            crate::desktop::interfaces::capture::image_scheme::SCHEME,
            |context, request, responder| {
                crate::desktop::interfaces::capture::image_scheme::respond(
                    context.app_handle(),
                    request.uri().path(),
                    responder,
                )
            },
        )
        .register_asynchronous_uri_scheme_protocol(
            crate::notes::interfaces::image_scheme::SCHEME,
            |context, request, responder| {
                crate::notes::interfaces::image_scheme::respond(
                    context.app_handle(),
                    request.uri().path(),
                    responder,
                )
            },
        )
        .manage(NotesStore::default())
        .manage(crate::desktop::application::note_session::Session::default())
        .manage(Launch::default())
        .manage(McpClients::default())
        .manage(FirstShow::default())
        .manage(CaptureSession::default())
        .manage(CompactWindow::default())
        .manage(Updates::default())
        .setup(setup)
        .on_page_load(lifecycle::page_loading)
        .on_window_event(lifecycle::window_event)
        .invoke_handler(commands::handler())
        .build(::tauri::generate_context!())
        .expect("error while building tauri application")
        .run(lifecycle::run_event);
}

fn start_agents(desktop: ::tauri::AppHandle) {
    ::tauri::async_runtime::spawn(async move {
        let listener = ipc::listen(move |request, cancelled| {
            let answer = desktop
                .state::<AppliedSettings>()
                .for_agent(|| local::handle(&desktop, request, ipc::resolve, cancelled))?;
            if let Some(book) = answer.changed {
                crate::desktop::application::note_session::changed(&desktop, book);
            }
            answer.result
        });
        if listener.await.is_err() {
            tracing::warn!("local notes listener unavailable");
        }
    });
}

/// Install every service before clients and windows can ask for it.
fn setup(app: &mut ::tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    if let Ok(dir) = app.path().app_log_dir() {
        logging::init(&dir);
    }
    let data = app.path().app_data_dir()?;
    let settings_file = Arc::new(SettingsFile::open(&data));
    app.manage(settings_file.clone());
    app.manage(Ports {
        notes: Box::new(NotesFiles::new(&data)),
        given: Box::new(HostFiles),
        export: Box::new(HostFiles),
    });
    app.manage(projects(app.handle(), settings_file, linux_helper(app)));
    app.manage::<Box<dyn FolderLookup>>(Box::new(ListedFolders(app.handle().clone())));
    // after the projects: a list that does not read sets the file aside, the settings with it
    let settings = settings_store::load_settings(app.handle());
    app.manage(AppliedSettings::new(settings.clone()));
    start_agents(app.handle().clone());
    // before the windows: their pages reach the shortcut's state as they load
    global_shortcuts::start(app.handle(), &settings, shortcuts::pressed, TOGGLE_FLAG);
    window::create(app.handle(), settings.theme)?;
    // before the tray, which starts in the language returned
    let texts = apply_language(app.handle(), settings.language);
    start_tray(app.handle(), TrayLabels::of_texts(texts));
    cli::launched(app.handle());
    Ok(())
}

fn start_tray(app: &::tauri::AppHandle, labels: TrayLabels) {
    let actions = TrayActions {
        show: crate::desktop::interfaces::tray::show,
        capture: crate::desktop::interfaces::tray::capture,
        note: crate::desktop::interfaces::tray::note,
        quit: crate::desktop::interfaces::tray::quit,
        click: crate::desktop::interfaces::tray::show,
    };
    tray::start(app, labels, actions);
}

/// The folders of the project list, by their ids, for the reads of the folders' commands.
struct ListedFolders(::tauri::AppHandle);

impl FolderLookup for ListedFolders {
    fn folder(&self, folder_id: &str, start: Start) -> anyhow::Result<FolderReader> {
        FolderLookup::folder(self.0.state::<Projects>().inner(), folder_id, start)
    }
}

/// The Linux helper WSL distros run, among the installer's resources on Windows.
fn linux_helper(app: &::tauri::App) -> PathBuf {
    app.path()
        .resolve("linux/sidekyk-agent", BaseDirectory::Resource)
        .unwrap_or_else(|error| {
            tracing::warn!(%error, "no resources: WSL projects cannot be read");
            PathBuf::new()
        })
}
