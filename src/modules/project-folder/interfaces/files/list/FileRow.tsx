import { splitPath } from '@/shared/projects/file-path';
import type { FileChange } from '../../../domain/project-folder.types';
import { LineCounts } from '../../LineCounts';
import { KindBadge } from './KindBadge';
import { FILE_PARTS } from './list-layout';

/** A file row's height, which the virtualized lists lay their rows out with. */
export const FILE_ROW_HEIGHT = 32;

/**
 * One file in a list: its change, its name and folder, its line counts. Its parts are marked for
 * `fittingRowsWidth`, which reads their room and fonts.
 */
export function FileRow({
    file,
    selected,
    onSelect,
}: {
    file: FileChange;
    selected: boolean;
    onSelect: () => void;
}) {
    const { name, dir } = splitPath(file.path);
    return (
        <button
            type="button"
            aria-current={selected ? 'true' : undefined}
            title={file.origPath ? `${file.origPath} → ${file.path}` : file.path}
            onClick={onSelect}
            className={`flex h-full w-full items-center gap-2 px-4 text-left text-sm transition-colors ${
                selected ? 'bg-ui-accent-soft text-ui-accent-on-soft' : 'hover:bg-ui-surface-hover'
            }`}
        >
            <KindBadge kind={file.kind} />
            <span {...{ [FILE_PARTS.text]: '' }} className="min-w-0 flex-1 truncate">
                <span {...{ [FILE_PARTS.name]: '' }} className="font-medium">
                    {name}
                </span>
                {/* there with no folder too, for its font to be read */}
                <span
                    {...{ [FILE_PARTS.dir]: '' }}
                    className="ml-1.5 text-xs text-ui-text-muted empty:hidden"
                >
                    {dir}
                </span>
            </span>
            <span {...{ [FILE_PARTS.counts]: '' }} className="shrink-0 text-[11px]">
                <LineCounts
                    additions={file.additions}
                    deletions={file.deletions}
                    binary={file.binary}
                />
            </span>
        </button>
    );
}
