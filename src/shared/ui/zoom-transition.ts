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

/** The attribute of what a zoom goes into (a project's row), and that of its control (its `›`). */
export const ZOOM_ATTRIBUTE = 'data-zoom';
export const ZOOM_IN_ATTRIBUTE = 'data-zoom-in';

/**
 * The control that zooms in on what is under the pointer: `⌘`+scroll and a pinch press it, so the
 * zoom takes the same path as a click.
 */
export function zoomControlAt(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof Element)) return null;
    const zoomed = target.closest(`[${ZOOM_ATTRIBUTE}]`);
    return zoomed?.querySelector<HTMLElement>(`[${ZOOM_IN_ATTRIBUTE}]`) ?? null;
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
