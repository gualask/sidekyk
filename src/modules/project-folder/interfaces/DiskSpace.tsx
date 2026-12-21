import { IconAlertTriangle, IconDatabase, IconLoader2 } from '@tabler/icons-react';
import { errorMessage } from '@/shared/errors/app-error';
import { fileSize } from '@/shared/format/file-size';
import { type Translator, useTranslation } from '@/shared/i18n';
import type { ProjectFolder } from '@/shared/projects/project-info';
import { type FolderSizeRead, useFolderSize } from '../application/queries/folder-size';

/**
 * The room the folder on screen takes on disk, among its facts in the top bar, muted: summed as it
 * first shows, again on a click, a spinner while it runs; a warning when the sum is partial, the
 * details in the tooltip.
 */
export function DiskSpace({ folder }: { folder: ProjectFolder }) {
    const read = useFolderSize(folder.id);
    const i18n = useTranslation();
    const { size } = read;
    const partial = size?.cut === 'timeLimit' || size?.cut === 'folderLimit';
    return (
        <button
            type="button"
            className="-mx-1 flex shrink-0 items-center gap-1 rounded-md px-1 py-0.5 text-xs whitespace-nowrap text-ui-text-muted transition-colors hover:bg-ui-surface-hover hover:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-accent"
            title={sizeTip(read, i18n)}
            onClick={read.sum}
        >
            {read.summing ? (
                <IconLoader2 size={13} className="animate-spin motion-reduce:animate-none" />
            ) : (
                <IconDatabase size={13} />
            )}
            {size ? fileSize(size.bytes, i18n.formatTag) : read.error ? '–' : '…'}
            {partial ? <IconAlertTriangle size={13} className="text-ui-warning" /> : null}
        </button>
    );
}

/** What the tooltip says: the size, how it was read, why it is partial, what a click does. */
function sizeTip({ size, error }: FolderSizeRead, i18n: Translator): string {
    const { t, tp, formatTag } = i18n;
    if (error) return errorMessage(error, i18n);
    if (!size) return t('diskSpace.summing');
    const took = duration(size.millis, formatTag);
    return [
        t('diskSpace.total', { size: fileSize(size.bytes, formatTag) }),
        tp('diskSpace.read', size.folders, {
            count: size.folders.toLocaleString(formatTag),
            duration: took,
        }),
        size.cut === 'timeLimit' ? t('diskSpace.timeLimit', { duration: took }) : null,
        size.cut === 'folderLimit'
            ? t('diskSpace.folderLimit', { count: size.folders.toLocaleString(formatTag) })
            : null,
        size.unreadable > 0
            ? tp('diskSpace.unreadable', size.unreadable, {
                  count: size.unreadable.toLocaleString(formatTag),
              })
            : null,
        t('diskSpace.rules'),
        t('diskSpace.again'),
    ]
        .filter((line) => line !== null)
        .join('\n');
}

/** How long a walk took: in milliseconds under a second, else in seconds. */
function duration(millis: number, locale: string): string {
    const seconds = millis >= 1000;
    return new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: seconds ? 'second' : 'millisecond',
        unitDisplay: 'short',
        maximumFractionDigits: 1,
    }).format(seconds ? millis / 1000 : millis);
}
