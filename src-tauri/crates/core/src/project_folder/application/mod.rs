//! One machine's folders as a client reads them (`reader`, coalesced and cached), and a project's
//! folder read by its id (`reads`), through the project list (`ports::FolderLookup`).

pub mod ports;
pub mod reader;
pub mod reads;
