import type { ChangedFile, FileContent, FolderKind } from '@/modules/project-folder';
import { type ProjectFolder, projectFolder } from '@/shared/projects/project-info';
import { failure } from './failure';
import { fixtureFileContent, fixtureFolderTree, fixtureTree } from './files.fixture-data';
import { REPOSITORY_IMAGES, VAULT_IMAGES } from './fixture-files';
import { largeSnapshot } from './large.fixture-data';
import type { FixtureProjects } from './projects';
import {
    DOCUMENT_ROOTS,
    GONE_PROJECT,
    MISSING_PROJECT,
    NO_GIT_PROJECT,
} from './projects.fixture-data';
import { FIXTURE_REPOSITORY, reviewSnapshot } from './review.fixture-data';
import { type Scenario, scenarioData } from './scenario';

/** How long Sidekyk's helper takes to start in a distro, as the first read of a WSL project waits. */
const HELPER_START_MS = 1500;

type FixtureTree = ReturnType<typeof fixtureTree>;

/** What the search reads of a folder, as the backend's palette and content search do. */
export interface FixtureFolders {
    /** `distro_stopped` unless the folder's distro runs, as `readable_without_starting`. */
    readableWithoutStarting: (folderId: string) => void;
    tree: (folderId: string) => FixtureTree;
    /** A file of the tree as it is now; `file_missing` for any other. */
    contentOf: (folderId: string, path: string) => FileContent;
    /**
     * The files of the tree the palette searches, as the last snapshot found them changed: none
     * when they cannot be read.
     */
    searched: (
        folderId: string | null,
    ) => { paths: readonly string[]; changed: readonly ChangedFile[] } | null;
}

/**
 * The projects' folders as they are on disk and in WSL: there or gone, with git or without, their
 * distro running or not and Sidekyk's helper started in it, and what git and a walk find in them.
 * Each check throws the backend's failure.
 */
export function fixtureFolders(scenario: Scenario, projects: FixtureProjects) {
    const { folder } = projects;
    const rootOf = (folderId: string) => folder(folderId).root;
    const dataOf = (folderId: string) =>
        folderId === projectFolder(FIXTURE_REPOSITORY)?.id ? scenarioData(scenario) : null;
    const large = (folderId: string) => dataOf(folderId) === 'large';
    // what is a folder without git, by its root: `gitInit` and `gitRemove` change it
    const plainRoots = new Set(DOCUMENT_ROOTS);
    const kindOf = (folderId: string): FolderKind =>
        plainRoots.has(rootOf(folderId)) ? 'plain' : 'repository';
    // the folder is there, no git asked
    const present = (folderId: string) => {
        // missing where it was, not where Locate… finds it
        if (rootOf(folderId) === projectFolder(MISSING_PROJECT)?.root) {
            throw failure('folder_missing');
        }
        if (folderId === projectFolder(GONE_PROJECT)?.id) throw failure('distro_missing');
    };
    // a repository git can read: the frontend never asks a folder without git
    const readable = (folderId: string) => {
        present(folderId);
        if (folderId === projectFolder(NO_GIT_PROJECT)?.id) throw failure('git_not_found');
        if (kindOf(folderId) === 'plain') throw failure('unknown');
    };
    const distros = fixtureDistros();
    const readableWithoutStarting = (folderId: string) => distros.checkRunning(folder(folderId));
    const snapshot = (folderId: string) => {
        readable(folderId);
        return large(folderId) ? largeSnapshot() : reviewSnapshot(dataOf(folderId) === null);
    };

    // as the backend, the tree is built once and kept: no file of the fixtures comes or goes
    const trees = new Map<string, FixtureTree>();
    const tree = (folderId: string) => {
        present(folderId);
        let found = trees.get(folderId);
        if (!found) {
            found = DOCUMENT_ROOTS.includes(rootOf(folderId))
                ? fixtureFolderTree()
                : fixtureTree(large(folderId), snapshot(folderId).files);
            trees.set(folderId, found);
        }
        return found;
    };
    // the texts written while the page runs (`writeFile`), by folder and path
    const written = new Map<string, string>();

    return {
        /** The scenario's data, in its project's first folder; `null` in any other, clean. */
        dataOf,
        /** The folder holds the `large` scenario's data. */
        large,
        kindOf,
        present,
        readable,
        readableWithoutStarting,
        startHelper: (folderId: string) => distros.startHelper(folder(folderId)),
        snapshot,
        tree,
        contentOf: (folderId: string, path: string): FileContent => {
            if (!tree(folderId).has(path)) throw failure('file_missing');
            const text = written.get(`${folderId}\0${path}`);
            return text === undefined
                ? fixtureFileContent(path)
                : { kind: 'text', text, truncated: false };
        },
        searched: (folderId: string | null) => {
            if (!folderId) return null;
            try {
                readableWithoutStarting(folderId);
                const changed = kindOf(folderId) === 'plain' ? [] : snapshot(folderId).files;
                return { paths: tree(folderId).files, changed };
            } catch {
                return null;
            }
        },
        /** A folder without git holds the Vault's images, the repository its own. */
        imagesOf: (folderId: string) =>
            DOCUMENT_ROOTS.includes(rootOf(folderId)) ? VAULT_IMAGES : REPOSITORY_IMAGES,
        /** As `git init` (`repository`) or `.git` removed (`plain`) at the folder's root. */
        setKind: (folderId: string, kind: FolderKind) => {
            if (kind === 'plain') plainRoots.add(rootOf(folderId));
            else plainRoots.delete(rootOf(folderId));
        },
        /** As an agent writing a file. */
        write: (folderId: string, path: string, text: string) => {
            written.set(`${folderId}\0${path}`, text);
        },
        /** As `wsl --shutdown` of the folder's distro. */
        stopDistro: (folderId: string) => distros.stop(folder(folderId)),
    };
}

/**
 * The WSL distros, as the backend finds them: the kind and the summary never start one, the Start
 * panel does, and one running gets its helper started by the first read. A folder of this machine
 * has none to wait for.
 */
function fixtureDistros() {
    const running = new Set(['Ubuntu', 'Alpine']);
    const helpers = new Set<string>();
    return {
        checkRunning: (folder: ProjectFolder) => {
            if (folder.kind === 'wsl' && !running.has(folder.distro)) {
                throw failure('distro_stopped');
            }
        },
        /** Takes a while the first time, the distro started with the helper. */
        startHelper: async (folder: ProjectFolder) => {
            if (folder.kind !== 'wsl' || helpers.has(folder.distro)) return;
            await new Promise((started) => setTimeout(started, HELPER_START_MS));
            running.add(folder.distro);
            helpers.add(folder.distro);
        },
        /** The helper goes with the distro. */
        stop: (folder: ProjectFolder) => {
            if (folder.kind !== 'wsl') return;
            running.delete(folder.distro);
            helpers.delete(folder.distro);
        },
    };
}
