import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImageDrop } from '@/modules/notes';
import * as system from '@/shared/platform/system';
import { tauriNotes } from './notes';

/** The webview's drags, as Tauri tells them once followed. */
const webview = vi.hoisted(() => ({
    tell: (_event: { payload: unknown }): void => undefined,
}));
vi.mock('@tauri-apps/api/webview', () => ({
    getCurrentWebview: () => ({
        onDragDropEvent: async (listener: typeof webview.tell) => {
            webview.tell = listener;
            return () => undefined;
        },
    }),
}));

/** Where the page is told a drag is, on a display of two pixels to a point. */
function told(windows: boolean, position: { x: number; y: number }) {
    vi.spyOn(system, 'WINDOWS', 'get').mockReturnValue(windows);
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const drops: ImageDrop[] = [];
    tauriNotes.onImageDrop((drop) => drops.push(drop));
    webview.tell({ payload: { type: 'over', position } });
    return drops;
}

describe('a file dragged over the window', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('is where the page sees it, whatever each system measures in', () => {
        const at = { x: 700, y: 400 };
        const here = [{ kind: 'over', ...at }];
        expect(told(false, at)).toEqual(here);
        expect(told(true, { x: 1400, y: 800 })).toEqual(here);
    });
});
