# Sidekyk repository review

The review on macOS passed 332 frontend tests and 459 Rust tests, with five Rust tests ignored. Lint, type checking, Knip, module boundaries, translation checks, rustfmt and Clippy also passed.

## Next steps

- [x] Run local queries and mutations with `networkMode: 'always'`; the update check alone waits for the network — done when: an offline query client still reads and writes ([Query client](src/app/providers/query-client.ts), [test](src/app/providers/query-client.test.ts))
- [x] Bound the untracked file read to one byte past its allowance — done when: a file that grows after its size check is never read past the limit ([File read](src-tauri/crates/core/src/project_folder/infrastructure/worktree_files.rs#L18))
- [x] Correct the claim that reads never let a repository run code — done when: the code comment and the Git guide name the clean filter that still runs ([Git command setup](src-tauri/crates/core/src/project_folder/infrastructure/git_cli.rs#L71), [Git and watching](docs/git-and-watching.md))
- [x] Fail an export when a file is already where its temporary copy goes, never writing over it — done when: an existing `notes.md.tmp` survives a refused export ([File writer](src-tauri/src/notes/infrastructure/host_files.rs#L20))
- [x] Fail an export when an image of a note is gone from the notes' folder — done when: the export errors and the removal dialog keeps the project ([Note export](src-tauri/crates/core/src/notes/application/mod.rs#L143))
- [x] Run git reads with `GIT_NO_LAZY_FETCH=1`, the branch switch without it — done when: a read of a partial clone fails and fetches nothing ([Git command setup](src-tauri/crates/core/src/project_folder/infrastructure/git_cli.rs#L83))
- [x] Accept git's model for an untrusted `.git`: no isolation, the limit stated — done when: `docs/git-and-watching.md` says a clean filter still runs ([Git and watching](docs/git-and-watching.md))
- [x] Leave linked worktrees' shared refs unwatched, the limit stated — done when: `docs/features/projects.md` says a change from elsewhere shows at the worktree's next change ([Projects](docs/features/projects.md))

## Open questions

1. **The projects overview loads summaries and history for off-screen rows.** With 50 simulated repositories, the frontend issued 50 summary requests and 50 activity requests before scrolling.
   A row is about 56 px high, so a window shows about a dozen rows: below that every row is on screen and gating saves nothing; above it, each hidden row costs a `git status` per show older than 30 s. Gating only the fetch (cached data still shown) needs a seen flag read by the summary hooks of several modules; gating the render shows visible rows empty for one frame, since an observer reports after the paint.
   Is it worth doing, and if so which of the two? The same fixture can measure requests on open and as each row enters view. [Project rows](src/modules/projects/interfaces/ProjectsColumn.tsx#L313) · [Row queries](src/modules/project-folder/interfaces/summary/ChangesSummary.tsx#L37)
2. **How much refresh time would early termination of the status parser save on large working trees?**
   With 250,000 synthetic untracked paths, stopping at the 10,000-path limit reduced median parser time from 37.68 ms to 4.62 ms (21 runs, optimized Rust, input in memory). At exactly 10,000 paths the medians were 0.824 and 0.862 ms.
   Measure the full refresh including Git. Check the truncation flag at exactly 10,000 paths and one over, a rename whose original path follows in a separate record, and output cut mid-record. [Status parser](src-tauri/crates/core/src/project_folder/domain/repository/status.rs) · [Snapshot limit](src-tauri/crates/core/src/project_folder/domain/repository/snapshot/mod.rs) · [Git porcelain v2](https://git-scm.com/docs/git-status#_porcelain_format_version_2)
3. **Would checking the first 8,000 bytes of an untracked file before reading the rest speed up line counting?**
   The binary check uses that prefix, while a snapshot can read up to 4 MiB per file. Compare a prefix check followed by continued reading on the same handle against the current read. Measure bytes read and snapshot time for large binaries and small text files. Check which files receive counts at the 32 MiB snapshot budget. [Untracked budget](src-tauri/crates/core/src/project_folder/domain/repository/snapshot/untracked.rs) · [Binary check](src-tauri/crates/core/src/project_folder/domain/reading.rs#L47) · [Rust bounded reads](https://doc.rust-lang.org/std/io/trait.Read.html#method.take)
4. **How much memory and search time would a smaller palette cache save?**
   Each snapshot clones the changed-file records for the palette. Each filename query rebuilds the change marks from paths and change kinds. Compare retaining only those fields and building the marks on the first query per snapshot. Measure retained memory per project with the palette closed and latency across ten consecutive queries, including the first. Verify mark precedence when a path has both staged and unstaged changes. [Snapshot cache](src-tauri/crates/core/src/project_folder/application/reader/repositories.rs) · [Filename search](src-tauri/crates/core/src/project_folder/domain/search/mod.rs#L75) · [Rust Arc conversions](https://doc.rust-lang.org/std/sync/struct.Arc.html)
