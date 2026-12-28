// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { zoomTransition } from './zoom-transition';

it('opens a folder before first show without requesting a hidden view transition', () => {
    const transition = vi.fn();
    const update = vi.fn();
    vi.stubGlobal('document', { hidden: true, startViewTransition: transition });
    try {
        zoomTransition(update);
        expect(update).toHaveBeenCalledOnce();
        expect(transition).not.toHaveBeenCalled();
    } finally {
        vi.unstubAllGlobals();
    }
});
