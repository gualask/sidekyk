import {
    type Icon,
    IconClock,
    IconCopyMinus,
    IconFilter,
    IconList,
    IconListTree,
} from '@tabler/icons-react';
import { type MessageKey, useTranslation } from '@/shared/i18n';

/**
 * How Files lists the folder's files: a repository's as a list or a tree, any other's as a tree or
 * by their last change.
 */
export type FilesView = 'list' | 'tree' | 'recent';

const VIEWS: Readonly<Record<FilesView, { label: MessageKey; Icon: Icon }>> = {
    list: { label: 'files.view.list', Icon: IconList },
    tree: { label: 'files.view.tree', Icon: IconListTree },
    recent: { label: 'files.view.recent', Icon: IconClock },
};

const ICON_BUTTON = 'btn-icon h-[26px] w-[26px]';

/**
 * The sidebar's buttons: the views to switch among (a repository's list and tree, any other
 * folder's tree and Recent), in a repository's tree the filter to its changes, and in the tree VS
 * Code's "Collapse Folders in Explorer": the file shown is revealed again once another is picked.
 * None while a commit is open, its files in place of the view.
 */
export function FilesActions({
    views,
    view,
    onView,
    onlyChanged,
    onOnlyChanged,
    canCollapse,
    onCollapse,
}: {
    /** The views to switch among; none while a commit is open. */
    views: readonly FilesView[];
    view: FilesView;
    onView: (view: FilesView) => void;
    /** The filter's state, null where it has none: outside a repository's tree. */
    onlyChanged: boolean | null;
    onOnlyChanged: (on: boolean) => void;
    /** Null where the view has nothing to collapse: outside the tree. */
    canCollapse: boolean | null;
    onCollapse: () => void;
}) {
    const { t } = useTranslation();
    return (
        <>
            {views.length > 1 ? (
                <fieldset className="seg" aria-label={t('fileHeader.view')}>
                    {views.map((option) => {
                        const { label, Icon } = VIEWS[option];
                        return (
                            <button
                                key={option}
                                type="button"
                                className="seg-item flex items-center px-1.5 py-[3px]"
                                title={t(label)}
                                aria-label={t(label)}
                                aria-pressed={option === view}
                                data-checked={option === view ? '' : undefined}
                                onClick={() => {
                                    if (option !== view) onView(option);
                                }}
                            >
                                <Icon size={14} />
                            </button>
                        );
                    })}
                </fieldset>
            ) : null}
            {onlyChanged === null ? null : (
                <button
                    type="button"
                    className={`${ICON_BUTTON} ${onlyChanged ? 'bg-ui-accent-soft text-ui-accent-on-soft hover:bg-ui-accent-soft hover:text-ui-accent-on-soft' : ''}`}
                    title={t(onlyChanged ? 'files.allFiles' : 'files.onlyChanged')}
                    aria-label={t('files.filter')}
                    aria-pressed={onlyChanged}
                    onClick={() => onOnlyChanged(!onlyChanged)}
                >
                    <IconFilter size={14} />
                </button>
            )}
            {canCollapse === null ? null : (
                <button
                    type="button"
                    className={ICON_BUTTON}
                    title={t('files.collapse')}
                    aria-label={t('files.collapse')}
                    disabled={!canCollapse}
                    onClick={onCollapse}
                >
                    <IconCopyMinus size={14} />
                </button>
            )}
        </>
    );
}
