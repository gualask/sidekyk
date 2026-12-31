// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import type { AddedNote } from '../../application/note-actions/note-actions';
import { droppedImages, type PendingImages } from '../../application/pending-images';
import { NO_PARTS } from '../../domain/notes';
import { testNote } from '../../domain/testing';
import { useCardDraft } from './use-card-draft';

const image = (name: string) =>
    droppedImages({ names: [name], add: () => Promise.reject(new Error('not added here')) });

/** The box of the new card, empty as each test starts, its card added as `answer` says. */
function box() {
    const sent: { text: string; images: readonly PendingImages[] }[] = [];
    let answer: (answer: AddedNote) => void = () => undefined;
    const { result } = renderHook(() =>
        useCardDraft((text, images) => {
            sent.push({ text, images });
            return new Promise((resolve) => {
                answer = resolve;
            });
        }),
    );
    act(() => {
        result.current.setParts(NO_PARTS);
        for (const images of result.current.pending) result.current.drop(images);
    });
    return {
        sent,
        draft: () => result.current,
        write: (title: string, description = '') =>
            act(() => result.current.setParts({ ...NO_PARTS, title, description })),
        take: (...images: PendingImages[]) => act(() => result.current.take(images)),
        add: () => act(() => void result.current.add()),
        answered: async (added: AddedNote) => {
            answer(added);
            await vi.waitFor(() => expect(result.current.adding).toBe(false));
        },
    };
}

describe('a new card being written', () => {
    it('is added with a title, or of images alone; a description waits for its title', async () => {
        const { draft, write, take, add, answered, sent } = box();
        expect(draft().missing).toBe('all');
        write('', 'as pasted');
        take(image('a.png'));
        expect(draft().missing).toBe('title');
        add();
        expect(sent).toEqual([]);
        write('  ');
        expect(draft().missing).toBeNull();
        write('Plan', 'as pasted');
        expect(draft().missing).toBeNull();
        add();
        // once, however many times it is asked
        add();
        expect(sent.map(({ text }) => text)).toEqual(['Plan\n\nas pasted']);
        await answered({ note: testNote('n1'), left: [] });
    });

    it('goes once added, but for what was refused and what came meanwhile', async () => {
        const { draft, write, take, add, answered } = box();
        const [png, pdf, late] = ['a.png', 'b.pdf', 'c.png'].map(image);
        write('Plan');
        take(png, pdf);
        add();
        take(late);
        await answered({ note: testNote('n1'), left: [pdf] });
        expect(draft().parts).toEqual(NO_PARTS);
        expect(draft().pending).toEqual([pdf, late]);
    });

    it('stays whole when it could not be added', async () => {
        const { draft, write, take, add, answered } = box();
        const png = image('a.png');
        write('Plan', 'as pasted');
        take(png);
        add();
        await answered({ note: undefined, left: [png] });
        expect(draft().parts).toMatchObject({ title: 'Plan', description: 'as pasted' });
        expect(draft().pending).toEqual([png]);
    });
});
