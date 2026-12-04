import { type Icon, IconFolder, IconGitCompare } from '@tabler/icons-react';
import { type MessageKey, useTranslation } from '@/shared/i18n';
import { CopyIcon } from '@/shared/ui/CopyIcon';
import {
    type CopyState,
    copyLabel,
    useCopyToClipboard,
} from '@/shared/ui/hooks/use-copy-to-clipboard';
import type { FileChange } from '../../domain/project-folder.types';
import { LineCounts } from '../LineCounts';
import type { ViewSwitch } from './view-options';

/** The way to the other panel, with the same file. */
const SHOW_IN: Record<'files' | 'changes', { label: MessageKey; title: MessageKey; Icon: Icon }> = {
    files: {
        label: 'fileHeader.showInFiles',
        title: 'fileHeader.showInFilesTitle',
        Icon: IconFolder,
    },
    changes: {
        label: 'fileHeader.showInChanges',
        title: 'fileHeader.showInChangesTitle',
        Icon: IconGitCompare,
    },
};

const ICON_BUTTON = 'btn-icon h-[26px] w-[26px]';

/**
 * The file open in a panel, in the panel's header: its path, what the panel shows nowhere else
 * about it (in Changes, that it did not change: its list already has a change's area and counts;
 * in Files, its area and counts), the way it shows (a diff's view, or its code and preview), the
 * way to the other panel, and a copy: of the diff when there is one, else of the path. Copy is an
 * icon, as everywhere: its tooltip says what it copies, and it turns into a check for a moment
 * once done.
 * A file too large to color says so, quietly.
 */
export function FileHeader({
    path,
    origPath = null,
    badge = null,
    counts = null,
    view = null,
    showIn = null,
    copyDiff = null,
    uncolored = false,
}: {
    path: string;
    /** The path before a rename. */
    origPath?: string | null;
    /** "Unchanged" in Changes; in Files, "Staged", "Not staged" or "New file". */
    badge?: { label: string; title?: string } | null;
    counts?: Pick<FileChange, 'additions' | 'deletions' | 'binary'> | null;
    /** The way the file shows, and its switch: a diff's view, or code and preview. */
    view?: ViewSwitch | null;
    showIn?: { panel: keyof typeof SHOW_IN; onShow: () => void } | null;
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
    const other = showIn ? SHOW_IN[showIn.panel] : null;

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
            {showIn && other ? (
                <button
                    type="button"
                    className={ICON_BUTTON}
                    title={t(other.title)}
                    aria-label={t(other.label)}
                    onClick={showIn.onShow}
                >
                    <other.Icon size={14} />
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
    badge: { label: string; title?: string } | null;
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
                <span
                    className="shrink-0 rounded-[5px] bg-ui-surface-hover px-1.5 py-px font-sans text-[11px] font-medium text-ui-text-muted"
                    title={badge.title}
                >
                    {badge.label}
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
