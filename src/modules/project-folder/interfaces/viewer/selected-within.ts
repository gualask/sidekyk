/**
 * The page's selection, when it lies wholly within `element`: both its ends inside. One running
 * out of it (into the sidebar, a header) is not the element's: its text is not the element's alone,
 * nor are its ends rows of it. Null otherwise, or with nothing selected.
 */
export function selectedWithin(element: Node | null): Selection | null {
    const selection = document.getSelection();
    if (!element || !selection || selection.isCollapsed) return null;
    const within = element.contains(selection.anchorNode) && element.contains(selection.focusNode);
    return within ? selection : null;
}
