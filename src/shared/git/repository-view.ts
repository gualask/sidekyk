/**
 * How the Files panel lists a repository's files: its changes as a list (`list`, the default), or
 * as the tree (`tree`). One choice for every repository, a setting (`RepositoryView` in
 * `src-tauri/crates/core/src/settings/domain/contracts.rs`) changed only from the panel.
 */
export type RepositoryView = 'list' | 'tree';
