// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createTranslator } from '@/shared/i18n';
import { renderHook } from '@/shared/testing/render-hook';
import { type SearchPort, SearchProvider } from '../application/search.port';
import type { ContentFile, SearchResults } from '../domain/search.types';
import { usePaletteRows } from './use-palette-list';

const EN = createTranslator('en', 'en');
const bookOf = () => ({ name: 'shop', inbox: false });

/** The palette's rows for a text typed, each search answered once `answer` says so. */
function paletteRows(contents: boolean, typed: string) {
    const names = new Map<string, () => void>();
    const lines = new Map<string, () => void>();
    const port: Partial<SearchPort> = {
        search: ({ query }) =>
            new Promise((resolve) => {
                const files = [{ path: `${query}.ts`, mark: null, score: 1, highlights: [] }];
                const found: SearchResults = {
                    projects: [],
                    files,
                    moreFiles: 0,
                    lists: [],
                    notes: [],
                };
                names.set(query, () => resolve(found));
            }),
        searchContents: (_folder, query, onFiles) =>
            new Promise((resolve) => {
                const line = { number: 3, text: query, highlights: [] };
                const files: ContentFile[] = [{ path: 'a.ts', lines: [line] }];
                lines.set(query, () => {
                    onFiles(files);
                    resolve({ more: false, cancelled: false });
                });
            }),
        stopContentSearch: async () => undefined,
    };
    const queryClient = new QueryClient();
    const { result, rerender } = renderHook(
        (query: string) =>
            usePaletteRows({
                query,
                contents,
                filesOf: 'shop',
                projectId: 'shop',
                currentFile: null,
                books: bookOf,
                i18n: EN,
            }),
        {
            props: typed,
            wrapper: ({ children }) => (
                <QueryClientProvider client={queryClient}>
                    <SearchProvider value={port as SearchPort}>{children}</SearchProvider>
                </QueryClientProvider>
            ),
        },
    );
    const asked = contents ? lines : names;
    return {
        type: rerender,
        answer: async (query: string) => {
            await vi.waitFor(() => expect(asked.has(query)).toBe(true));
            asked.get(query)?.();
        },
        shown: () => ({
            labels: result.current.items.map((item) => item.label),
            pending: result.current.pending,
        }),
        items: () => result.current.items,
    };
}

describe('the rows of the palette', () => {
    it('are pending while they answer the text typed before', async () => {
        for (const contents of [false, true]) {
            const rows = paletteRows(contents, 'cart');
            await rows.answer('cart');
            const first = contents ? 'cart' : 'cart.ts';
            await vi.waitFor(() =>
                expect(rows.shown()).toEqual({ labels: [first], pending: false }),
            );
            rows.type('carts');
            expect(rows.shown()).toEqual({ labels: [first], pending: true });
            await rows.answer('carts');
            const next = contents ? 'carts' : 'carts.ts';
            await vi.waitFor(() =>
                expect(rows.shown()).toEqual({ labels: [next], pending: false }),
            );
        }
    });

    it('open a line found on the text it was found for', async () => {
        const rows = paletteRows(true, 'cart');
        await rows.answer('cart');
        await vi.waitFor(() => expect(rows.items()).toHaveLength(1));
        rows.type('carts');
        expect(rows.items()).toMatchObject([{ kind: 'line', query: 'cart', number: 3 }]);
    });
});
