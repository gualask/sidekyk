// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useWorkspaceKeys } from './workspace-keys';

/** Whether `↵` going down on an element reaches it, `repeat` while it is held. */
function reaches(on: HTMLElement, { repeat = false } = {}): boolean {
    const reached = vi.fn();
    on.addEventListener('keydown', reached);
    on.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }),
    );
    on.removeEventListener('keydown', reached);
    return reached.mock.calls.length > 0;
}

describe('↵ held down', () => {
    const card = document.body.appendChild(document.createElement('button'));
    const field = document.body.appendChild(document.createElement('textarea'));

    beforeAll(() => {
        renderHook(() =>
            useWorkspaceKeys({
                switchProject: () => false,
                zoomIn: () => {},
                fieldLeft: () => {},
                zoomOut: () => {},
                toggleSettings: () => {},
                togglePalette: () => {},
                toggleHelp: () => {},
                newNote: () => {},
            }),
        );
    });

    it('as a card opens, writes nothing in its text', () => {
        expect(reaches(card)).toBe(true);
        expect(reaches(field, { repeat: true })).toBe(false);
        expect(reaches(field)).toBe(true);
    });

    it('as a box closes, presses nothing under it', () => {
        expect(reaches(field)).toBe(true);
        expect(reaches(card, { repeat: true })).toBe(false);
    });

    it('in a field goes on breaking lines there', () => {
        expect(reaches(field)).toBe(true);
        expect(reaches(field, { repeat: true })).toBe(true);
    });
});
