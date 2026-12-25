import { IconX } from '@tabler/icons-react';
import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { errorMessage } from '@/shared/errors/app-error';
import { useTranslation } from '@/shared/i18n';
import { withKeys } from '@/shared/platform/keys';
import { relativeTime } from '@/shared/time/relative-time';
import { commitDate, shortSha } from '../../../domain/history/commits';
import type { Commit, CommitFiles, FileChange } from '../../../domain/project-folder.types';
import { useVirtualRows } from '../../lists/use-virtual-rows';
import { VirtualItems } from '../../lists/VirtualItems';
import { FILE_ROW_HEIGHT, FileRow } from './FileRow';

const LIST_PADDING = 8;

function Note({ danger = false, children }: { danger?: boolean; children: ReactNode }) {
    return (
        <p className={`px-4 py-1.5 text-xs ${danger ? 'text-ui-danger' : 'text-ui-text-muted'}`}>
            {children}
        </p>
    );
}

/**
 * The files of a commit, in the place of the working tree's and on a tinted background, so it is
 * clear at a glance that they are not the current changes. On top, the commit as a card, whose ×
 * goes back to the working tree, as `Esc` does.
 */
export function CommitFileList({
    commit,
    files,
    selectedPath,
    onSelect,
    onBack,
}: {
    commit: Commit;
    files: UseQueryResult<CommitFiles | null>;
    selectedPath: string | null;
    onSelect: (file: FileChange) => void;
    onBack: () => void;
}) {
    const i18n = useTranslation();
    const list = files.data?.files ?? [];
    const { scrollRef, virtualizer } = useVirtualRows<HTMLElement>({
        count: list.length,
        size: () => FILE_ROW_HEIGHT,
        padding: LIST_PADDING,
        selected: {
            key: selectedPath,
            index: list.findIndex((file) => file.path === selectedPath),
        },
    });

    return (
        // on the tint, the open file takes a deeper shade than its usual one
        <div className="flex h-full flex-col bg-ui-accent-tint [&_[aria-current]]:bg-ui-accent-soft-hover">
            <CommitCard commit={commit} onBack={onBack} />
            <nav
                ref={scrollRef}
                aria-label={i18n.t('commit.files', { sha: shortSha(commit.sha) })}
                className="min-h-0 flex-1 overflow-y-auto"
            >
                {files.isPending ? <Note>{i18n.t('common.loading')}</Note> : null}
                {files.isError ? <Note danger>{errorMessage(files.error, i18n)}</Note> : null}
                {files.isSuccess && list.length === 0 ? (
                    <Note>{i18n.t('commit.noFiles')}</Note>
                ) : null}
                <VirtualItems virtualizer={virtualizer}>
                    {(index) => {
                        const file = list[index];
                        return file ? (
                            <FileRow
                                file={file}
                                selected={file.path === selectedPath}
                                onSelect={() => onSelect(file)}
                            />
                        ) : null;
                    }}
                </VirtualItems>
                {files.data?.truncated ? (
                    <Note>
                        {i18n.t('commit.truncated', {
                            count: list.length.toLocaleString(i18n.formatTag),
                        })}
                    </Note>
                ) : null}
            </nav>
        </div>
    );
}

/** The commit viewed, as a card: its hash, author, age and subject, and a × back. */
function CommitCard({ commit, onBack }: { commit: Commit; onBack: () => void }) {
    const i18n = useTranslation();
    // the commit's age is reckoned from when it was opened
    const [openedAt] = useState(() => Date.now() / 1000);
    return (
        <div className="flex shrink-0 items-start gap-2 border-b border-ui-border py-2 pr-2 pl-4">
            <div className="min-w-0 flex-1">
                <p
                    className="flex items-center gap-2.5 text-[11px] text-ui-text-muted"
                    title={commitDate(commit, i18n)}
                >
                    <span className="shrink-0 font-mono text-ui-accent-text">
                        {shortSha(commit.sha)}
                    </span>
                    <span className="min-w-0 truncate">{commit.author}</span>
                    <span className="shrink-0 font-mono tabular-nums">
                        {relativeTime(commit.time, openedAt, i18n)}
                    </span>
                </p>
                <p
                    className="mt-0.5 line-clamp-2 text-[13px] font-medium text-ui-text-secondary"
                    title={commit.subject}
                >
                    {commit.subject}
                </p>
            </div>
            <button
                type="button"
                className="btn-icon h-6 w-6"
                title={withKeys(i18n.t('commit.back'), 'Escape')}
                aria-label={i18n.t('commit.back')}
                onClick={onBack}
            >
                <IconX size={14} />
            </button>
        </div>
    );
}
