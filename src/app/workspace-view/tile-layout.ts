import { FILES_SIDEBAR, FILES_SIDEBAR_WIDTH, filesPanel } from '@/modules/project-folder';
import type { PanelDefinition } from '@/shared/panels/panel';

/** The room between tiles, in pixels, where the splitter of the side column sits. */
export const TILE_GAP = 8;

/** What the main tile keeps of the width, the side column giving way first. */
export const MAIN_TILE_MIN_WIDTH = 560;

/** The side column's own width among the sidebar widths, while Files is not in it. */
const COLUMN_SIDEBAR = 'column';

/** The side column's width, as `sideWidth` names it. */
export interface SideWidth {
    sidebar: string;
    initial: number;
}

/**
 * The side column's width, from the panels in it: while Files is (a folder without git), the
 * Files sidebar's, one setting with Files full screen, as the column shows what that sidebar
 * shows; else its own, so that Files' sidebar in the main tile never resizes Notes beside it.
 */
export function sideWidth(panels: readonly PanelDefinition[]): SideWidth {
    const sidebar = panels.includes(filesPanel) ? FILES_SIDEBAR : COLUMN_SIDEBAR;
    return { sidebar, initial: FILES_SIDEBAR_WIDTH.initial };
}

/** The side column's least width: the widest least width of the tiles in it. */
export function sideMinWidth(panels: readonly PanelDefinition[]): number {
    return Math.max(0, ...panels.map((panel) => panel.tileMinWidth ?? 0));
}
