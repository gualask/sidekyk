# The container fixture

A Linux container standing in for a WSL distro on the Mac (Colima), to try the helper
(`features/wsl-helper.md`) without Windows: what it covers, its machine, its commands. The other
checks: `testing.md`.

- Same shape as WSL: files on the VM's own file system, edited by Linux processes; the app reaches
  them only through a process started in there (`docker exec -i` here, `wsl.exe --exec` on
  Windows) over its stdin and stdout. It covers everything above that process (the helper, its install
  through stdin, protocol, lifecycle, inotify, Linux git, a uid-1000 account); not `wsl.exe` and its
  distro list, `\\wsl.localhost\` paths, the copy from Windows' disk, a distro starting,
  `CREATE_NO_WINDOW`, WSL1, ARM64.
- Setup: `brew install colima docker docker-buildx docker-compose`; `~/.docker/config.json` needs
  `"cliPluginsExtraDirs": ["/opt/homebrew/lib/docker/cli-plugins"]`. Without Colima the current
  Docker context is used.
- VM: Colima profile `sidekyk`, 1 CPU, 512 MiB, disks 4 GiB data and 4 GiB system (thin, 1.2 and 1.3
  GB used), made by the first `up` or `test`; the user's Docker context is given back. `test` grows
  it to 2 CPUs and 3 GiB while building: two jobs, as four linkers at once ran out of memory even in
  4 GiB. A disk only grows (shrink: `colima delete --profile sidekyk --data`). On the Mac the VM
  takes its whole memory once its cache fills it (524 MB at 512 MiB); the script runs `fstrim`
  before each stop, or the disk file keeps what Docker freed.
- Image (`tests/container/`): Ubuntu 24.04 pinned by digest, git, inotify-tools and the Rust
  toolchain (the Mac's version, given by the script), 1.25 GB, the engine's arch (aarch64 on Apple
  Silicon: `aarch64-unknown-linux-musl`). Account `ubuntu` (uid 1000). Repository
  `/home/ubuntu/project` on a named volume (`seed.sh`: two commits, one change of each kind, an
  ignored `build/`), kept until `down`.
- The VM keeps one image and no build cache: built again only when a file of `tests/container/` or
  the Mac's Rust changes, the old image removed first (two of them and their cache fill the disk).
  Without Colima the engine's build cache is left alone: it is not the fixture's only.

```bash
scripts/container-fixture.sh up       # starts Colima if needed, builds, seeds
scripts/container-fixture.sh edit     # a burst of writes from inside, one under ignored build/
scripts/container-fixture.sh watch    # inotify events inside (Ctrl-C to stop)
scripts/container-fixture.sh shell    # bash in the repository
scripts/container-fixture.sh status   # engine, fixture, git status
scripts/container-fixture.sh test     # the core's and the helper's tests on Linux
scripts/container-fixture.sh helper [sidekyk-agent]  # the helper end to end
scripts/container-fixture.sh clean    # removes what test built (src-tauri/target/linux)
scripts/container-fixture.sh down     # removes fixture and repository (--colima: stops the VM)
```

- `test`: `cargo test -p sidekyk-core -p sidekyk-agent` on Linux git and inotify, the Linux half of
  `ci.yml` without CI. Sources mounted read-only, crates from the Mac's `~/.cargo/registry`, builds
  in `src-tauri/target/linux` (1.2 GB). First build 8 min; then, from a stopped VM, 1 min.
- `helper`: `crates/agent/tests/container.rs` with the real Linux helper (the one `test` built, or
  `build.yml`'s static `sidekyk-agent-linux-arm64`), installed in `~/.sidekyk-server/` through
  `docker exec -i`, then read, watched (an edit inside, a write under ignored `build/`), told the
  window hid and showed, a folder without git read and watched (its `.ignore`, `git init` as a
  change of kind), closed once idle.
- Never a bind mount: with Colima's virtiofs a write on the Mac to a bind-mounted folder gives no
  inotify event inside; a repository edited on the Mac is the local case anyway.
