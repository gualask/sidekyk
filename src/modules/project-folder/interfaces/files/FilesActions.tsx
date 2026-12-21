import { IconCopyMinus, IconFilter } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import { HEAD_BUTTON } from '../head-row';

/**
 * The File view's buttons: in a repository the filter to its changes, and VS Code's "Collapse
 * Folders in Explorer": the file shown is revealed again once another is picked.
 */
export function FilesActions({
    onlyChanged,
    onOnlyChanged,
    canCollapse,
    onCollapse,
}: {
    /** The filter's state, null where it has none: a folder without git. */
    onlyChanged: boolean | null;
    onOnlyChanged: (on: boolean) => void;
    /** Whether a folder is open to collapse. */
    canCollapse: boolean;
    onCollapse: () => void;
}) {
    const { t } = useTranslation();
    return (
        <>
            {onlyChanged === null ? null : (
                <button
                    type="button"
                    className={`${HEAD_BUTTON} ${onlyChanged ? 'bg-ui-accent-soft text-ui-accent-on-soft hover:bg-ui-accent-soft hover:text-ui-accent-on-soft' : ''}`}
                    title={t(onlyChanged ? 'files.allFiles' : 'files.onlyChanged')}
                    aria-label={t('files.filter')}
                    aria-pressed={onlyChanged}
                    onClick={() => onOnlyChanged(!onlyChanged)}
                >
                    <IconFilter size={14} />
                </button>
            )}
            <button
                type="button"
                className={HEAD_BUTTON}
                title={t('files.collapse')}
                aria-label={t('files.collapse')}
                disabled={!canCollapse}
                onClick={onCollapse}
            >
                <IconCopyMinus size={14} />
            </button>
        </>
    );
}
