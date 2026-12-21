/**
 * The view Files' sidebar shows in a repository: its tree (`tree`, Files, the default), or its
 * changes as a list (`list`, Git). One choice for every repository, a setting
 * (`RepositoryView` in `src-tauri/crates/core/src/settings/domain/contracts.rs`) changed only from
 * the panel.
 */
export type RepositoryView = 'list' | 'tree';
