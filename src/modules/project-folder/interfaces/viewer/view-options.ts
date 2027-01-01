import type { DiffView } from '@/shared/git/diff-view';
import type { FileView } from '@/shared/git/file-view';
import type { MessageKey } from '@/shared/i18n';

/** One of the ways a file shows, in the header's switch. */
export interface ViewOption<V extends string> {
    value: V;
    label: MessageKey;
    title: MessageKey;
}

/** The header's switch among the ways a file shows. */
export interface ViewSwitch<V extends string = string> {
    value: V;
    options: readonly ViewOption<V>[];
    onChange(view: V): void;
}

export const DIFF_VIEWS: readonly ViewOption<DiffView>[] = [
    { value: 'changes', label: 'common.viewChanges', title: 'fileHeader.changesTitle' },
    { value: 'file', label: 'common.viewFile', title: 'fileHeader.fileTitle' },
];

export const PREVIEW_VIEW: ViewOption<'preview'> = {
    value: 'preview',
    label: 'common.viewPreview',
    title: 'fileHeader.previewTitle',
};

/** A changed image's: its two sides, or as it reads; it has no whole file. */
export const IMAGE_VIEWS: readonly ViewOption<'changes' | 'preview'>[] = [
    { value: 'changes', label: 'common.viewChanges', title: 'fileHeader.imageChangesTitle' },
    PREVIEW_VIEW,
];

export const FILE_VIEWS: readonly ViewOption<FileView>[] = [
    { value: 'code', label: 'common.viewCode', title: 'fileHeader.codeTitle' },
    PREVIEW_VIEW,
];
