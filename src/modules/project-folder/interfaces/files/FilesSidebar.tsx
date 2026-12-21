import type { ReactNode, RefObject } from 'react';
import { SidebarSplitter } from '@/shared/ui/SidebarSplitter';
import { useSidebarWidth } from '@/shared/ui/sidebar-width';
import { ZOOM_NAMES } from '@/shared/ui/zoom-transition';
import { FILES_SIDEBAR, FILES_SIDEBAR_WIDTH } from './sidebar-layout';

/**
 * The panel's sidebar, at the width dragged (one for every view): its head (the view's title and
 * buttons), the files of the view, and below them the recent commits when they are kept there;
 * its edge fits what the view shows (`fitting`). The zoom turns the projects' column into it.
 */
export function FilesSidebar({
    box,
    title,
    actions,
    fitting,
    what,
    commits,
    children,
}: {
    /** The sidebar's element, which its edge measures. */
    box: RefObject<HTMLElement | null>;
    title: string;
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
                <div className="flex h-[38px] shrink-0 items-center gap-1.5 pr-2 pl-4">
                    <h2 className="mr-auto truncate text-[11.5px] font-semibold tracking-wide text-ui-text-muted uppercase">
                        {title}
                    </h2>
                    {actions}
                </div>
                <div className="min-h-0 flex-1">{children}</div>
                {commits}
            </aside>
            <SidebarSplitter width={width} box={box} fitting={fitting} what={what} />
        </>
    );
}
