//! The projects Sidekyk knows, which one is on screen, and how the list changes. Pure
//! bookkeeping: opening, watching and storing the projects belong to the layers around it.

mod agents;
mod avatar;
mod contracts;
mod list;
mod list_folders;
mod place;
mod stored;

pub use avatar::{Avatar, AvatarColor};
pub use contracts::{
    FolderChange, FolderChoice, Location, Opened, Project, ProjectFolder, ProjectList,
    ProjectsChangedEvent, PROJECTS_CHANGED_EVENT,
};
pub use place::{distro_key, same_distro, FoundFolder, NameCase};
pub use stored::{leave_out_made_on_reading, take_left_behind};
