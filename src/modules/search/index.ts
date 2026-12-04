export { type SearchPort, SearchProvider } from './application/search.port';
export { useFileSearch, useNameRanking } from './application/search.queries';
export type { PaletteBook } from './domain/palette-items';
export { type PaletteMode, paletteModeForKey } from './domain/palette-modes';
export type {
    ContentEnd,
    ContentFile,
    FileMatches,
    SearchRequest,
    SearchResults,
} from './domain/search.types';
export type { PaletteActions } from './interfaces/CommandPalette';

/** The command palette, loaded once the window is idle after the first paint, or on first use. */
export const loadCommandPalette = () => import('./interfaces/CommandPalette');
