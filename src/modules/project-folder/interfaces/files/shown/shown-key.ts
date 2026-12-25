import type { Commit, FileChange } from '../../../domain/project-folder.types';

/** What names a commit's file shown, as a working tree file's key does. */
export function commitFileKey(sha: string, path: string): string {
    return `${sha}:${path}`;
}

/**
 * What names the file shown, which its view follows, and a commit's file's find bar: of the commit
 * viewed, else of the working tree, changed (`changeKey`) or not (`unchanged`, its path); null for
 * none.
 */
export function shownKeyOf(
    viewed: Commit | null,
    commitFile: FileChange | null,
    changeKey: string | null,
    unchanged: string | null,
): string | null {
    if (viewed) return commitFile ? commitFileKey(viewed.sha, commitFile.path) : null;
    return changeKey ?? unchanged;
}
