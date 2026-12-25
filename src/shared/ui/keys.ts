import { hasModifier } from '@/shared/platform/shortcut';

/** Whether the target is a field, where keys type text. */
export function isField(target: EventTarget | null): target is HTMLElement {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    );
}

/** Whether the target is in a dialog or a menu over the page, which keep their keys. */
export function isInOverlay(target: EventTarget | null): boolean {
    return (
        target instanceof Element &&
        target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null
    );
}

/**
 * Whether a key belongs to what has the focus rather than to the app's shortcuts: a field, or a
 * dialog or a menu over the page, which handle their own keys (`Esc` included).
 */
export function isKeyTaken(target: EventTarget | null): boolean {
    return isField(target) || isInOverlay(target);
}

/**
 * Whether a key is the page's to handle: typed with no modifier, and not taken by a field, a
 * dialog or a menu.
 */
export function isOwnKey(event: KeyboardEvent): boolean {
    return !hasModifier(event) && !isKeyTaken(event.target);
}
