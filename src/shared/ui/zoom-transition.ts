import { flushSync } from 'react-dom';

/**
 * The parts a zoom carries from one level to the other, as `view-transition-name`s: the column on
 * the left (the projects' at all projects, Files' sidebar in a project) and what fills the rest
 * (the notes of the row selected, the file shown). One element at a time has each name.
 */
export const ZOOM_NAMES = {
    side: 'zoom-side',
    content: 'zoom-content',
};

/**
 * The control that zooms in on what is under the pointer: an element marked `data-zoom` (a
 * project's row) holds one marked `data-zoom-in` (its `›`). `⌘`+scroll and a pinch press it, so
 * the zoom takes the same path as a click.
 */
export function zoomControlAt(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof Element)) return null;
    return target.closest('[data-zoom]')?.querySelector<HTMLElement>('[data-zoom-in]') ?? null;
}

/**
 * Changes the zoom level inside a view transition, so the column on the left and what fills the
 * rest turn into the other level's. The update renders at once (`flushSync`) for the transition to
 * capture it. A folder launch can arrive before first show, when WebKit rejects transitions.
 */
export function zoomTransition(update: () => void): void {
    if (
        document.hidden ||
        !document.startViewTransition ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
        update();
        return;
    }
    document.startViewTransition(() => flushSync(update));
}
