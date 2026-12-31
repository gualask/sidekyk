// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { type Dialogs, useDialogs } from './dialogs';

/** The dialogs, and what does something to them. */
function dialogs() {
    const { result } = renderHook(useDialogs);
    return {
        now: () => result.current,
        does: (what: (dialogs: Dialogs) => void) => act(() => what(result.current)),
    };
}

describe('the dialogs one at a time', () => {
    it('open each in place of the one open', () => {
        const { now, does } = dialogs();
        expect(now().main).toBeNull();
        const openings: [string, (dialogs: Dialogs) => void][] = [
            ['newNote', (d) => d.openNewNote()],
            ['settings', (d) => d.openSettings()],
            ['palette', (d) => d.findInFiles('total')],
            ['newNote', (d) => d.openNewNote()],
            ['palette', (d) => d.togglePalette('names')],
            ['settings', (d) => d.toggleSettings()],
        ];
        for (const [opened, open] of openings) {
            does(open);
            expect(now().main).toBe(opened);
        }
    });

    it('closes the one asked for, not the one that took its place', () => {
        const { now, does } = dialogs();
        does((d) => d.openNewNote());
        does((d) => d.openSettings());
        does((d) => d.close('newNote'));
        expect(now().main).toBe('settings');
        does((d) => d.close('settings'));
        expect(now().main).toBeNull();
    });

    it("closes the palette with its own key, and switches what it looks for with the other's", () => {
        const { now, does } = dialogs();
        does((d) => d.findInFiles('total'));
        expect(now().palette).toEqual({ mode: 'contents', text: 'total' });
        does((d) => d.togglePalette('names'));
        expect(now().main).toBe('palette');
        expect(now().palette).toEqual({ mode: 'names', text: '' });
        does((d) => d.togglePalette('names'));
        expect(now().main).toBeNull();
    });
});
