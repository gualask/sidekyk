// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@/shared/testing/render-hook';
import { useVirtualRows } from './use-virtual-rows';

const ROW = 20;
/** Five rows show at a time. */
const HEIGHT = 5 * ROW;

/** A list of named rows, one selected, in a page with sizes, which the test's DOM has none of. */
function list(rows: readonly string[], selected: string | null) {
    const box = document.createElement('div');
    let content = rows.length * ROW;
    let top = 0;
    vi.spyOn(box, 'offsetHeight', 'get').mockReturnValue(HEIGHT);
    vi.spyOn(box, 'clientHeight', 'get').mockReturnValue(HEIGHT);
    vi.spyOn(box, 'scrollHeight', 'get').mockImplementation(() => content);
    vi.spyOn(box, 'scrollTop', 'get').mockImplementation(() => top);
    const scroll = (to: number) => {
        const next = Math.max(0, Math.min(to, content - HEIGHT));
        if (next === top) return;
        top = next;
        box.dispatchEvent(new Event('scroll'));
    };
    box.scrollTo = (to?: ScrollToOptions | number) => {
        if (typeof to === 'object') scroll(to.top ?? 0);
    };
    const { rerender } = renderHook(
        ({ rows, selected }: { rows: readonly string[]; selected: string | null }) => {
            const { scrollRef, virtualizer } = useVirtualRows<HTMLDivElement>({
                count: rows.length,
                size: () => ROW,
                padding: 0,
                selected: { key: selected, index: selected === null ? -1 : rows.indexOf(selected) },
            });
            scrollRef.current = box;
            return virtualizer.getVirtualItems();
        },
        { props: { rows, selected } },
    );
    const settle = () => act(() => vi.advanceTimersByTime(500));
    settle();
    return {
        show: (rows: readonly string[], selected: string | null) => {
            content = rows.length * ROW;
            rerender({ rows, selected });
            settle();
        },
        scrollTo: (row: number) => {
            act(() => scroll(row * ROW));
            settle();
        },
        firstShown: () => top / ROW,
    };
}

const names = (count: number, from = 0) =>
    Array.from({ length: count }, (_, index) => `f${index + from}`);

describe('useVirtualRows', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        return () => vi.useRealTimers();
    });

    it('brings the row selected into view as it is picked, and once it comes in', () => {
        const files = list(names(50), 'f20');
        expect(files.firstShown()).toBe(16);
        files.show(names(50), 'f2');
        expect(files.firstShown()).toBe(2);
        files.show(names(50), 'new');
        files.show([...names(50), 'new'], 'new');
        expect(files.firstShown()).toBe(46);
    });

    it('keeps it in view as rows come before it', () => {
        const files = list(names(50), 'f20');
        files.show([...names(8, 100), ...names(50)], 'f20');
        expect(files.firstShown()).toBe(24);
    });

    it('leaves the list where the user scrolled it, away from the row selected', () => {
        const files = list(names(50), 'f2');
        files.scrollTo(30);
        files.show(['new', ...names(50)], 'f2');
        expect(files.firstShown()).toBe(30);
        // gone from the list, then back
        files.show(['new', ...names(50, 3)], 'f2');
        files.show(names(50), 'f2');
        expect(files.firstShown()).toBe(30);
    });

    it('follows the row selected again once another is picked, or it is scrolled back to', () => {
        const files = list(names(50), 'f2');
        files.scrollTo(30);
        files.show(names(50), 'f3');
        expect(files.firstShown()).toBe(3);
        files.scrollTo(30);
        files.scrollTo(1);
        files.show([...names(8, 100), ...names(50)], 'f3');
        expect(files.firstShown()).toBe(7);
    });
});
