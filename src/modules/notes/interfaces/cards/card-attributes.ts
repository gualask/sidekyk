/** The attribute a card is told by in the page, holding its note's id. */
export const CARD_ATTRIBUTE = 'data-card';

/** The attribute of the button that opens a card's own menu: its sub-tasks have one each. */
export const MENU_ATTRIBUTE = 'data-card-menu';

/** A note's card among those of `root`. */
export function cardElement(root: Element | null, note: string): HTMLElement | null {
    return root?.querySelector<HTMLElement>(`[${CARD_ATTRIBUTE}="${note}"]`) ?? null;
}

/** The button that opens a card's menu. */
export function menuButton(card: Element | null): HTMLElement | null {
    return card?.querySelector<HTMLElement>(`[${MENU_ATTRIBUTE}]`) ?? null;
}

/** Whether a menu of a card is open, its own or a sub-task's: the button that opens it says so. */
export function hasMenuOpen(card: Element | null): boolean {
    return card?.querySelector('[aria-haspopup="menu"][data-popup-open]') != null;
}

/** The attribute of the room a column's cards are in, as tall as all of them; its parent scrolls it. */
export const CARDS_ATTRIBUTE = 'data-cards';
