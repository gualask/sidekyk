import type { FileView } from '@/shared/git/file-view';
import { useTranslation } from '@/shared/i18n';
import type { FileFinder } from '../../application/find';
import { FileHeader } from '../viewer/FileHeader';
import { TextFileView } from '../viewer/text/TextFileView';
import { type MarkedLines, openingLine } from './marked-lines';

/**
 * A file without a change, as its text: a repository's says it did not change, any other folder's
 * files have no changes to tell.
 */
export function UnchangedFileView({
    folderId,
    path,
    repository,
    header,
    finder,
    view,
    onView,
    anchor,
    lines,
    openFile,
    showInTree,
}: {
    folderId: string;
    path: string;
    repository: boolean;
    /** The panel's header, where the open file goes (see `PanelProps`). */
    header: HTMLElement | null;
    finder: FileFinder;
    /** How a file with a preview shows, for the panel's files while it is open. */
    view: FileView;
    onView: (view: FileView) => void;
    /** An element of the file for its preview to open on: a link's. */
    anchor: string | null;
    /** The lines a note names, marked and opened on. */
    lines: MarkedLines;
    openFile: (path: string, anchor: string | null) => void;
    /** Shows the file in the tree, from the list; null elsewhere. */
    showInTree: (() => void) | null;
}) {
    const i18n = useTranslation();
    return (
        <TextFileView
            // asked again for a note's lines, it opens on them again
            key={`${path}:${lines.asked}`}
            folderId={folderId}
            path={path}
            header={header}
            finder={finder}
            view={view}
            onView={onView}
            anchor={anchor}
            openOnLine={openingLine(lines.marked)}
            marked={lines.marked}
            openFile={openFile}
            renderHeader={({ uncolored, view: shown }) => (
                <FileHeader
                    path={path}
                    uncolored={uncolored}
                    badge={repository ? i18n.t('changes.unchanged') : null}
                    view={shown}
                    showInTree={showInTree}
                />
            )}
        />
    );
}
