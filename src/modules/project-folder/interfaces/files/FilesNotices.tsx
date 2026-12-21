import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from '@/shared/i18n';
import type { ProjectFolder } from '@/shared/projects/project-info';
import { projectErrorMessage } from '../../domain/project-error';
import type { RepositorySnapshot } from '../../domain/project-folder.types';

/** What the panel says over its sidebar and viewer: a read that failed, a list cut short. */
export function SnapshotNotices({
    snapshot,
    folder,
    viewed,
}: {
    snapshot: UseQueryResult<RepositorySnapshot>;
    folder: ProjectFolder;
    /** A commit is viewed: its files make room for the working tree's. */
    viewed: boolean;
}) {
    const i18n = useTranslation();
    return (
        <>
            {snapshot.isError ? (
                <div className="border-b border-ui-border bg-ui-danger-soft px-4 py-2 text-sm text-ui-danger-soft-text">
                    {projectErrorMessage(snapshot.error, folder, i18n)}
                </div>
            ) : null}
            {/* about the working tree: not shown while its files make room for a commit's */}
            {snapshot.data?.summary.truncated && !viewed ? (
                <div className="border-b border-ui-border bg-ui-warning-soft px-4 py-2 text-sm text-ui-warning-soft-text">
                    {i18n.t('changes.tooMany', {
                        count: snapshot.data.summary.totals.files.toLocaleString(i18n.formatTag),
                    })}
                </div>
            ) : null}
        </>
    );
}

/** Across the panel, above the files, while their read was cut: too many to list. */
export function TooManyFiles() {
    const i18n = useTranslation();
    return (
        <div className="border-b border-ui-border bg-ui-warning-soft px-3 py-2 text-sm text-ui-warning-soft-text">
            {i18n.t('files.tooMany')}
        </div>
    );
}
