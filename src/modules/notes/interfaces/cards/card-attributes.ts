/** The attribute a card is told by in the page, holding its note's id. */
export const CARD_ATTRIBUTE = 'data-card';

/** The button that opens a card's menu. */
export function menuButton(card: Element | null): HTMLElement | null {
    return card?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? null;
}

/** Whether a card's menu is open: the button that opens it says so. */
export function hasMenuOpen(card: Element | null): boolean {
    return menuButton(card)?.hasAttribute('data-popup-open') ?? false;
}

/** The attribute of the room a column's cards are in, as tall as all of them; its parent scrolls it. */
export const CARDS_ATTRIBUTE = 'data-cards';
