import { createContext, createElement, type ReactNode, useContext } from 'react';
import type {
    ContentEnd,
    ContentFile,
    FileMatches,
    SearchRequest,
    SearchResults,
} from '../domain/search.types';

/** The search's runtime boundary: the native backend, or a fixture in browser dev mode. */
export interface SearchPort {
    search(request: SearchRequest): Promise<SearchResults>;
    /**
     * The lines of a project's files where `query` is, given to `onFiles` as they are found; a
     * newer search stops this one.
     */
    searchContents(
        folderId: string,
        query: string,
        onFiles: (files: ContentFile[]) => void,
    ): Promise<ContentEnd>;
    /**
     * The files of a folder that match `query` best, as the palette ranks them, a few: what a
     * note's `@` suggests. None for an empty query.
     */
    searchFiles(folderId: string, query: string): Promise<FileMatches>;
    /**
     * Stops the search in contents going on: one no longer wanted (the text changed, the palette
     * went back to names or closed).
     */
    stopContentSearch(): Promise<void>;
    /**
     * The names that match `query`, best first, by their index, as the palette ranks projects;
     * with nothing typed, every name in its order.
     */
    rankNames(query: string, names: readonly string[]): Promise<number[]>;
}

const SearchPortContext = createContext<SearchPort | null>(null);

export function SearchProvider({ value, children }: { value: SearchPort; children: ReactNode }) {
    return createElement(SearchPortContext.Provider, { value }, children);
}

export function useSearchPort(): SearchPort {
    const port = useContext(SearchPortContext);
    if (!port) {
        throw new Error('useSearchPort must be used within SearchProvider');
    }
    return port;
}
