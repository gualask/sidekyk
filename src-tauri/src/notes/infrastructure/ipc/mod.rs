//! A single bounded request on each private connection. Closing it cancels any
//! work still waiting on a worker or a book. A commit already in progress finishes.
#[cfg(unix)]
mod unix;
#[cfg(unix)]
use unix as system;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
use windows as system;

use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{oneshot, OwnedSemaphorePermit, Semaphore};
use tokio::time::{sleep, timeout};

use super::super::application::{Request, REQUEST_LIMIT};
use sidekyk_core::notes::domain::{
    agents::{Failure, Outcome, Reply, MAX_IMAGE, MAX_TEXT},
    ImageKind,
};

const REPLY_LIMIT: usize = MAX_TEXT * 2 + 1024;
const DEADLINE: Duration = Duration::from_secs(10);
/// How many calls the desktop serves at once, and how many in a second.
const CAPACITY: usize = 4;
const RATE: usize = 32;

fn profile() -> &'static str {
    if cfg!(debug_assertions) || env!("TAURI_ANDROID_PACKAGE_NAME_APP_NAME") == "dev" {
        "dev"
    } else {
        "release"
    }
}

pub(crate) fn resolve(path: &Path) -> Option<PathBuf> {
    let path = path.canonicalize().ok()?;
    path.to_str()?;
    path.is_dir().then_some(path)
}

type Header = Result<Body, Failure>;

#[derive(Serialize, Deserialize)]
enum Body {
    Text(String),
    Image(ImageKind),
}

async fn read_frame(stream: &mut (impl AsyncRead + Unpin), limit: usize) -> io::Result<Vec<u8>> {
    let length = stream.read_u32().await? as usize;
    if length > limit {
        return Err(ErrorKind::InvalidData.into());
    }
    let mut bytes = vec![0; length];
    stream.read_exact(&mut bytes).await?;
    Ok(bytes)
}

async fn send(stream: &mut (impl AsyncWrite + Unpin), bytes: &[u8]) -> io::Result<()> {
    stream.write_u32(bytes.len() as u32).await?;
    stream.write_all(bytes).await
}

async fn exchange(
    stream: &mut (impl AsyncRead + AsyncWrite + Unpin),
    bytes: &[u8],
) -> io::Result<Outcome> {
    send(stream, bytes).await?;
    let header: Header = serde_json::from_slice(&read_frame(stream, REPLY_LIMIT).await?)?;
    Ok(match header {
        Ok(Body::Text(text)) => Ok(Reply::Text(text)),
        Ok(Body::Image(kind)) => Ok(Reply::Image(kind, read_frame(stream, MAX_IMAGE).await?)),
        Err(error) => Err(error),
    })
}

pub(crate) async fn call(request: Request) -> Outcome {
    call_at(profile(), request).await
}

async fn call_at(profile: &str, request: Request) -> Outcome {
    let bytes = serde_json::to_vec(&request).map_err(|e| Failure::invalid(e.to_string()))?;
    if bytes.len() > REQUEST_LIMIT {
        return Err(Failure::invalid("the call is too long, split it"));
    }
    let mut stream = match timeout(DEADLINE, system::connect(profile)).await {
        Ok(connected) => connected.map_err(|_| Failure::Offline)?,
        Err(_) => return Err(Failure::NoAnswer),
    };
    match timeout(DEADLINE, exchange(&mut stream, &bytes)).await {
        Ok(Ok(answer)) => answer,
        _ if request.operation.writes() => Err(Failure::Uncertain),
        Err(_) => Err(Failure::NoAnswer),
        // The desktop of this build answers only what reads here: this is another's.
        Ok(Err(error)) if error.kind() == ErrorKind::InvalidData => Err(Failure::Version),
        _ => Err(Failure::Offline),
    }
}

async fn respond(stream: &mut (impl AsyncWrite + Unpin), response: Outcome) -> io::Result<()> {
    let mut raw = None;
    let header = response.map(|reply| match reply {
        Reply::Text(text) => Body::Text(text),
        Reply::Image(kind, bytes) => {
            raw = Some(bytes);
            Body::Image(kind)
        }
    });
    send(stream, &serde_json::to_vec(&header)?).await?;
    if let Some(bytes) = raw {
        send(stream, &bytes).await?;
    }
    stream.flush().await
}

type Handler = Arc<dyn Fn(Request, &dyn Fn() -> bool) -> Outcome + Send + Sync>;

async fn serve(
    mut stream: impl AsyncRead + AsyncWrite + Unpin,
    work: Handler,
    place: OwnedSemaphorePermit,
) -> io::Result<()> {
    let bytes = read_frame(&mut stream, REQUEST_LIMIT).await?;
    let (tx, rx) = oneshot::channel();
    tokio::task::spawn_blocking(move || {
        let reply = match serde_json::from_slice(&bytes) {
            Ok(request) if !tx.is_closed() => work(request, &|| tx.is_closed()),
            Ok(_) => Err(Failure::Cancelled),
            // The bridge of this build writes only what reads here: this is another's.
            Err(_) => Err(Failure::Version),
        };
        // Keep the place until the worker and the socket write have both finished.
        let _ = tx.send((reply, place));
    });
    tokio::select! {
        biased;
        _=stream.read_u8()=>Ok(()),
        result = rx => {
            let (response, _place) = result.map_err(|_| ErrorKind::BrokenPipe)?;
            respond(&mut stream, response).await
        }
    }
}

pub(crate) async fn listen(
    work: impl Fn(Request, &dyn Fn() -> bool) -> Outcome + Send + Sync + 'static,
) -> io::Result<()> {
    let listener = system::Listener::bind(profile()).await?;
    accept(listener, Arc::new(work)).await
}

/// Whose turn it is: `CAPACITY` calls at once, `RATE` in a second. The others wait, none is refused.
struct Turns {
    places: Arc<Semaphore>,
    since: Instant,
    calls: usize,
}

impl Turns {
    fn new() -> Self {
        Self {
            places: Arc::new(Semaphore::new(CAPACITY)),
            since: Instant::now(),
            calls: 0,
        }
    }

    async fn next(&mut self) -> io::Result<OwnedSemaphorePermit> {
        const SECOND: Duration = Duration::from_secs(1);
        if self.calls == RATE {
            sleep(SECOND.saturating_sub(self.since.elapsed())).await;
        }
        if self.since.elapsed() >= SECOND {
            self.since = Instant::now();
            self.calls = 0;
        }
        self.calls += 1;
        let place = self.places.clone().acquire_owned().await;
        place.map_err(io::Error::other)
    }
}

async fn accept(mut listener: system::Listener, work: Handler) -> io::Result<()> {
    let mut turns = Turns::new();
    loop {
        // A client waits connected: closing on it could lose the answer before it is read.
        let place = turns.next().await?;
        let stream = match listener.accept().await {
            Err(e)
                if matches!(
                    e.kind(),
                    ErrorKind::PermissionDenied
                        | ErrorKind::ConnectionAborted
                        | ErrorKind::Interrupted
                ) =>
            {
                continue
            }
            other => other?,
        };
        let work = work.clone();
        tokio::spawn(async move {
            let _ = timeout(DEADLINE, serve(stream, work, place)).await;
        });
    }
}

#[cfg(test)]
mod tests;
