import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImageDrop } from '@/modules/notes';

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

/** Where the page is told a drag is, on `platform` and a display of two pixels to a point. */
async function told(platform: string, position: { x: number; y: number }) {
    vi.stubGlobal('__SIDEKYK_PLATFORM__', platform);
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    vi.resetModules();
    const { tauriNotes } = await import('./notes');
    const drops: ImageDrop[] = [];
    tauriNotes.onImageDrop((drop) => drops.push(drop));
    webview.tell({ payload: { type: 'over', position } });
    return drops;
}

describe('a file dragged over the window', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('is where the page sees it, whatever each system measures in', async () => {
        const at = { x: 700, y: 400 };
        const here = [{ kind: 'over', ...at }];
        expect(await told('macos', at)).toEqual(here);
        expect(await told('linux', at)).toEqual(here);
        expect(await told('windows', { x: 1400, y: 800 })).toEqual(here);
    });
});
