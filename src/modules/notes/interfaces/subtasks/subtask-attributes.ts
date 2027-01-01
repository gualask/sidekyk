/** The attribute a sub-task's row is told by in the page, holding its id. */
export const SUBTASK_ATTRIBUTE = 'data-subtask';

/** The attribute of its title there, which opens it. */
export const TITLE_ATTRIBUTE = 'data-title';

/** A sub-task's row among those of `root`. */
export function rowElement(root: Element | null, id: string): HTMLElement | null {
    return root?.querySelector<HTMLElement>(`[${SUBTASK_ATTRIBUTE}="${id}"]`) ?? null;
}

/** The sub-task's row an element is in, if any. */
export function rowAround(target: EventTarget | null): HTMLElement | null {
    return target instanceof Element ? target.closest<HTMLElement>(`[${SUBTASK_ATTRIBUTE}]`) : null;
}

/** What opens a sub-task among those of `root`, and takes the focus for its row. */
export function subtaskTitle(root: Element | null, id: string): HTMLElement | null {
    return rowElement(root, id)?.querySelector<HTMLElement>(`[${TITLE_ATTRIBUTE}]`) ?? null;
}
