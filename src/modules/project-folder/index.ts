export { type ProjectFolderPort, ProjectFolderProvider } from './application/project-folder.port';
export { ProjectFolderSettingsProvider } from './application/project-folder-settings';
export { useBranches, useSwitchBranch } from './application/queries/branches';
export { useFoldersHolding, useOpenUrl } from './application/queries/file-reads';
export {
    useReadFolderAgain,
    useRepositoryChangeSubscription,
} from './application/queries/folder-changes';
export { type FolderFailure, useFolderFailures } from './application/queries/folder-failures';
export { useFolderKind, useProjectKind } from './application/queries/folder-kind';
export { useShownFile } from './application/selection';
export {
    type Branch,
    type ChangedFile,
    type ChangesIgnoringWhitespace,
    type Commit,
    type CommitActivity,
    type CommitFileDiffRequest,
    type CommitFiles,
    type CommitRequest,
    type Diagram,
    type DiagramRequest,
    type Directory,
    type FileChange,
    type FileContent,
    type FileVersion,
    FOLDER_CHANGED_EVENT,
    type FolderChangedEvent,
    type FolderKind,
    type MarkdownDocument,
    type RecentCommits,
    type RecentFiles,
    type RepositorySnapshot,
    type RepositorySummary,
    type SyntaxColors,
    type TreeEntry,
    type UnifiedDiff,
} from './domain/project-folder.types';
export { fileTarget } from './domain/targets';
export { lineCheck } from './domain/text/syntax';
export { changeMarkOf } from './domain/tree/file-tree';
export { FILES_SIDEBAR, FILES_SIDEBAR_WIDTH } from './interfaces/files/sidebar-layout';
export { FOLDER_COLUMNS } from './interfaces/folder-columns';
export { FolderFacts, ProjectFacts } from './interfaces/ProjectFacts';
export { filesPanel, startPanel } from './panel';
