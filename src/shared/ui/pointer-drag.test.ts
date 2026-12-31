// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type PressDrag, trackPress } from './pointer-drag';

/** The pointer at `x`, its main button down unless `buttons` says. */
function pointer(type: string, x: number, buttons = 1) {
    return new PointerEvent(type, { clientX: x, clientY: 100, buttons, bubbles: true });
}

/** A press at 100, what it drags once `start` says so, and the clicks and keys the page hears. */
function pressed(drags = true) {
    const drag = { move: vi.fn(), drop: vi.fn(), end: vi.fn() } satisfies PressDrag;
    const start = vi.fn(() => (drags ? drag : null));
    const heard = vi.fn();
    document.body.addEventListener('click', heard);
    document.body.addEventListener('keydown', heard);
    const stop = trackPress(pointer('pointerdown', 100), start);
    return {
        drag,
        start,
        heard,
        stop,
        moveTo: (x: number, buttons?: number) =>
            document.body.dispatchEvent(pointer('pointermove', x, buttons)),
        /** The button comes up at `x`, and the click that follows. */
        releaseAt: (x: number) => {
            document.body.dispatchEvent(pointer('pointerup', x, 0));
            document.body.click();
            vi.runAllTimers();
        },
        esc: () =>
            document.body.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
            ),
    };
}

describe('trackPress', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        document.body.replaceWith(document.createElement('body'));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('leaves a press that hardly moves a click', () => {
        const { start, heard, moveTo, releaseAt } = pressed();
        moveTo(103);
        releaseAt(103);
        expect(start).not.toHaveBeenCalled();
        expect(heard).toHaveBeenCalledTimes(1);
    });

    it('drags from the first real move to where the button comes up, and takes the click', () => {
        const { drag, start, heard, moveTo, releaseAt } = pressed();
        moveTo(110);
        moveTo(150);
        expect(start).toHaveBeenCalledTimes(1);
        expect(drag.move.mock.calls.map(([at]) => at.clientX)).toEqual([110, 150]);

        releaseAt(160);
        expect(drag.drop.mock.calls.map(([at]) => at.clientX)).toEqual([160]);
        expect(drag.end).toHaveBeenCalledTimes(1);
        expect(heard).not.toHaveBeenCalled();

        // the next click is the page's
        document.body.click();
        expect(heard).toHaveBeenCalledTimes(1);
    });

    it('gives a drag up with Esc, which then drops nothing nor clicks', () => {
        const { drag, heard, moveTo, releaseAt, esc } = pressed();
        moveTo(150);
        esc();
        expect(drag.end).toHaveBeenCalledTimes(1);
        moveTo(170);
        releaseAt(170);
        expect(drag.move).toHaveBeenCalledTimes(1);
        expect(drag.drop).not.toHaveBeenCalled();
        expect(drag.end).toHaveBeenCalledTimes(1);
        expect(heard).not.toHaveBeenCalled();
    });

    it('leaves the Esc of a press that drags nothing yet', () => {
        const { heard, esc } = pressed();
        esc();
        expect(heard).toHaveBeenCalledTimes(1);
    });

    it('gives a drag up when the button came up unheard, or when stopped', () => {
        const away = pressed();
        away.moveTo(150);
        away.moveTo(160, 0);
        expect(away.drag.end).toHaveBeenCalledTimes(1);
        expect(away.drag.drop).not.toHaveBeenCalled();

        const stopped = pressed();
        stopped.moveTo(150);
        stopped.stop();
        stopped.moveTo(170);
        expect(stopped.drag.end).toHaveBeenCalledTimes(1);
        expect(stopped.drag.move).toHaveBeenCalledTimes(1);
    });

    it('leaves the press alone when it drags nothing', () => {
        const { start, heard, moveTo, releaseAt } = pressed(false);
        moveTo(150);
        moveTo(170);
        releaseAt(170);
        expect(start).toHaveBeenCalledTimes(1);
        expect(heard).toHaveBeenCalledTimes(1);
    });
});
