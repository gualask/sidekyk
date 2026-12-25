import { type RefObject, useMemo } from 'react';
import { useTranslation } from '@/shared/i18n';
import { type CopyState, useCopyToClipboard } from '@/shared/ui/hooks/use-copy-to-clipboard';
import type { FileFinder } from '../../../application/find';
import { useProjectFolderSettings } from '../../../application/project-folder-settings';
import { type CopySource, fileText } from '../../../domain/diff/copied';
import type { DiffHunk } from '../../../domain/diff/diff-parser';
import { type DiffRow, numberNow } from '../../../domain/diff/diff-rows';
import { type DiffLayout, FIND_BAR_SPACE, rowAt } from '../diff/diff-layout';
import type { HunkReader } from '../diff/diff-list/use-hunk-reader';

/** What a pane gives the viewer's header (`HeaderSlot`). */
export interface PaneHeader {
    /** The copy of the whole diff, hunk by hunk; null while there are no hunks to copy. */
    copyFile: (() => void) | null;
    fileCopied: CopyState;
    /** The hunk being read, for the diff's other view to open on. */
    currentHunk: () => number;
    /** The file is too large to color: shown in the text's color alone. */
    uncolored: boolean;
    /** The line of the file at the top of the viewer, for its preview to open on. */
    topLine: () => number | null;
}

/** What a pane gives the viewer's header, from its rows and where they are scrolled to. */
export function usePaneHeader({
    source,
    rows,
    hunks,
    layout,
    scrollElement,
    reader,
    uncolored,
    findBar,
}: {
    source: CopySource;
    rows: readonly DiffRow[];
    hunks: readonly DiffHunk[];
    layout: DiffLayout;
    scrollElement: HTMLDivElement | null;
    reader: RefObject<HunkReader | null>;
    uncolored: boolean;
    /** The find bar, over the rows while it shows. */
    findBar: FileFinder['bar'];
}): PaneHeader {
    const { copyTemplate } = useProjectFolderSettings();
    const { copied, copy } = useCopyToClipboard();
    const i18n = useTranslation();
    return useMemo<PaneHeader>(
        () => ({
            copyFile:
                hunks.length > 0
                    ? () => void copy('file', fileText(copyTemplate, source, hunks, i18n))
                    : null,
            fileCopied: copied?.id === 'file' ? copied : null,
            currentHunk: () => reader.current?.current() ?? 0,
            uncolored,
            topLine: () => {
                if (!scrollElement) return null;
                // the rows start below the find bar's room, when it shows
                const room = findBar ? FIND_BAR_SPACE : 0;
                const index = rowAt(layout, Math.max(0, scrollElement.scrollTop - room));
                return numberNow(rows[index]);
            },
        }),
        [
            hunks,
            copy,
            copyTemplate,
            source,
            copied,
            uncolored,
            i18n,
            scrollElement,
            layout,
            rows,
            findBar,
            reader,
        ],
    );
}
