import { type ClipboardEvent, type RefObject, useState } from 'react';
import { type Translator, useTranslation } from '@/shared/i18n';
import { useCopyToClipboard } from '@/shared/ui/hooks/use-copy-to-clipboard';
import { useProjectFolderSettings } from '../../../../application/project-folder-settings';
import {
    type Copied,
    type CopySource,
    copiedLabel,
    copiedText,
    hunkCopied,
    lineCopied,
    selectionCopied,
} from '../../../../domain/diff/copied';
import type { DiffHunk } from '../../../../domain/diff/diff-parser';
import type { DiffRow } from '../../../../domain/diff/diff-rows';
import {
    selectedSpan,
    selectedText,
    type TextSelection,
} from '../../../../domain/diff/text-selection';
import { selectedRows } from '../../text-selection/selected-rows';
import type { DiffLayout, Span } from '../diff-layout';
import { type Target, targetSpan } from '../diff-target';
import { useDiffPointer } from '../use-diff-pointer';

/** A copy's confirmation: its rows, what it says, and how far the list runs right of the screen. */
export type Flash = Span & { label: string; right: number; key: number };

/**
 * The copies of a diff's rows, through the user's template: a line or a hunk with a click
 * (`copyTarget`), text selected with the mouse, exactly, when the button comes up. What was
 * copied flashes and says what it was (`flash`), in the part of the list on screen; a new key
 * each time replays both. `hovered` is what a click would copy, under the pointer.
 * `copySelection` answers the system's own copy (`⌘C`) with the text selected, alone.
 */
export function useRowCopy({
    listRef,
    scrollElement,
    source,
    rows,
    hunks,
    layout,
}: {
    listRef: RefObject<HTMLDivElement | null>;
    scrollElement: HTMLDivElement;
    source: CopySource;
    rows: readonly DiffRow[];
    hunks: readonly DiffHunk[];
    layout: DiffLayout;
}) {
    const { copyTemplate } = useProjectFolderSettings();
    const { copied, copy } = useCopyToClipboard();
    const i18n = useTranslation();
    const [flash, setFlash] = useState<Flash | null>(null);
    const copyRows = (copiedValue: Copied, span: Span, label: string) => {
        const right = rightOfScreen(listRef.current, scrollElement);
        setFlash((current) => ({ ...span, label, right, key: (current?.key ?? 0) + 1 }));
        void copy('diff', copiedText(copyTemplate, copiedValue));
    };
    const copyTarget = (target: Target) => {
        const span = targetSpan(layout, target);
        const copiedValue = targetCopied(source, rows, hunks, target, i18n);
        if (span && copiedValue) copyRows(copiedValue, span, copiedLabel(copiedValue, i18n));
    };
    const copySelected = (selection: TextSelection) => {
        const copiedValue = selectionCopied(source, rows, selection, i18n);
        const label = i18n.t('copy.copiedSelection');
        if (copiedValue.text) copyRows(copiedValue, selectedSpan(selection), label);
    };
    const hovered = useDiffPointer(listRef, rows, { click: copyTarget, select: copySelected });
    const copySelection = (event: ClipboardEvent) => {
        const selection = selectedRows(listRef.current);
        if (!selection) return;
        event.clipboardData.setData('text/plain', selectedText(rows, selection));
        event.preventDefault();
    };
    return { copied, flash, copyTarget, hovered, copySelection };
}

/** What a click on a target copies: its hunk, or its line; null for neither. */
function targetCopied(
    source: CopySource,
    rows: readonly DiffRow[],
    hunks: readonly DiffHunk[],
    target: Target,
    i18n: Translator,
): Copied | null {
    const hunk = target.kind === 'hunk' ? hunks[target.hunk] : undefined;
    if (hunk) return hunkCopied(source, hunk, i18n);
    const row = target.kind === 'line' ? rows[target.row] : undefined;
    return row?.kind === 'line' ? lineCopied(source, row.line, i18n) : null;
}

/** How far the list runs right of the screen. */
function rightOfScreen(list: HTMLElement | null, { scrollLeft, clientWidth }: HTMLElement): number {
    return Math.max(0, (list?.offsetWidth ?? 0) - scrollLeft - clientWidth);
}
