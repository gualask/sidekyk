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
use tokio::sync::{oneshot, Semaphore};
use tokio::time::timeout;

use super::super::application::{Request, REQUEST_LIMIT};
use sidekyk_core::notes::domain::{
    agents::{Failure, Outcome, Reply, MAX_IMAGE, MAX_TEXT},
    ImageKind,
};

const VERSION: u8 = 2;
const REPLY_LIMIT: usize = MAX_TEXT * 2 + 1024;
const DEADLINE: Duration = Duration::from_secs(10);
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
    stream.write_u8(VERSION).await?;
    send(stream, bytes).await?;
    if stream.read_u8().await? != VERSION {
        return Ok(Err(Failure::Version));
    }
    let header: Header = serde_json::from_slice(&read_frame(stream, REPLY_LIMIT).await?)?;
    let result = match header {
        Ok(Body::Text(text)) if text.len() <= MAX_TEXT => Ok(Reply::Text(text)),
        Ok(Body::Text(_)) => Err(Failure::Invalid),
        Ok(Body::Image(kind)) => Ok(Reply::Image(kind, read_frame(stream, MAX_IMAGE).await?)),
        Err(error) => Err(error),
    };
    Ok(result)
}

pub(crate) async fn call(request: Request) -> Outcome {
    call_at(profile(), request).await
}

async fn call_at(profile: &str, request: Request) -> Outcome {
    let Ok(bytes) = serde_json::to_vec(&request) else {
        return Err(Failure::Invalid);
    };
    if bytes.len() > REQUEST_LIMIT {
        return Err(Failure::Invalid);
    }
    let Ok(Ok(mut stream)) = timeout(DEADLINE, system::connect(profile)).await else {
        return Err(Failure::Offline);
    };
    match timeout(DEADLINE, exchange(&mut stream, &bytes)).await {
        Ok(Ok(answer)) => answer,
        _ => Err(if request.operation.writes() {
            Failure::Uncertain
        } else {
            Failure::Offline
        }),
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
    stream.write_u8(VERSION).await?;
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
    permit: tokio::sync::OwnedSemaphorePermit,
) -> io::Result<()> {
    if stream.read_u8().await? != VERSION {
        return respond(&mut stream, Err(Failure::Version)).await;
    }
    let bytes = read_frame(&mut stream, REQUEST_LIMIT).await?;
    let (tx, rx) = oneshot::channel();
    tokio::task::spawn_blocking(move || {
        let reply = match serde_json::from_slice(&bytes) {
            Ok(request) if !tx.is_closed() => work(request, &|| tx.is_closed()),
            _ => Err(Failure::Invalid),
        };
        // Keep the slot until the worker and the socket write have both finished.
        let _ = tx.send((reply, permit));
    });
    tokio::select! {
        biased;
        _=stream.read_u8()=>Ok(()),
        result = rx => {
            let (response, _permit) = result.map_err(|_| ErrorKind::BrokenPipe)?;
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

struct Admission {
    pool: Arc<Semaphore>,
    since: Instant,
    calls: usize,
}

impl Admission {
    fn new() -> Self {
        Self {
            pool: Arc::new(Semaphore::new(CAPACITY)),
            since: Instant::now(),
            calls: 0,
        }
    }

    fn admit(&mut self) -> Option<tokio::sync::OwnedSemaphorePermit> {
        if self.since.elapsed() >= Duration::from_secs(1) {
            self.since = Instant::now();
            self.calls = 0;
        }
        if self.calls >= RATE {
            return None;
        }
        let permit = self.pool.clone().try_acquire_owned().ok()?;
        self.calls += 1;
        Some(permit)
    }
}

async fn accept(mut listener: system::Listener, work: Handler) -> io::Result<()> {
    let mut admission = Admission::new();
    loop {
        let mut stream = match listener.accept().await {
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
        let Some(permit) = admission.admit() else {
            let _ = timeout(
                Duration::from_millis(100),
                respond(&mut stream, Err(Failure::Busy)),
            )
            .await;
            continue;
        };
        let work = work.clone();
        tokio::spawn(async move {
            let _ = timeout(DEADLINE, serve(stream, work, permit)).await;
        });
    }
}

#[cfg(test)]
mod tests;
