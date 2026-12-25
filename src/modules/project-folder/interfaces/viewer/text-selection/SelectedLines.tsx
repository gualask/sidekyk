import { IconCursorText } from '@tabler/icons-react';
import { use } from 'react';
import { useTranslation } from '@/shared/i18n';
import { ViewerBox } from '../viewer-box';
import { useSelectedLines } from './use-selected-lines';

/** The lines selected in the viewer, while some are: an icon and the count, words in the tooltip. */
export function SelectedLines() {
    const i18n = useTranslation();
    const lines = useSelectedLines(use(ViewerBox));
    if (lines === 0) return null;
    const count = lines.toLocaleString(i18n.formatTag);
    const title = i18n.tp('fileHeader.selectedLines', lines, { count });
    return (
        <span className="flex shrink-0 items-center gap-1 text-xs text-ui-text-muted" title={title}>
            <IconCursorText size={13} aria-hidden />
            <span aria-hidden>{count}</span>
            <span className="sr-only">{title}</span>
        </span>
    );
}
