//! The composition root, the only place that names both adapters and entry points: the plugins,
//! the managed state, the core's ports given their adapters, the commands, and what the tray, the
//! global shortcuts and the app's events call.

use std::path::PathBuf;
use std::sync::Arc;

use ::tauri::path::BaseDirectory;
use ::tauri::{Emitter, Manager};

use crate::desktop::application::capture::CaptureSession;
use crate::desktop::application::compact_window::CompactWindow;
use crate::desktop::application::launch::Launch;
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
use crate::notes::infrastructure::notes_files::NotesFiles;
use crate::notes::interfaces::access::Ports;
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

/// This machine's folders, read here. A dev build started with `SIDEKYK_AGENT=local` reads them
/// through the helper instead, a child process beside the app's binary, as it reads a WSL
/// distro's (`docs/features/wsl.md`).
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

/// Boots the Tauri app and registers all commands/plugins.
pub(crate) fn run() {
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
        .manage(Launch::default())
        .manage(FirstShow::default())
        .manage(CaptureSession::default())
        .manage(CompactWindow::default())
        .manage(Updates::default())
        .setup(setup)
        .on_page_load(lifecycle::page_loading)
        .on_window_event(lifecycle::window_event)
        .invoke_handler(commands())
        .build(::tauri::generate_context!())
        .expect("error while building tauri application")
        .run(lifecycle::run_event);
}

/// Starts the log, gives the core's ports their adapters, manages the state built from the
/// settings, then opens the window, the tray and what the command line asked, in the order the
/// comments give.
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
    let settings = settings_store::load_settings(app.handle());
    // before the windows, whose pages may change the settings as they load; applied below
    app.manage(AppliedSettings::new(settings.clone()));
    // before the windows: their pages reach the shortcut's state as they load
    global_shortcuts::start(app.handle(), &settings, shortcuts::pressed, TOGGLE_FLAG);
    window::create(app.handle(), settings.theme)?;
    // before the tray, which starts in the language returned
    let texts = apply_language(app.handle(), settings.language);
    let actions = TrayActions {
        show: crate::desktop::interfaces::tray::show,
        capture: crate::desktop::interfaces::tray::capture,
        note: crate::desktop::interfaces::tray::note,
        quit: crate::desktop::interfaces::tray::quit,
        click: crate::desktop::interfaces::tray::show,
    };
    tray::start(app.handle(), TrayLabels::of_texts(texts), actions);
    cli::launched(app.handle());
    Ok(())
}

/// The Linux helper WSL distros run, among the installer's resources on Windows
/// (`tauri.helper.conf.json`, the installer build only); none without the resources.
/// The folders of the project list, by their ids, for the reads of the folders' commands.
struct ListedFolders(::tauri::AppHandle);

impl FolderLookup for ListedFolders {
    fn folder(&self, folder_id: &str, start: Start) -> anyhow::Result<FolderReader> {
        FolderLookup::folder(self.0.state::<Projects>().inner(), folder_id, start)
    }
}

fn linux_helper(app: &::tauri::App) -> PathBuf {
    app.path()
        .resolve("linux/sidekyk-agent", BaseDirectory::Resource)
        .unwrap_or_else(|error| {
            tracing::warn!(%error, "no resources: WSL projects cannot be read");
            PathBuf::new()
        })
}

/// The commands the page calls.
fn commands() -> impl Fn(::tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    ::tauri::generate_handler![
        crate::projects::interfaces::get_projects,
        crate::desktop::interfaces::launch::take_opened,
        crate::projects::interfaces::choose_project_folder,
        crate::projects::interfaces::create_project,
        crate::projects::interfaces::edit_project,
        crate::projects::interfaces::activate_project,
        crate::notes::interfaces::projects::remove_project,
        crate::projects::interfaces::relocate_folder,
        crate::projects::interfaces::show_project_folder,
        crate::projects::interfaces::add_project_folder,
        crate::projects::interfaces::remove_project_folder,
        crate::notes::interfaces::projects::merge_projects,
        crate::project_folder::interfaces::reads::get_folder_kind,
        crate::project_folder::interfaces::reads::get_repository_snapshot,
        crate::project_folder::interfaces::reads::get_repository_summary,
        crate::project_folder::interfaces::reads::get_file_diff,
        crate::project_folder::interfaces::reads::get_changes_ignoring_whitespace,
        crate::project_folder::interfaces::reads::get_recent_commits,
        crate::project_folder::interfaces::reads::get_branches,
        crate::project_folder::interfaces::reads::switch_branch,
        crate::project_folder::interfaces::reads::get_commit_activity,
        crate::project_folder::interfaces::reads::get_commit_files,
        crate::project_folder::interfaces::reads::get_commit_file_diff,
        crate::project_folder::interfaces::reads::get_directory,
        crate::project_folder::interfaces::reads::get_recent_files,
        crate::project_folder::interfaces::reads::get_folder_size,
        crate::project_folder::interfaces::reads::get_file_content,
        crate::project_folder::interfaces::reads::get_markdown_preview,
        crate::notes::interfaces::projects::folders_holding,
        crate::project_folder::interfaces::reads::get_file_stamp,
        crate::project_folder::interfaces::reads::get_blob_size,
        crate::project_folder::interfaces::links::open_url,
        crate::project_folder::interfaces::diagram::render_diagram,
        crate::project_folder::interfaces::reads::get_syntax_colors,
        crate::notes::interfaces::get_notes,
        crate::notes::interfaces::add_note,
        crate::notes::interfaces::set_note_text,
        crate::notes::interfaces::set_note_done,
        crate::notes::interfaces::images::add_note_image_files,
        crate::notes::interfaces::images::add_note_image,
        crate::notes::interfaces::images::mark_note_image,
        crate::notes::interfaces::images::remove_note_image,
        crate::notes::interfaces::copy_note,
        crate::desktop::interfaces::compact_window::compact_shown,
        crate::desktop::interfaces::compact_window::close_compact,
        crate::desktop::interfaces::compact_window::compact_restored,
        crate::desktop::interfaces::capture::can_capture,
        crate::desktop::interfaces::capture::start_capture,
        crate::desktop::interfaces::capture::write_capture,
        crate::desktop::interfaces::capture::drop_crops,
        crate::desktop::interfaces::capture::crop_png,
        crate::desktop::interfaces::capture::open_capture_settings,
        crate::notes::interfaces::images::note_image_png,
        crate::notes::interfaces::place_note,
        crate::notes::interfaces::restore_note,
        crate::notes::interfaces::delete_note,
        crate::notes::interfaces::move_note,
        crate::notes::interfaces::unmove_note,
        crate::notes::interfaces::lists::move_list,
        crate::notes::interfaces::lists::unmove_list,
        crate::notes::interfaces::lists::add_note_list,
        crate::notes::interfaces::lists::rename_note_list,
        crate::notes::interfaces::lists::delete_note_list,
        crate::notes::interfaces::lists::restore_note_list,
        crate::notes::interfaces::lists::open_note_list,
        crate::notes::interfaces::count_notes,
        crate::notes::interfaces::export_notes,
        crate::search::interfaces::search,
        crate::search::interfaces::search_contents,
        crate::search::interfaces::stop_content_search,
        crate::search::interfaces::rank_names,
        crate::search::interfaces::search_files,
        crate::desktop::interfaces::settings::get_settings,
        crate::desktop::interfaces::settings::set_settings,
        crate::desktop::interfaces::shortcuts::get_global_shortcut_status,
        crate::desktop::interfaces::shortcuts::set_shortcut_recording,
        crate::desktop::interfaces::window::set_window_visible,
        crate::desktop::interfaces::window::show_window,
        crate::desktop::interfaces::diagnostics::log_frontend_error,
        crate::desktop::interfaces::diagnostics::get_version,
        crate::desktop::interfaces::diagnostics::reveal_log,
        crate::desktop::interfaces::update::check_update,
        crate::desktop::interfaces::update::install_update,
    ]
}
