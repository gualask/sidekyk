import type { ReactNode, RefObject } from 'react';
import { SidebarSplitter } from '@/shared/ui/SidebarSplitter';
import { useSidebarWidth } from '@/shared/ui/sidebar-width';
import { ZOOM_NAMES } from '@/shared/ui/zoom-transition';
import { HEAD_ROW } from '../head-row';
import { FILES_SIDEBAR, FILES_SIDEBAR_WIDTH } from './sidebar-layout';

/**
 * The panel's sidebar, the panel's whole height at the width dragged (one for every view): its
 * head (the views' switch, the view's buttons), the files of the view, and below them the recent
 * commits when they are kept there; its edge fits what the view shows (`fitting`). The zoom turns
 * the projects' column into it.
 */
export function FilesSidebar({
    box,
    views,
    actions,
    fitting,
    what,
    commits,
    children,
}: {
    /** The sidebar's element, which its edge measures. */
    box: RefObject<HTMLElement | null>;
    /** The switch among the views, which names the sidebar. */
    views: ReactNode;
    /** The view's buttons, at the head's end. */
    actions: ReactNode;
    fitting: (box: HTMLElement) => number;
    /** What the edge's double click fits, for its tooltip: the tree, or a list. */
    what: 'tree' | 'list';
    /** The recent commits, at the bottom of the sidebar; null when they are under the panel. */
    commits: ReactNode;
    children: ReactNode;
}) {
    const width = useSidebarWidth(FILES_SIDEBAR, FILES_SIDEBAR_WIDTH);
    return (
        <>
            <aside
                ref={box}
                className="flex shrink-0 flex-col border-r border-ui-border bg-ui-surface"
                style={{ ...width.style, viewTransitionName: ZOOM_NAMES.side }}
            >
                <div className={`${HEAD_ROW} gap-1.5 pr-2 pl-2.5`}>
                    <div className="mr-auto min-w-0">{views}</div>
                    {actions}
                </div>
                <div className="min-h-0 flex-1">{children}</div>
                {commits}
            </aside>
            <SidebarSplitter width={width} box={box} fitting={fitting} what={what} />
        </>
    );
}
