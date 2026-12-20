import { IconListTree } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import { CopyIcon } from '@/shared/ui/CopyIcon';
import {
    type CopyState,
    copyLabel,
    useCopyToClipboard,
} from '@/shared/ui/hooks/use-copy-to-clipboard';
import type { FileChange } from '../../domain/project-folder.types';
import { LineCounts } from '../LineCounts';
import type { ViewSwitch } from './view-options';

const ICON_BUTTON = 'btn-icon h-[26px] w-[26px]';

/**
 * The file open in the panel, in the panel's header: its path, a word on it (a change's area, or
 * that it did not change) and its counts, the way it shows (a diff's view, or its code and
 * preview), the way to it in the tree, and a copy: of the diff when there is one, else of the
 * path. Copy is an icon, as everywhere: its tooltip says what it copies, and it turns into a check
 * for a moment once done.
 * A file too large to color says so, quietly.
 */
export function FileHeader({
    path,
    origPath = null,
    badge = null,
    counts = null,
    view = null,
    showInTree = null,
    copyDiff = null,
    uncolored = false,
}: {
    path: string;
    /** The path before a rename. */
    origPath?: string | null;
    /** A change's area ("Not staged", "New file", "Staged"), or "Unchanged" in a repository. */
    badge?: string | null;
    counts?: Pick<FileChange, 'additions' | 'deletions' | 'binary'> | null;
    /** The way the file shows, and its switch: a diff's view, or code and preview. */
    view?: ViewSwitch | null;
    /** Shows the file in the tree, from the list; null where there is no way to it. */
    showInTree?: (() => void) | null;
    /** The copy of the diff, null while it has no hunks; without it, the path copies. */
    copyDiff?: { copied: CopyState; onCopy: (() => void) | null } | null;
    /** Too large to color (see `PaneHeader`). */
    uncolored?: boolean;
}) {
    const pathCopy = useCopyToClipboard();
    const i18n = useTranslation();
    const { t } = i18n;
    const copy = copyDiff
        ? {
              ...copyDiff,
              title: copyLabel(copyDiff.copied, t('fileHeader.copyDiff'), i18n),
          }
        : {
              copied: pathCopy.copied,
              onCopy: () => void pathCopy.copy('path', path),
              title: copyLabel(pathCopy.copied, t('fileHeader.copyPath'), i18n),
          };

    return (
        <>
            <FileTitle
                path={path}
                origPath={origPath}
                badge={badge}
                counts={counts}
                uncolored={uncolored}
            />
            {view ? <ViewSegments view={view} /> : null}
            {showInTree ? (
                <button
                    type="button"
                    className={ICON_BUTTON}
                    title={t('fileHeader.showInTree')}
                    aria-label={t('fileHeader.showInTree')}
                    onClick={showInTree}
                >
                    <IconListTree size={14} />
                </button>
            ) : null}
            <button
                type="button"
                className={ICON_BUTTON}
                disabled={copy.onCopy === null}
                title={copy.title}
                aria-label={copy.title}
                onClick={copy.onCopy ?? undefined}
            >
                <CopyIcon copied={copy.copied} />
            </button>
        </>
    );
}

/** The file's path, and what the panel says of it nowhere else (see `FileHeader`). */
function FileTitle({
    path,
    origPath,
    badge,
    counts,
    uncolored,
}: {
    path: string;
    origPath: string | null;
    badge: string | null;
    counts: Pick<FileChange, 'additions' | 'deletions' | 'binary'> | null;
    uncolored: boolean;
}) {
    const { t } = useTranslation();
    const shown = origPath ? `${origPath} → ${path}` : path;
    return (
        <span className="flex min-w-0 flex-1 items-center gap-2 font-mono text-xs font-semibold text-ui-text-secondary">
            <span className="min-w-0 truncate" title={shown}>
                {shown}
            </span>
            {badge ? (
                <span className="shrink-0 rounded-[5px] bg-ui-surface-hover px-1.5 py-px font-sans text-[11px] font-medium text-ui-text-muted">
                    {badge}
                </span>
            ) : null}
            {counts ? (
                <span className="shrink-0 text-[11.5px] font-normal">
                    <LineCounts
                        additions={counts.additions}
                        deletions={counts.deletions}
                        binary={counts.binary}
                    />
                </span>
            ) : null}
            {uncolored ? (
                <span
                    className="shrink-0 font-sans text-[11px] font-normal text-ui-text-muted"
                    title={t('fileHeader.uncoloredTitle')}
                >
                    {t('fileHeader.uncolored')}
                </span>
            ) : null}
        </span>
    );
}

/** The way the file shows, as segments: plain buttons, so Base UI stays out of the first paint. */
function ViewSegments({ view }: { view: ViewSwitch }) {
    const { t } = useTranslation();
    return (
        <fieldset className="seg" aria-label={t('fileHeader.view')}>
            {view.options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    className="seg-item py-0.5 font-semibold"
                    title={t(option.title)}
                    aria-pressed={option.value === view.value}
                    data-checked={option.value === view.value ? '' : undefined}
                    onClick={() => {
                        if (option.value !== view.value) view.onChange(option.value);
                    }}
                >
                    {t(option.label)}
                </button>
            ))}
        </fieldset>
    );
}
