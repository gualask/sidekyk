import type { PanelSummaryProps } from '@/shared/panels/panel';
import { FolderPath } from '@/shared/projects/FolderPath';
import { ChangesSummary } from './ChangesSummary';

/**
 * What Files tells about a project on its row at all projects: a repository's changes, or those of
 * a project of several folders (`ChangesSummary`); else the folder under its name.
 */
export function FilesSummary(props: PanelSummaryProps) {
    const { project, folder, part, repository } = props;
    if (repository || project.folders.length > 1) return <ChangesSummary {...props} />;
    if (part !== 'lead' || !folder) return null;
    return <FolderPath path={folder.root} />;
}
