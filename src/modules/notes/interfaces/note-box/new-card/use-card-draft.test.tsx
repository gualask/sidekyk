// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import type { AddedNote } from '../../../application/note-actions/note-actions';
import { droppedImages, type PendingImages } from '../../../application/pending-images';
import { NO_TEXT } from '../../../domain/notes';
import { testNote } from '../../../domain/testing';
import { useCardDraft, type WrittenCard } from './use-card-draft';

const image = (name: string) =>
    droppedImages({ names: [name], add: () => Promise.reject(new Error('not added here')) });

/** The box of the new card, empty as each test starts, its card added as `answer` says. */
function box() {
    const sent: WrittenCard[] = [];
    let answer: (answer: AddedNote) => void = () => undefined;
    const { result } = renderHook(() =>
        useCardDraft((card) => {
            sent.push(card);
            return new Promise((resolve) => {
                answer = resolve;
            });
        }),
    );
    const draft = () => result.current;
    act(() => {
        draft().setText(NO_TEXT);
        for (const images of draft().pending) draft().drop(images);
        for (const subtask of draft().subtasks.all) draft().subtasks.remove(subtask);
        draft().subtasks.write('');
    });
    return {
        sent,
        draft,
        write: (title: string, description = '') =>
            act(() => draft().setText({ ...NO_TEXT, title, description })),
        take: (...images: PendingImages[]) => act(() => draft().take(images)),
        /** Writes sub-tasks in their field, and adds each. */
        split: (...texts: string[]) => {
            for (const text of texts) {
                act(() => draft().subtasks.write(text));
                act(() => draft().subtasks.add());
            }
        },
        rows: () => draft().subtasks.all.map(({ text, status }) => [text, status]),
        add: () => act(() => void draft().add()),
        answered: async (added: AddedNote) => {
            answer(added);
            await vi.waitFor(() => expect(draft().adding).toBe(false));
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
        const { draft, write, take, split, add, answered } = box();
        const [png, pdf, late] = ['a.png', 'b.pdf', 'c.png'].map(image);
        write('Plan');
        take(png);
        split('macOS');
        const [{ id }] = draft().subtasks.all;
        act(() => draft().subtasks.imagesOf(id).take([pdf]));
        add();
        take(late);
        await answered({ note: testNote('n1'), left: [pdf] });
        expect(draft().text).toEqual(NO_TEXT);
        expect(draft().subtasks.all).toEqual([]);
        // its sub-task is gone from here: what was refused waits with the card's
        expect(draft().pending).toEqual([pdf, late]);
    });

    it('stays whole when it could not be added', async () => {
        const { draft, write, take, split, rows, add, answered } = box();
        const [png, pdf] = ['a.png', 'b.pdf'].map(image);
        write('Plan', 'as pasted');
        take(png);
        split('macOS');
        const [{ id }] = draft().subtasks.all;
        act(() => draft().subtasks.imagesOf(id).take([pdf]));
        add();
        await answered({ note: undefined, left: [png, pdf] });
        expect(draft().text).toMatchObject({ title: 'Plan', description: 'as pasted' });
        expect(draft().pending).toEqual([png]);
        expect(rows()).toEqual([['macOS', 'todo']]);
        expect(draft().subtasks.all[0].pending).toEqual([pdf]);
    });

    it('loses a sub-task with the images waiting for it, their previews freed', () => {
        const freed = vi.spyOn(URL, 'revokeObjectURL');
        const { draft, split, rows } = box();
        split('macOS', 'Linux');
        const [{ id }] = draft().subtasks.all;
        const pasted = { ...image('a.png'), previews: ['blob:a'] };
        act(() => draft().subtasks.imagesOf(id).take([pasted]));
        act(() => draft().subtasks.remove(draft().subtasks.all[0]));
        expect(rows()).toEqual([['Linux', 'todo']]);
        expect(freed.mock.calls).toEqual([['blob:a']]);
        freed.mockRestore();
    });

    it('is added of sub-tasks alone, the one still in its field with them', async () => {
        const { draft, split, add, answered, sent } = box();
        split('Bread', '  ', 'Lemons\nfour of them');
        const [bread, lemons] = draft().subtasks.all;
        const png = image('a.png');
        act(() => draft().subtasks.imagesOf(lemons.id).take([png]));
        act(() => draft().subtasks.patch(bread.id, { status: 'done' }));
        act(() => draft().subtasks.place(lemons.id, null));
        act(() => draft().subtasks.write('Ice'));
        expect(draft().missing).toBeNull();
        add();
        expect(sent).toEqual([
            {
                text: '',
                images: [],
                subtasks: [
                    { text: 'Lemons\nfour of them', status: 'todo', images: [png] },
                    { text: 'Bread', status: 'done', images: [] },
                    { text: 'Ice', status: 'todo', images: [] },
                ],
            },
        ]);
        await answered({ note: testNote('n1'), left: [] });
        expect(draft().missing).toBe('all');
    });
});
