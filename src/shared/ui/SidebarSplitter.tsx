import type { RefObject } from 'react';
import { type MessageKey, useTranslation } from '@/shared/i18n';
import type { SidebarWidth } from './sidebar-width';

const TITLES: Record<'tree' | 'list' | 'projects', MessageKey> = {
    tree: 'splitter.tree',
    list: 'splitter.list',
    projects: 'splitter.projects',
};

/**
 * The splitter of a sidebar, eight pixels wide over its right edge: a drag resizes the sidebar, a
 * double click fits what it shows and a second one goes back.
 */
export function SidebarSplitter({
    width,
    box,
    fitting,
    what,
}: {
    width: SidebarWidth;
    /** The sidebar, whose width the splitter sets. */
    box: RefObject<HTMLElement | null>;
    /**
     * The width that shows all the sidebar has (`fittedWidth`), measured on the double click; null
     * when there is nothing to fit: the double click goes back to the default width.
     */
    fitting: (box: HTMLElement) => number | null;
    /** What the sidebar shows, for the tooltip. */
    what: keyof typeof TITLES;
}) {
    const { t } = useTranslation();
    return (
        <div
            aria-hidden
            title={t(TITLES[what])}
            className="group relative z-[2] -ml-1 w-2 shrink-0 cursor-col-resize"
            onPointerDown={(event) => {
                if (box.current) width.drag(event, box.current);
            }}
            onDoubleClick={() => {
                if (!box.current) return;
                const fit = fitting(box.current);
                if (fit === null) width.reset();
                else width.fit(fit, box.current);
            }}
        >
            <span className="absolute inset-y-1/4 left-[3px] w-0.5 rounded-sm group-hover:bg-ui-accent" />
        </div>
    );
}
