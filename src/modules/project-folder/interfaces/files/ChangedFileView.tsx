import { useTranslation } from '@/shared/i18n';
import type { useFileFind } from '../../application/find';
import type { SnapshotRead } from '../../application/queries/formatting-check';
import { CHANGE_AREA_LABEL } from '../../domain/change-area';
import { changeSides, imageSides } from '../../domain/diff/sides';
import { isImage } from '../../domain/preview/preview';
import type { ChangedFile } from '../../domain/project-folder.types';
import { ChangeDiffView } from '../viewer/diff/DiffView';
import { ImageDiff } from '../viewer/diff/ImageDiff';
import { FileHeader } from '../viewer/FileHeader';
import { PreviewPane } from '../viewer/preview/PreviewPane';
import { type MarkedLines, openingLine } from './marked-lines';
import type { ChangeViews } from './use-change-views';
import type { DiffViewChoice } from './use-diff-view-choice';

/** A changed file of the working tree, shown in the panel, and what its header does. */
interface ChangedFileProps {
    folderId: string;
    file: ChangedFile;
    /** What names the file shown (`shownKeyOf`), which keys its view. */
    shownKey: string | null;
    diffView: DiffViewChoice;
    views: ChangeViews;
    /** The snapshot the file is from. */
    snapshot: SnapshotRead;
    /** The panel's header, where the open file goes (see `PanelProps`). */
    header: HTMLElement | null;
    find: ReturnType<typeof useFileFind>;
    /** Where `n`/`p` go past the last or the first change. */
    onPastEnd: (step: 1 | -1) => void;
    /** The lines a note names, marked and opened on. */
    lines: MarkedLines;
    /** Shows the file in the tree, from the list; null elsewhere. */
    showInTree: (() => void) | null;
    /** Opens a file a link of the preview names, at its anchor. */
    openFile: (path: string, anchor: string | null) => void;
}

/** A changed file of the working tree: as it reads when the header says so, else its diff. */
export function ChangedFileView(props: ChangedFileProps) {
    if (props.views.preview) return <ChangedPreview {...props} />;
    if (isImage(props.file.path)) return <ChangedImage {...props} />;
    return <ChangedDiff {...props} />;
}

/** A changed file as it reads, its header switching back to its diff. */
function ChangedPreview({
    folderId,
    file,
    shownKey,
    views,
    header,
    find,
    showInTree,
    openFile,
}: ChangedFileProps) {
    const i18n = useTranslation();
    return (
        <PreviewPane
            key={`${shownKey}:preview`}
            folderId={folderId}
            path={file.path}
            header={header}
            renderHeader={() => (
                <FileHeader
                    path={file.path}
                    origPath={file.origPath}
                    badge={i18n.t(CHANGE_AREA_LABEL[file.area])}
                    view={
                        isImage(file.path)
                            ? views.imageSwitch
                            : views.diffSwitch(() => 0, file.path)
                    }
                    showInTree={showInTree}
                />
            )}
            openOn={null}
            openFile={openFile}
            onFind={(line) => {
                views.leavePreview();
                find.open(file.path, { query: '', line: line ?? 1 });
            }}
        />
    );
}

/** A changed image, its two sides. */
function ChangedImage({
    folderId,
    file,
    shownKey,
    views,
    header,
    onPastEnd,
    showInTree,
}: ChangedFileProps) {
    const i18n = useTranslation();
    return (
        <ImageDiff
            key={`${shownKey}:image`}
            folderId={folderId}
            sides={imageSides(changeSides(file), file)}
            header={header}
            onPastEnd={onPastEnd}
            renderHeader={() => (
                <FileHeader
                    path={file.path}
                    origPath={file.origPath}
                    badge={i18n.t(CHANGE_AREA_LABEL[file.area])}
                    // a deleted image has nothing to show as it reads
                    view={file.kind === 'deleted' ? null : views.imageSwitch}
                    showInTree={showInTree}
                />
            )}
        />
    );
}

/** A changed file's diff, in the view chosen. */
function ChangedDiff({
    folderId,
    file,
    shownKey,
    diffView,
    views,
    snapshot,
    header,
    find,
    onPastEnd,
    lines,
    showInTree,
}: ChangedFileProps) {
    const i18n = useTranslation();
    return (
        <ChangeDiffView
            // asked again for a note's lines, it opens on them again
            key={`${shownKey}:${diffView.view}:${lines.asked}`}
            folderId={folderId}
            file={file}
            snapshot={snapshot}
            view={diffView.view}
            openOn={diffView.openOn}
            openOnLine={openingLine(lines.marked)}
            marked={lines.marked}
            header={header}
            finder={find.finderFor(file.path)}
            onPastEnd={onPastEnd}
            renderHeader={(pane) => (
                <FileHeader
                    path={file.path}
                    uncolored={pane.uncolored}
                    origPath={file.origPath}
                    badge={i18n.t(CHANGE_AREA_LABEL[file.area])}
                    counts={file}
                    view={views.diffSwitch(
                        pane.currentHunk,
                        // a deleted file has nothing to show as it reads
                        file.kind === 'deleted' ? null : file.path,
                    )}
                    showInTree={showInTree}
                    copyDiff={{ copied: pane.fileCopied, onCopy: pane.copyFile }}
                />
            )}
        />
    );
}
