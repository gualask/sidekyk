import { fittedWidth } from '@/shared/ui/sidebar-width';
import type { TreeRow } from '../../../domain/tree/file-tree';
import { ROWS_ATTRIBUTE } from '../../lists/list-styles';

/** A row's height, which the virtualized tree lays its rows out with. */
export const TREE_ROW_HEIGHT = 22;

/** How far each level is indented, and where the first one starts, in pixels. */
export const TREE_INDENT = 14;
export const TREE_PADDING_LEFT = 6;
/** The chevron's room before a name, and the room after it, in pixels. */
export const TREE_TWISTY = 18;
export const TREE_PADDING_RIGHT = 10;

/**
 * The width that shows every row the tree has whole, from its font's width, in `element`: the
 * sidebar it fills, its rows laid out in its list (`ROWS_ATTRIBUTE`), in their font.
 */
export function fittingWidth(rows: readonly TreeRow[], element: HTMLElement): number {
    const list = element.querySelector<HTMLElement>(`[${ROWS_ATTRIBUTE}]`);
    const context = document.createElement('canvas').getContext('2d');
    if (!list || !context) return 0;
    const style = getComputedStyle(list);
    context.font = `${style.fontSize} ${style.fontFamily}`;
    let widest = 0;
    for (const row of rows) {
        if (row.kind === 'more') continue;
        // a shared folder's `/` has a pixel of room on each side
        const slashes = row.name.split('/').length - 1;
        const text = context.measureText(row.name).width + slashes * 2;
        widest = Math.max(widest, TREE_PADDING_LEFT + row.depth * TREE_INDENT + text);
    }
    return fittedWidth(element, list.clientWidth, widest + TREE_TWISTY + TREE_PADDING_RIGHT);
}
