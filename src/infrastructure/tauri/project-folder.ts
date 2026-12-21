import { convertFileSrc, invoke } from '@tauri-apps/api/core';

import {
    FOLDER_CHANGED_EVENT,
    type FolderChangedEvent,
    type ProjectFolderPort,
} from '@/modules/project-folder';
import { onTauriEvent } from './events';

/**
 * Native repository adapter: commands in `src-tauri/src/project_folder/interfaces/reads.rs`, and the
 * window's visibility in `window.rs`.
 */
export const tauriProjectFolder: ProjectFolderPort = {
    getFolderKind: (folderId, start) => invoke('get_folder_kind', { folderId, start }),
    getSnapshot: (folderId) => invoke('get_repository_snapshot', { folderId }),
    getSummary: (folderId) => invoke('get_repository_summary', { folderId }),
    getFileDiff: (folderId, request) => invoke('get_file_diff', { folderId, request }),
    getChangesIgnoringWhitespace: (folderId) =>
        invoke('get_changes_ignoring_whitespace', { folderId }),
    getRecentCommits: (folderId, skip) => invoke('get_recent_commits', { folderId, skip }),
    getBranches: (folderId) => invoke('get_branches', { folderId }),
    switchBranch: (folderId, request) => invoke('switch_branch', { folderId, request }),
    getCommitActivity: (folderId, since) => invoke('get_commit_activity', { folderId, since }),
    getCommitFiles: (folderId, commit) => invoke('get_commit_files', { folderId, commit }),
    getCommitFileDiff: (folderId, request) => invoke('get_commit_file_diff', { folderId, request }),
    getDirectory: (folderId, path, deleted) => invoke('get_directory', { folderId, path, deleted }),
    getRecentFiles: (folderId) => invoke('get_recent_files', { folderId }),
    getFolderSize: (folderId) => invoke('get_folder_size', { folderId }),
    getFileContent: (folderId, path) => invoke('get_file_content', { folderId, path }),
    foldersHolding: (projectId, first, path) =>
        invoke('folders_holding', { projectId, first, path }),
    getFileStamp: (folderId, path) => invoke('get_file_stamp', { folderId, path }),
    getBlobSize: (folderId, blob) => invoke('get_blob_size', { folderId, blob }),
    // `project_folder/interfaces/file_scheme.rs`: the project and the path encoded whole, the id
    // once before (an older one is a path), the stamp or the object as a query
    projectFileUrl: (folderId, path, source) =>
        `${convertFileSrc(`${encodeURIComponent(folderId)}/${path}`, 'project-file')}?${
            source.kind === 'blob'
                ? `blob=${source.blob}`
                : `v=${source.stamp.modified}-${source.stamp.size}`
        }`,
    getMarkdownPreview: (folderId, path) => invoke('get_markdown_preview', { folderId, path }),
    renderDiagram: (request) => invoke('render_diagram', { request }),
    openUrl: (url) => invoke('open_url', { url }),
    getSyntaxColors: (folderId, request) => invoke('get_syntax_colors', { folderId, request }),
    onFolderChanged: (listener) => onTauriEvent<FolderChangedEvent>(FOLDER_CHANGED_EVENT, listener),
    setWindowVisible: (visible) =>
        invoke<string | null>('set_window_visible', { visible }).catch(() => null),
};
