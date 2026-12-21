//! Frames between the app and the helper: a u32 little-endian length, then a JSON message.
//! Requests go down the helper's stdin, each with an id; replies, the files a search in contents
//! finds and the changes the watcher sees come up its stdout (`docs/features/wsl.md`).

use std::io::{self, Read, Write};
use std::path::PathBuf;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;

use crate::project_folder::domain::repository::{
    BranchSwitch, CommitFileDiffRequest, CommitRequest, FileDiffRequest,
};
use crate::project_folder::domain::search::ContentFile;
use crate::project_folder::domain::syntax::SyntaxRequest;
use crate::project_folder::domain::{DiskChange, FolderInfo};
use crate::shared::error::{rebuilt, wire_code, UserFacingErrorCode};

/// Past the largest message the app reads (a snapshot of 8 MiB of status, a diff of 2 MiB): a
/// frame longer than this is a broken stream, not a message.
const MAX_FRAME_BYTES: usize = 64 * 1024 * 1024;

/// One request, numbered by the app; its reply carries the same id.
#[derive(Debug, Serialize, Deserialize)]
pub struct RequestFrame {
    pub id: u64,
    pub request: Request,
}

/// One per method of `Folders`, and `LinuxPath`.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Request {
    Resolve {
        candidate: PathBuf,
    },
    RepositoriesInside {
        folder: FolderInfo,
    },
    FolderKind {
        repository: FolderInfo,
    },
    Snapshot {
        repository: FolderInfo,
    },
    Summary {
        repository: FolderInfo,
    },
    FileDiff {
        repository: FolderInfo,
        request: FileDiffRequest,
    },
    ChangesIgnoringWhitespace {
        repository: FolderInfo,
    },
    RecentCommits {
        repository: FolderInfo,
        skip: usize,
    },
    Branches {
        repository: FolderInfo,
    },
    SwitchBranch {
        repository: FolderInfo,
        request: BranchSwitch,
    },
    CommitActivity {
        repository: FolderInfo,
        since: i64,
    },
    CommitFiles {
        repository: FolderInfo,
        commit: CommitRequest,
    },
    CommitFileDiff {
        repository: FolderInfo,
        request: CommitFileDiffRequest,
    },
    Directory {
        repository: FolderInfo,
        path: String,
        deleted: Vec<String>,
    },
    RecentFiles {
        repository: FolderInfo,
    },
    FolderSize {
        repository: FolderInfo,
    },
    FileContent {
        repository: FolderInfo,
        path: String,
    },
    MarkdownPreview {
        repository: FolderInfo,
        path: String,
    },
    FileStamp {
        repository: FolderInfo,
        path: String,
    },
    TreeHoldsNow {
        repository: FolderInfo,
        path: String,
    },
    /// Answered with `Message::Bytes`.
    Image {
        repository: FolderInfo,
        path: String,
        blob: Option<String>,
    },
    BlobSize {
        repository: FolderInfo,
        blob: String,
    },
    SyntaxColors {
        repository: FolderInfo,
        request: SyntaxRequest,
    },
    SearchFiles {
        repository: FolderInfo,
        query: String,
    },
    SearchContents {
        repository: FolderInfo,
        query: String,
    },
    StopContentSearch,
    /// Answered as it is read: whether the helper still reads and answers (`client`, a request
    /// long without a reply).
    Ping,
    Retain {
        roots: Vec<String>,
    },
    Watch {
        repository: Option<FolderInfo>,
    },
    SetVisible {
        visible: bool,
    },
    /// How the helper's WSL distro names a path of Windows (`wslpath -u`).
    LinuxPath {
        windows: String,
    },
}

/// What the helper sends up.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    /// The answer to request `id`: its value as JSON, read by the caller as the type it expects.
    Reply {
        id: u64,
        result: Result<Box<RawValue>, WireError>,
    },
    /// The answer to request `id` is the frame right after this one, bytes as they are (an
    /// image), neither JSON nor base64.
    Bytes { id: u64 },
    /// Files a search in contents (request `id`) found, before its reply.
    Contents { id: u64, files: Vec<ContentFile> },
    /// A change of the repository watched that shows.
    Changed(DiskChange),
}

/// A failure as the frontend gets it (`AppError`): its user-facing code, or `unknown`.
#[derive(Debug, Serialize, Deserialize)]
pub struct WireError {
    pub code: String,
    pub message: String,
}

impl From<&anyhow::Error> for WireError {
    fn from(error: &anyhow::Error) -> Self {
        Self {
            code: wire_code(error).to_string(),
            message: format!("{error:#}"),
        }
    }
}

impl From<WireError> for anyhow::Error {
    /// A user-facing failure keeps its code, so the app tells it as if it were its own, and its
    /// cause, for the app's log.
    fn from(error: WireError) -> Self {
        rebuilt(UserFacingErrorCode::parse(&error.code), &error.message)
    }
}

/// The length written before `frame`: a u32 LE, at most `MAX_FRAME_BYTES`.
fn length_of(frame: &[u8]) -> io::Result<[u8; 4]> {
    u32::try_from(frame.len())
        .ok()
        .filter(|&length| length as usize <= MAX_FRAME_BYTES)
        .map(u32::to_le_bytes)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "frame too long"))
}

/// The frame after its `length`, as read: past `MAX_FRAME_BYTES` the stream is broken.
fn read_body(input: &mut impl Read, length: [u8; 4]) -> io::Result<Vec<u8>> {
    let length = u32::from_le_bytes(length) as usize;
    if length > MAX_FRAME_BYTES {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "frame too long"));
    }
    let mut body = vec![0u8; length];
    input.read_exact(&mut body)?;
    Ok(body)
}

pub fn write_frame(out: &mut impl Write, message: &impl Serialize) -> io::Result<()> {
    let body = serde_json::to_vec(message)?;
    out.write_all(&length_of(&body)?)?;
    out.write_all(&body)?;
    out.flush()
}

/// A message followed by a frame of bytes as they are, the two written together; neither is
/// written when either is too long, so the stream never holds a message without its bytes.
pub fn write_bytes(out: &mut impl Write, message: &impl Serialize, bytes: &[u8]) -> io::Result<()> {
    let body = serde_json::to_vec(message)?;
    let frames = [body.as_slice(), bytes];
    let lengths = [length_of(frames[0])?, length_of(frames[1])?];
    for (length, frame) in lengths.into_iter().zip(frames) {
        out.write_all(&length)?;
        out.write_all(frame)?;
    }
    out.flush()
}

/// The frame of bytes after a `Message::Bytes`.
pub fn read_bytes(input: &mut impl Read) -> io::Result<Vec<u8>> {
    let mut length = [0u8; 4];
    input.read_exact(&mut length)?;
    read_body(input, length)
}

/// The next frame, or `None` when the stream ended between two frames.
pub fn read_frame<T: DeserializeOwned>(input: &mut impl Read) -> io::Result<Option<T>> {
    let mut length = [0u8; 4];
    let first = loop {
        match input.read(&mut length[..1]) {
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            read => break read?,
        }
    };
    if first == 0 {
        return Ok(None);
    }
    // a stream that ends inside a frame, its length included, is cut
    input.read_exact(&mut length[1..])?;
    let body = read_body(input, length)?;
    Ok(Some(serde_json::from_slice(&body)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_round_trip_and_a_stream_ends_between_them() {
        let mut stream = Vec::new();
        let request = RequestFrame {
            id: 7,
            request: Request::Directory {
                repository: FolderInfo {
                    root: "/r".into(),
                    name: "r".into(),
                },
                path: "src".into(),
                deleted: vec!["src/gone.ts".into()],
            },
        };
        write_frame(&mut stream, &request).unwrap();
        write_frame(
            &mut stream,
            &Message::Changed(DiskChange {
                root: "/r".into(),
                git_dir: false,
                paths: Some(vec!["src/a.ts".into()]),
                kind_changed: false,
                ignored: false,
            }),
        )
        .unwrap();

        let mut input = stream.as_slice();
        let read: RequestFrame = read_frame(&mut input).unwrap().unwrap();
        assert_eq!(read.id, 7);
        assert!(matches!(
            read.request,
            Request::Directory { path, deleted, .. } if path == "src" && deleted == ["src/gone.ts"]
        ));
        let changed: Message = read_frame(&mut input).unwrap().unwrap();
        assert!(matches!(
            changed,
            Message::Changed(event)
                if event.root == "/r" && !event.git_dir && event.paths == Some(vec!["src/a.ts".into()])
        ));
        assert!(read_frame::<Message>(&mut input).unwrap().is_none());
    }

    #[test]
    fn bytes_follow_their_message_as_they_are_and_a_cut_stream_fails() {
        let image = [0x89, b'P', b'N', b'G', 0, 0xFF];
        let mut stream = Vec::new();
        write_bytes(&mut stream, &Message::Bytes { id: 3 }, &image).unwrap();
        write_frame(&mut stream, &Message::Bytes { id: 4 }).unwrap();
        let mut input = stream.as_slice();
        let Some(Message::Bytes { id }) = read_frame(&mut input).unwrap() else {
            panic!("not bytes");
        };
        assert_eq!(id, 3);
        assert_eq!(read_bytes(&mut input).unwrap(), image);
        let Some(Message::Bytes { id: 4 }) = read_frame(&mut input).unwrap() else {
            panic!("not the next message");
        };
        assert!(read_bytes(&mut input).is_err());

        let mut untouched = Vec::new();
        let too_long = vec![0u8; MAX_FRAME_BYTES + 1];
        let error = write_bytes(&mut untouched, &Message::Bytes { id: 5 }, &too_long).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
        assert!(untouched.is_empty(), "nothing written");
    }

    #[test]
    fn a_reply_keeps_its_value_as_it_was_written() {
        let value = serde_json::value::to_raw_value(&["a", "b"]).unwrap();
        let mut stream = Vec::new();
        write_frame(
            &mut stream,
            &Message::Reply {
                id: 1,
                result: Ok(value),
            },
        )
        .unwrap();
        let Some(Message::Reply { id, result }) = read_frame(&mut stream.as_slice()).unwrap()
        else {
            panic!("not a reply");
        };
        assert_eq!(id, 1);
        let value: Vec<String> = serde_json::from_str(result.unwrap().get()).unwrap();
        assert_eq!(value, ["a", "b"]);
    }

    #[test]
    fn a_frame_too_long_or_cut_short_is_an_error() {
        let mut stream = (MAX_FRAME_BYTES as u32 + 1).to_le_bytes().to_vec();
        assert!(read_frame::<Message>(&mut stream.as_slice()).is_err());
        assert!(read_frame::<Message>(&mut [7u8, 0].as_slice()).is_err());
        stream = 10u32.to_le_bytes().to_vec();
        stream.extend_from_slice(b"{}");
        assert!(read_frame::<Message>(&mut stream.as_slice()).is_err());
    }
}
