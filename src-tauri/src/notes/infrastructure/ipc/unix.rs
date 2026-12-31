use std::fs::{self, DirBuilder};
use std::io::{self, ErrorKind};
use std::os::unix::fs::{DirBuilderExt, FileTypeExt, MetadataExt};
use std::path::PathBuf;
use tokio::net::{UnixListener, UnixStream};

fn uid() -> u32 {
    unsafe extern "C" {
        fn geteuid() -> u32;
    }
    // SAFETY: POSIX geteuid takes no arguments and cannot fail.
    unsafe { geteuid() }
}

fn endpoint(profile: &str, create: bool) -> io::Result<PathBuf> {
    // A fixed, short path, also for clients launched with a different TMPDIR.
    let dir = PathBuf::from("/tmp").join(format!("sidekyk-{}-{profile}", uid()));
    if create {
        match DirBuilder::new().mode(0o700).create(&dir) {
            Err(e) if e.kind() != ErrorKind::AlreadyExists => return Err(e),
            _ => {}
        }
    }
    let meta = fs::symlink_metadata(&dir)?;
    if !meta.is_dir() || meta.uid() != uid() || meta.mode() & 0o077 != 0 {
        return Err(ErrorKind::PermissionDenied.into());
    }
    Ok(dir.join("notes.sock"))
}

/// Refuses who is not this user, and who left before it could be told: macOS no longer says who
/// they were.
fn checked(stream: UnixStream) -> io::Result<UnixStream> {
    match stream.peer_cred() {
        Ok(peer) if peer.uid() == uid() => Ok(stream),
        _ => Err(ErrorKind::PermissionDenied.into()),
    }
}

pub(super) async fn connect(profile: &str) -> io::Result<UnixStream> {
    checked(UnixStream::connect(endpoint(profile, false)?).await?)
}

pub(super) struct Listener(UnixListener, PathBuf);

impl Listener {
    pub async fn bind(profile: &str) -> io::Result<Self> {
        let path = endpoint(profile, true)?;
        if let Ok(meta) = fs::symlink_metadata(&path) {
            if !meta.file_type().is_socket()
                || meta.uid() != uid()
                || !matches!(UnixStream::connect(&path).await,Err(e) if e.kind()==ErrorKind::ConnectionRefused)
            {
                return Err(ErrorKind::AddrInUse.into());
            }
            fs::remove_file(&path)?;
        }
        Ok(Self(UnixListener::bind(&path)?, path))
    }

    pub async fn accept(&mut self) -> io::Result<UnixStream> {
        checked(self.0.accept().await?.0)
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.1);
        // its folder, made for it alone
        let _ = self.1.parent().map(fs::remove_dir);
    }
}
