import { createContext, type RefObject } from 'react';

/**
 * The viewer's content, under the file's header: where a selection counts its lines
 * (`SelectedLines`). Null outside Files.
 */
export const ViewerBox = createContext<RefObject<HTMLElement | null> | null>(null);
