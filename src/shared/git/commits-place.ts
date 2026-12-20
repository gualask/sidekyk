/**
 * Where Files shows a repository's recent commits: at the bottom of its sidebar (`sidebar`, the
 * default), or under the sidebar and the viewer, the panel's whole width (`footer`). A setting
 * (`CommitsPlace` in `src-tauri/crates/core/src/settings/domain/contracts.rs`), chosen from the
 * section itself.
 */
export type CommitsPlace = 'sidebar' | 'footer';
