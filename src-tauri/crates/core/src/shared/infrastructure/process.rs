//! A child process run within limits: its output read up to a size, the whole within a time; on
//! Windows without a console window.

use std::io::{Read, Write};
use std::process::{Child, ChildStderr, ChildStdout, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

use anyhow::Context;

use crate::shared::process::ProcessOutput;

/// Keeps a child process from opening a console window, which a GUI app's child does on Windows.
#[cfg(windows)]
pub(crate) fn hide_console(command: &mut Command) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    std::os::windows::process::CommandExt::creation_flags(command, CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub(crate) fn hide_console(_: &mut Command) {}

/// What a child writes to stderr past this is read and dropped: its start says what went wrong.
const MAX_STDERR_BYTES: usize = 64 * 1024;

/// The child did not end in time, and was killed.
#[derive(Debug, thiserror::Error)]
#[error("the process did not end in time and was killed")]
pub(crate) struct TimedOut;

/// A desktop command with no input, both pipes bounded and no console window.
pub fn run_hidden(
    command: &mut Command,
    max_stdout: usize,
    timeout: Duration,
) -> anyhow::Result<ProcessOutput> {
    hide_console(command);
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    run(command, None, max_stdout, timeout)
}

/// Runs `command`, writing `input` to it, and reads its output within `max_stdout` bytes and
/// `timeout`. Each pipe is read on a thread of its own, so the caller can give up on both: a
/// reader left behind ends when the pipe closes. Past `max_stdout` the child is killed and its
/// output comes back cut; past `timeout` it is killed and the call fails.
pub(crate) fn run(
    command: &mut Command,
    input: Option<&[u8]>,
    max_stdout: usize,
    timeout: Duration,
) -> anyhow::Result<ProcessOutput> {
    let deadline = Instant::now() + timeout;
    let mut child = spawn_with_input(command, input)?;
    let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
        kill(&mut child);
        anyhow::bail!("the output is not piped");
    };
    let pipes = read_on_threads(stdout, stderr, max_stdout);
    let (stdout, stderr) = wait_for_pipes(&mut child, &pipes, deadline)?;
    let code = if stdout.truncated {
        -1
    } else {
        wait_until(&mut child, deadline)?.code().unwrap_or(-1)
    };
    Ok(ProcessOutput {
        code,
        stdout: stdout.bytes,
        stderr: String::from_utf8_lossy(&stderr).into_owned(),
        truncated: stdout.truncated,
    })
}

/// Starts `command`, `input` written to it on a thread of its own.
fn spawn_with_input(command: &mut Command, input: Option<&[u8]>) -> std::io::Result<Child> {
    let mut child = command
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .spawn()?;
    if let (Some(input), Some(mut stdin)) = (input, child.stdin.take()) {
        // written apart, so a large output cannot block the child while we still write; closed
        // once written, which ends its input
        let input = input.to_vec();
        std::thread::spawn(move || stdin.write_all(&input));
    }
    Ok(child)
}

/// Reads each pipe on a thread of its own, which sends it whole once read.
fn read_on_threads(stdout: ChildStdout, stderr: ChildStderr, max_stdout: usize) -> Receiver<Pipe> {
    let (sender, pipes) = mpsc::channel();
    let to_stdout = sender.clone();
    std::thread::spawn(move || to_stdout.send(Pipe::Stdout(read_stdout(stdout, max_stdout))));
    std::thread::spawn(move || sender.send(Pipe::Stderr(read_stderr(stderr))));
    pipes
}

/// Both pipes as read, until `deadline`: stdout cut short stops the child and the wait at once.
/// The child is killed on every failure.
fn wait_for_pipes(
    child: &mut Child,
    pipes: &Receiver<Pipe>,
    deadline: Instant,
) -> anyhow::Result<(Stdout, Vec<u8>)> {
    let mut stdout = None;
    let mut stderr = Vec::new();
    let mut stderr_done = false;
    while stdout.is_none() || !stderr_done {
        match pipes.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            // nobody reads the rest: the child stops here, and so does the wait for stderr
            Ok(Pipe::Stdout(Ok(read))) if read.truncated => {
                kill(child);
                stdout = Some(read);
                break;
            }
            Ok(Pipe::Stdout(read)) => stdout = Some(read.inspect_err(|_| kill(child))?),
            Ok(Pipe::Stderr(read)) => {
                stderr = read;
                stderr_done = true;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                kill(child);
                return Err(TimedOut.into());
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                kill(child);
                anyhow::bail!("the output could not be read");
            }
        }
    }
    let stdout = stdout.context("the output was not read")?;
    Ok((stdout, stderr))
}

/// Waits for the child to end until `deadline`, killing it then: one that closed its output may
/// still run. Called once both pipes closed, when the child has almost always ended: the first
/// look finds it, and the pauses between looks stay short.
fn wait_until(child: &mut Child, deadline: Instant) -> anyhow::Result<ExitStatus> {
    let mut pause = Duration::from_millis(1);
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(status);
        }
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            kill(child);
            return Err(TimedOut.into());
        }
        std::thread::sleep(pause.min(left));
        pause = (pause * 2).min(Duration::from_millis(50));
    }
}

/// A pipe of the child, read to its end on a thread of its own.
enum Pipe {
    Stdout(std::io::Result<Stdout>),
    Stderr(Vec<u8>),
}

struct Stdout {
    bytes: Vec<u8>,
    /// There was more: the reading stopped at the limit.
    truncated: bool,
}

/// Reads at most `max` bytes, and one more to know whether there was more.
fn read_stdout(pipe: impl Read, max: usize) -> std::io::Result<Stdout> {
    let mut bytes = Vec::new();
    pipe.take((max as u64).saturating_add(1))
        .read_to_end(&mut bytes)?;
    let truncated = bytes.len() > max;
    bytes.truncate(max);
    Ok(Stdout { bytes, truncated })
}

/// Keeps the start of stderr and drains the rest, so that the child never blocks writing to it.
fn read_stderr(mut pipe: impl Read) -> Vec<u8> {
    let mut bytes = Vec::new();
    let _ = (&mut pipe)
        .take(MAX_STDERR_BYTES as u64)
        .read_to_end(&mut bytes);
    let _ = std::io::copy(&mut pipe, &mut std::io::sink());
    bytes
}

fn kill(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

// the children these run are Unix shells
#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn shell(script: &str) -> Command {
        let mut command = Command::new("sh");
        command
            .args(["-c", script])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        command
    }

    #[test]
    fn output_past_the_limit_is_cut_and_the_process_killed() {
        let started = Instant::now();
        // writes forever: only killing it ends the call
        let out = run(&mut shell("yes"), None, 1000, Duration::from_secs(10)).unwrap();
        assert!(out.truncated);
        assert_eq!(out.code, -1);
        assert_eq!(out.stdout, b"y\n".repeat(500));
        assert!(started.elapsed() < Duration::from_secs(5));

        let out = run(&mut shell("printf abc"), None, 3, Duration::from_secs(10)).unwrap();
        assert_eq!(
            (out.stdout.as_slice(), out.truncated, out.code),
            (&b"abc"[..], false, 0)
        );
    }

    #[test]
    fn a_process_that_closed_its_output_is_killed_at_the_deadline() {
        let started = Instant::now();
        let result = run(
            &mut shell("exec >&- 2>&-; sleep 10"),
            None,
            1000,
            Duration::from_millis(200),
        );
        assert!(result.is_err_and(|error| error.is::<TimedOut>()));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn input_is_written_and_stderr_kept() {
        let out = run(
            &mut shell("cat; echo oops >&2; exit 3"),
            Some(b"in"),
            1000,
            Duration::from_secs(10),
        )
        .unwrap();
        assert_eq!(out.stdout, b"in");
        assert_eq!(out.stderr, "oops\n");
        assert_eq!(out.code, 3);
    }
}
