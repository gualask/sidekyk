use std::fmt;

/// A bounded read saw more bytes than its caller allows.
#[derive(Debug, thiserror::Error)]
#[error("file is longer than {0} bytes")]
pub struct ReadLimitExceeded(pub u64);

/// Top-level error type returned by Tauri commands.
///
/// The frontend receives a stable payload `{ code, message }` via the custom `Serialize`
/// implementation below.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error(transparent)]
    Anyhow(#[from] anyhow::Error),
}

/// Declares the user-facing codes from one list: the enum, each code's wire string (`as_str`) and
/// every code (`ALL`, which `parse` reads), so a code cannot be left out of any of them.
macro_rules! user_facing_codes {
    ($($(#[$doc:meta])* $code:ident => $wire:literal,)*) => {
        /// Stable codes understood by the frontend's user-facing error formatter.
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum UserFacingErrorCode {
            $($(#[$doc])* $code,)*
        }

        impl UserFacingErrorCode {
            pub const fn as_str(self) -> &'static str {
                match self {
                    $(Self::$code => $wire,)*
                }
            }

            const ALL: &[Self] = &[$(Self::$code,)*];
        }
    };
}

user_facing_codes! {
    /// Git refuses a branch switch that would overwrite changes not committed.
    BranchSwitchBlocked => "branch_switch_blocked",
    /// A WSL project's distro is not installed, or WSL is not.
    DistroMissing => "distro_missing",
    /// A WSL project's distro does not run, and a summary does not start it.
    DistroStopped => "distro_stopped",
    ExportInProjectFolder => "export_in_project_folder",
    FileMissing => "file_missing",
    /// A folder added to a project is on another machine than its folders (this one, a distro).
    FolderElsewhere => "folder_elsewhere",
    /// A folder added to a project is one of its folders, or holds one or is inside one.
    FolderOverlaps => "folder_overlaps",
    GitNotFound => "git_not_found",
    GitTimedOut => "git_timed_out",
    /// The helper that reads a WSL project could not start, or stopped.
    HelperFailed => "helper_failed",
    /// An image for a note is bigger than a note takes, in bytes or in pixels.
    ImageTooLarge => "image_too_large",
    /// A file given to a note is not an image a note takes (PNG, JPEG, GIF, WebP), or is broken.
    ImageUnsupported => "image_unsupported",
    InvalidCommit => "invalid_commit",
    InvalidShortcut => "invalid_shortcut",
    NoteMissing => "note_missing",
    NoteTooLong => "note_too_long",
    /// A book's notes do not read, or another version of Sidekyk wrote them: never written over.
    NotesUnreadable => "notes_unreadable",
    PathOutsideFolder => "path_outside_folder",
    ProjectNotFound => "project_not_found",
    FolderMissing => "folder_missing",
    /// Another git (the agent's) holds the repository's index: a switch waits for it to end.
    RepositoryBusy => "repository_busy",
    /// Git refuses the repository: another user owns it, and it is not in `safe.directory`.
    RepositoryUnsafeOwner => "repository_unsafe_owner",
    /// Another of Sidekyk's global shortcuts has these keys.
    ShortcutInUse => "shortcut_in_use",
    ShortcutTaken => "shortcut_taken",
    /// A note takes no more sub-tasks.
    TooManySubtasks => "too_many_subtasks",
}

impl UserFacingErrorCode {
    /// The code `as_str` gives, back: an error that crossed a process boundary (the helper's).
    pub fn parse(code: &str) -> Option<Self> {
        Self::ALL.iter().copied().find(|c| c.as_str() == code)
    }
}

/// An error intended to be surfaced to the user (via a stable error `code`).
///
/// Wrap this inside `anyhow::Error` so it can carry context while still producing a
/// frontend-friendly `{ code, message }` payload.
#[derive(Debug)]
pub struct UserFacingError {
    pub code: UserFacingErrorCode,
}

impl UserFacingError {
    pub fn new(code: UserFacingErrorCode) -> Self {
        Self { code }
    }
}

impl fmt::Display for UserFacingError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.code.as_str())
    }
}

impl std::error::Error for UserFacingError {}

/// Shorthand for an `anyhow::Error` carrying a user-facing code.
pub fn user_facing(code: UserFacingErrorCode) -> anyhow::Error {
    anyhow::Error::new(UserFacingError::new(code))
}

/// The user-facing code `err` carries, if any: `None` means an unexpected failure.
pub fn user_facing_code(err: &anyhow::Error) -> Option<UserFacingErrorCode> {
    err.downcast_ref::<UserFacingError>().map(|user| user.code)
}

/// The code a failure is told by: its user-facing one, or `unknown`.
pub fn wire_code(err: &anyhow::Error) -> &'static str {
    user_facing_code(err).map_or("unknown", UserFacingErrorCode::as_str)
}

/// A failure made again from its code and message (`{err:#}`), as one shared or sent from another
/// process: both are kept, the message for the log.
pub fn rebuilt(code: Option<UserFacingErrorCode>, message: &str) -> anyhow::Error {
    let Some(code) = code else {
        return anyhow::anyhow!("{message}");
    };
    let cause = message
        .strip_prefix(code.as_str())
        .map(|rest| rest.trim_start_matches(": "));
    match cause {
        Some("") => user_facing(code),
        Some(cause) => anyhow::anyhow!("{cause}").context(UserFacingError::new(code)),
        None => anyhow::anyhow!("{message}").context(UserFacingError::new(code)),
    }
}

/// An error shared by several callers (see `Coalesced`), back as an owned error that keeps its
/// user-facing code.
pub fn unshare(err: std::sync::Arc<anyhow::Error>) -> anyhow::Error {
    std::sync::Arc::try_unwrap(err)
        .unwrap_or_else(|shared| rebuilt(user_facing_code(&shared), &format!("{shared:#}")))
}

/// A failure as the frontend reads it: its code (`wire_code`) and its message. What a command
/// returns (`AppError`), or a failure kept to tell later.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
pub struct ErrorPayload {
    pub code: &'static str,
    pub message: String,
}

impl ErrorPayload {
    pub fn of(err: &anyhow::Error) -> Self {
        Self {
            code: wire_code(err),
            message: format!("{err:#}"),
        }
    }
}

impl serde::Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let AppError::Anyhow(err) = self;
        ErrorPayload::of(err).serialize(s)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_user_facing_codes_and_unknown_errors() {
        let known = AppError::from(user_facing(UserFacingErrorCode::FolderMissing));
        assert_eq!(
            serde_json::to_value(known).unwrap(),
            serde_json::json!({ "code": "folder_missing", "message": "folder_missing" })
        );

        let unknown = AppError::from(anyhow::anyhow!("git exploded"));
        assert_eq!(
            serde_json::to_value(unknown).unwrap(),
            serde_json::json!({ "code": "unknown", "message": "git exploded" })
        );
    }

    #[test]
    fn a_shared_error_keeps_its_code_and_message() {
        let shared = std::sync::Arc::new(user_facing(UserFacingErrorCode::ProjectNotFound));
        let _other_caller = shared.clone();
        assert_eq!(
            serde_json::to_value(AppError::from(unshare(shared))).unwrap(),
            serde_json::json!({ "code": "project_not_found", "message": "project_not_found" })
        );

        let shared = std::sync::Arc::new(anyhow::anyhow!("git exploded").context("snapshot"));
        let _other_caller = shared.clone();
        assert_eq!(
            serde_json::to_value(AppError::from(unshare(shared))).unwrap(),
            serde_json::json!({ "code": "unknown", "message": "snapshot: git exploded" })
        );
    }

    #[test]
    fn a_rebuilt_error_keeps_its_code_and_its_cause() {
        let error = anyhow::anyhow!("wsl.exe timed out")
            .context(UserFacingError::new(UserFacingErrorCode::HelperFailed));
        let again = rebuilt(
            Some(UserFacingErrorCode::HelperFailed),
            &format!("{error:#}"),
        );
        assert_eq!(
            user_facing_code(&again),
            Some(UserFacingErrorCode::HelperFailed)
        );
        assert_eq!(format!("{again:#}"), "helper_failed: wsl.exe timed out");
        let bare = rebuilt(Some(UserFacingErrorCode::FileMissing), "file_missing");
        assert_eq!(format!("{bare:#}"), "file_missing");
    }

    #[test]
    fn user_facing_error_codes_keep_the_wire_contract() {
        let cases = [
            (
                UserFacingErrorCode::BranchSwitchBlocked,
                "branch_switch_blocked",
            ),
            (UserFacingErrorCode::DistroMissing, "distro_missing"),
            (UserFacingErrorCode::DistroStopped, "distro_stopped"),
            (
                UserFacingErrorCode::ExportInProjectFolder,
                "export_in_project_folder",
            ),
            (UserFacingErrorCode::FileMissing, "file_missing"),
            (UserFacingErrorCode::FolderElsewhere, "folder_elsewhere"),
            (UserFacingErrorCode::FolderOverlaps, "folder_overlaps"),
            (UserFacingErrorCode::GitNotFound, "git_not_found"),
            (UserFacingErrorCode::GitTimedOut, "git_timed_out"),
            (UserFacingErrorCode::HelperFailed, "helper_failed"),
            (UserFacingErrorCode::ImageTooLarge, "image_too_large"),
            (UserFacingErrorCode::ImageUnsupported, "image_unsupported"),
            (UserFacingErrorCode::InvalidCommit, "invalid_commit"),
            (UserFacingErrorCode::InvalidShortcut, "invalid_shortcut"),
            (UserFacingErrorCode::NoteMissing, "note_missing"),
            (UserFacingErrorCode::NoteTooLong, "note_too_long"),
            (UserFacingErrorCode::NotesUnreadable, "notes_unreadable"),
            (
                UserFacingErrorCode::PathOutsideFolder,
                "path_outside_folder",
            ),
            (UserFacingErrorCode::ProjectNotFound, "project_not_found"),
            (UserFacingErrorCode::FolderMissing, "folder_missing"),
            (UserFacingErrorCode::RepositoryBusy, "repository_busy"),
            (
                UserFacingErrorCode::RepositoryUnsafeOwner,
                "repository_unsafe_owner",
            ),
            (UserFacingErrorCode::ShortcutInUse, "shortcut_in_use"),
            (UserFacingErrorCode::ShortcutTaken, "shortcut_taken"),
            (UserFacingErrorCode::TooManySubtasks, "too_many_subtasks"),
        ];
        for (code, wire) in cases {
            assert_eq!(code.as_str(), wire);
            assert_eq!(UserFacingErrorCode::parse(wire), Some(code));
        }
        // every code the frontend may get has its row
        assert_eq!(cases.len(), UserFacingErrorCode::ALL.len());
        assert_eq!(UserFacingErrorCode::parse("unknown"), None);
    }
}
