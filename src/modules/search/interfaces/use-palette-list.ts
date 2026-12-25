import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useMemo, useRef } from 'react';
import type { Translator } from '@/shared/i18n';
import { useContentSearch } from '../application/content-search';
import { useSearch } from '../application/search.queries';
import { contentRows } from '../domain/content-rows';
import type { PaletteBook, PaletteRow } from '../domain/palette-items';
import { paletteRows } from '../domain/palette-rows';

const ROW_HEIGHT = { group: 28, item: 34, more: 30, file: 28 } as const;
/** A project: its name, and its folder under it. */
const PROJECT_HEIGHT = 46;
/** A line found in a file: lower than a place to go, many come at once. */
const LINE_HEIGHT = 28;

/**
 * What the list holds: the places found by name, ranked in the backend, or the lines found in
 * the files of `filesOf`, the current file's first. `pending`: it does not answer `query` yet (the
 * answer before, or none).
 */
export function usePaletteRows({
    query,
    contents,
    filesOf,
    projectId,
    currentFile,
    books,
    i18n,
}: {
    query: string;
    contents: boolean;
    filesOf: string | null;
    projectId: string | null;
    currentFile: string | null;
    books: (book: string) => PaletteBook;
    i18n: Translator;
}) {
    const names = useSearch(query, projectId, !contents);
    const found = useContentSearch(contents ? filesOf : null, query);
    const { items, rows } = useMemo(() => {
        if (contents)
            return found
                ? contentRows(found.query, found.files, currentFile, i18n)
                : { items: [], rows: [] };
        // typed or not as the query the matches on screen answer, not the one still coming
        const shown = names.data;
        // inside a project, every list and note found is its own
        const rowBooks = projectId ? null : books;
        return shown
            ? paletteRows(shown.results, shown.query.trim() !== '', rowBooks, i18n)
            : { items: [], rows: [] };
    }, [contents, found, currentFile, names.data, projectId, books, i18n]);
    const answered = contents ? found?.query : names.data?.query;
    return { names: names.data, found, items, rows, pending: answered !== query };
}

/**
 * The list's scrolled box and its virtualizer, only the rows on screen rendered, and how to bring
 * an item (by its index among the items) into view.
 */
export function usePaletteVirtualizer(rows: readonly PaletteRow[]) {
    const scroller = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scroller.current,
        estimateSize: (index) => rowHeight(rows[index]),
        overscan: 8,
        paddingStart: 6,
        paddingEnd: 6,
    });
    // the row of each item
    const itemRows = useMemo(
        () => rows.flatMap((row, rowIndex) => (row.kind === 'item' ? [rowIndex] : [])),
        [rows],
    );
    const revealItem = useCallback(
        (index: number) => {
            const row = itemRows[index];
            if (row !== undefined) virtualizer.scrollToIndex(row, { align: 'auto' });
        },
        [itemRows, virtualizer],
    );
    return { scroller, virtualizer, revealItem };
}

/** A row's height before it renders: a project has its folder under it, a line found is lower. */
function rowHeight(row: PaletteRow): number {
    if (row.kind !== 'item') return ROW_HEIGHT[row.kind];
    if (row.item.kind === 'project') return PROJECT_HEIGHT;
    return row.item.kind === 'line' ? LINE_HEIGHT : ROW_HEIGHT.item;
}
