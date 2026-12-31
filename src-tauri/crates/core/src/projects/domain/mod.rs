//! The projects Sidekyk knows, which one is on screen, and how the list changes. Pure
//! bookkeeping: opening, watching and storing the projects belong to the layers around it.

mod agents;
mod avatar;
mod contracts;
mod list;
mod list_folders;
mod place;

pub use avatar::{Avatar, AvatarColor};
pub use contracts::{
    FolderChange, FolderChoice, Location, Opened, Project, ProjectFolder, ProjectList,
    PROJECTS_CHANGED_EVENT,
};
pub use place::{distro_key, same_distro, FoundFolder, NameCase};
