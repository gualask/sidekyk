import { afterEach, describe, expect, it, vi } from 'vitest';
import { droppedImages, type PendingImages, pastedImages, waitingImages } from './pending-images';

const port = { addImage: () => Promise.reject(new Error('not added here')) };
const pasted = (name: string) =>
    pastedImages(port, [new File(['x'], name, { type: 'image/png' })])[0];

/** A draft's images waiting, and what changes them. */
function draft() {
    let held: { pending: readonly PendingImages[] } = { pending: [] };
    const images = waitingImages<typeof held>((change) => {
        held = change(held);
    });
    return { ...images, waiting: () => held.pending };
}

describe('images waiting for a note', () => {
    afterEach(() => vi.restoreAllMocks());

    it('are told apart, the same file dropped twice too', () => {
        const drop = { names: ['a.png'], add: port.addImage };
        expect(droppedImages(drop).id).not.toBe(droppedImages(drop).id);
    });

    it('go once sent, their previews freed; those left out wait first', () => {
        const freed = vi.spyOn(URL, 'revokeObjectURL');
        const { take, sent, drop, waiting } = draft();
        const [added, refused, late] = ['a.png', 'b.png', 'c.png'].map(pasted);
        take([added, refused]);
        take([late]);
        sent([added, refused], [refused]);
        expect(waiting()).toEqual([refused, late]);
        expect(freed.mock.calls).toEqual([added.previews]);
        drop(refused);
        expect(waiting()).toEqual([late]);
        expect(freed).toHaveBeenLastCalledWith(refused.previews[0]);
    });
});
