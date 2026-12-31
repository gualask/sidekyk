import type {
    FolderChangedEvent,
    FolderKind,
    FolderSize,
    ProjectFolderPort,
} from '@/modules/project-folder';
import { projectFolder } from '@/shared/projects/project-info';
import {
    allCommits,
    commitActivity,
    commitFileDiff,
    commitFiles,
    fixtureBranches,
    recentCommits,
} from './commits.fixture-data';
import { failure } from './failure';
import { FRESH_VAULT_PATHS } from './files.fixture-data';
import { editedText, FIXTURE_BLOBS, fixtureDiagram, fixturePreview } from './fixture-files';
import { type FixtureFolders, fixtureFolders } from './folders.fixture';
import { largeDiff } from './large.fixture-data';
import type { FixtureProjects } from './projects';
import { CLEAN_PROJECTS } from './projects.fixture-data';
import { fixtureIgnoringWhitespace, reviewDiff } from './review.fixture-data';
import type { Scenario } from './scenario';
import { type FixtureTexts, fixtureColors, fixtureVersionText } from './syntax.fixture';
import { wholeFileDiff } from './whole-file.fixture';

/** The project folder port, and what stands in for git, a distro and an agent in a folder. */
export interface FixtureProjectFolder {
    port: ProjectFolderPort;
    folders: FixtureFolders;
    /** As `git init` (`repository`) or `.git` removed (`plain`) in a project's folder. */
    setKind: (name: string, kind: FolderKind) => void;
    /** As `wsl --shutdown` of the distro of the project of that name. */
    stopDistro: (name: string) => void;
    /** As an agent writing a file of the project of that name. */
    writeFile: (name: string, path: string, text?: string) => void;
}

/** What a folder takes on disk; the walk of the large one stops at the folders' limit. */
const SIZES: Record<'large' | FolderKind, FolderSize> = {
    large: {
        bytes: 48_213_455_872,
        folders: 50_000,
        unreadable: 3,
        cut: 'folderLimit',
        millis: 6_480,
    },
    repository: { bytes: 1_412_345_678, folders: 8_412, unreadable: 0, cut: null, millis: 640 },
    plain: { bytes: 48_734_208, folders: 212, unreadable: 0, cut: null, millis: 31 },
};

export function fixtureProjectFolder(
    scenario: Scenario,
    projects: FixtureProjects,
): FixtureProjectFolder {
    const folders = fixtureFolders(scenario, projects);
    const {
        dataOf,
        large,
        kindOf,
        present,
        readable,
        readableWithoutStarting,
        startHelper,
        snapshot,
        tree,
        contentOf,
        imagesOf,
    } = folders;
    const folderChanged = new Set<(event: FolderChangedEvent) => void>();
    const tellFolderChanged = (event: FolderChangedEvent) => {
        for (const listener of folderChanged) listener(event);
    };
    const shownOf = (name: string) => {
        const shown = projects.shownOf(name);
        if (!shown) throw new Error(`No project ${name} with a folder`);
        return shown.id;
    };

    const port: ProjectFolderPort = {
        // as the backend: no git, and only the Start panel starts a distro
        getFolderKind: async (folderId, start) => {
            present(folderId);
            if (start) await startHelper(folderId);
            else readableWithoutStarting(folderId);
            return kindOf(folderId);
        },
        getSnapshot: async (folderId) => {
            readable(folderId);
            await startHelper(folderId);
            return snapshot(folderId);
        },
        getSummary: async (folderId) => {
            readable(folderId);
            readableWithoutStarting(folderId);
            return snapshot(folderId).summary;
        },
        getFileDiff: async (folderId, request) => {
            readable(folderId);
            if (!large(folderId)) return reviewDiff(request);
            return request.wholeFile ? wholeFileDiff(largeDiff()) : largeDiff();
        },
        getChangesIgnoringWhitespace: async (folderId) => {
            readable(folderId);
            return fixtureIgnoringWhitespace(snapshot(folderId).files);
        },
        // every project has the same history, even with a clean working tree
        getRecentCommits: async (folderId, skip) => {
            readable(folderId);
            return recentCommits(large(folderId), skip);
        },
        getBranches: async (folderId) => {
            readable(folderId);
            return fixtureBranches(large(folderId));
        },
        // the review's changes would be overwritten by `main`; any other switch changes nothing
        switchBranch: async (folderId, request) => {
            readable(folderId);
            if (dataOf(folderId) === 'review' && request.name === 'main') {
                throw failure('branch_switch_blocked');
            }
        },
        getCommitActivity: async (folderId, since) => {
            readable(folderId);
            if (dataOf(folderId)) return commitActivity(large(folderId) ? 'large' : 'busy', since);
            const quiet = folderId === projectFolder(CLEAN_PROJECTS[0])?.id;
            return commitActivity(quiet ? 'quiet' : 'none', since);
        },
        getCommitFiles: async (folderId, commit) => {
            readable(folderId);
            return commitFiles(large(folderId), commit);
        },
        getCommitFileDiff: async (folderId, request) => {
            readable(folderId);
            const diff = commitFileDiff(large(folderId), request);
            return request.wholeFile ? wholeFileDiff(diff) : diff;
        },
        getDirectory: async (folderId, path, deleted) => tree(folderId).directory(path, deleted),
        // the changed files the newest, as an agent just wrote them
        getRecentFiles: async (folderId) => {
            const fresh =
                kindOf(folderId) === 'plain'
                    ? FRESH_VAULT_PATHS
                    : snapshot(folderId)
                          .files.filter((file) => file.kind !== 'deleted')
                          .map((file) => file.path);
            return tree(folderId).recent(Date.now(), fresh);
        },
        // a walk that takes a moment
        getFolderSize: async (folderId) => {
            present(folderId);
            await new Promise((done) => setTimeout(done, 700));
            return SIZES[large(folderId) ? 'large' : kindOf(folderId)];
        },
        getFileContent: async (folderId, path) => contentOf(folderId, path),
        // as the backend: the folder on screen alone when it holds the file, else the others
        foldersHolding: async (projectId, first, path) => {
            const holds = (folderId: string) => {
                try {
                    readableWithoutStarting(folderId);
                    return tree(folderId).has(path);
                } catch {
                    return false;
                }
            };
            if (first !== null && holds(first)) return [first];
            const { folders } = projects.project(projectId);
            return folders.map((f) => f.id).filter((id) => id !== first && holds(id));
        },
        // a file of the tree; an image's size as the fixtures have it, as Vite serves it
        getFileStamp: async (folderId, path) => {
            if (!tree(folderId).has(path)) throw failure('file_missing');
            return { size: imagesOf(folderId)[path]?.size ?? 0, modified: 0 };
        },
        getBlobSize: async (folderId, blob) => {
            readable(folderId);
            const image = FIXTURE_BLOBS[blob];
            if (!image) throw failure('file_missing');
            return image.size;
        },
        projectFileUrl: (folderId, path, source) =>
            (source.kind === 'blob' ? FIXTURE_BLOBS[source.blob] : imagesOf(folderId)[path])?.url ??
            '',
        getMarkdownPreview: async (folderId, path) => {
            // the backend's own preview of that text (`fixture-files/previews.json`)
            const content = contentOf(folderId, path);
            return content.kind === 'text' ? fixturePreview(content.text) : null;
        },
        // as the backend draws the fixtures' diagrams (`fixture-files/diagrams.json`)
        renderDiagram: async (request) => fixtureDiagram(request),
        // a browser tab opens it in another, as the system's browser would
        openUrl: async (url) => {
            window.open(url, '_blank', 'noopener,noreferrer');
        },
        getSyntaxColors: async (folderId, { path, version, first, count }) => {
            // as the backend: a file on disk is read without git
            if (version.kind === 'worktree') present(folderId);
            else readable(folderId);
            const texts = textsOf(folders, folderId);
            return fixtureColors(fixtureVersionText(texts, path, version), first, count);
        },
        onFolderChanged: (listener) => {
            folderChanged.add(listener);
            return () => folderChanged.delete(listener);
        },
        setWindowVisible: async () => null,
    };
    return {
        port,
        folders,
        setKind: (name, kind) => {
            const folderId = shownOf(name);
            folders.setKind(folderId, kind);
            tellFolderChanged({
                folderId,
                gitDir: true,
                paths: null,
                kindChanged: true,
                ignored: false,
            });
        },
        stopDistro: (name) => folders.stopDistro(shownOf(name)),
        writeFile: (name, path, text = editedText(name, path)) => {
            if (text === undefined) {
                throw new Error(`No later version of ${path} in fixture-files/edits`);
            }
            const folderId = shownOf(name);
            folders.write(folderId, path, text);
            tellFolderChanged({
                folderId,
                gitDir: false,
                paths: [path],
                kindChanged: false,
                ignored: false,
            });
        },
    };
}

/** The texts of a folder a version is found in, from the diffs and files the port serves. */
function textsOf(folders: ReturnType<typeof fixtureFolders>, folderId: string): FixtureTexts {
    const large = folders.large(folderId);
    return {
        changeDiff: (area, path) => {
            // a folder without git has no changes
            if (folders.kindOf(folderId) === 'plain') return null;
            const { files } = folders.snapshot(folderId);
            if (!files.some((f) => f.area === area && f.path === path)) return null;
            const diff = large
                ? wholeFileDiff(largeDiff())
                : reviewDiff({ area, path, wholeFile: true });
            return diff.text;
        },
        fileText: (path) => {
            if (!folders.tree(folderId).has(path)) return null;
            const content = folders.contentOf(folderId, path);
            return content.kind === 'text' ? content.text : null;
        },
        commitDiff: (sha, path) => commitText(large, sha, path),
    };
}

/** `FixtureTexts.commitDiff`: the commit's own diff, or the one of the commit made on it. */
function commitText(large: boolean, sha: string, path: string) {
    for (const { sha: commitSha, parents } of allCommits(large)) {
        const parent = parents[0] ?? null;
        const side = commitSha === sha ? 'new' : parent === sha ? 'old' : null;
        if (!side) continue;
        const commit = { sha: commitSha, parent };
        const file = commitFiles(large, commit).files.find(
            (f) => (side === 'new' ? f.path : (f.origPath ?? f.path)) === path,
        );
        if (!file) continue;
        const request = { commit, path: file.path, origPath: file.origPath };
        const diff = commitFileDiff(large, { ...request, wholeFile: true });
        return { text: wholeFileDiff(diff).text, side } as const;
    }
    return null;
}
