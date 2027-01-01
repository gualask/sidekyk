import {
    type CSSProperties,
    type FocusEvent,
    type KeyboardEvent as ReactKeyboardEvent,
    type RefObject,
    useEffect,
    useEffectEvent,
    useRef,
    useState,
} from 'react';
import { isInOverlay } from '@/shared/ui/keys';
import { hasMenuOpen } from '../card-attributes';
import { usePointerRest } from './use-pointer-rest';
import { type WholeBox, wholeBox } from './whole-box';

/** The attribute of the parts of a card's text cut to a few lines at rest. */
export const CUT_ATTRIBUTE = 'data-cut';

/** Whom a card is open whole for: the pointer on it, or the keyboard's focus in it. */
type Reader = 'pointer' | 'focus';

/**
 * A card whose title or description is cut, opened whole over itself and the cards below: once the
 * pointer rests on its text (`usePointerRest`), as `Tab` is released on it. A focus given back, by
 * its box closed or the window in front again, opens nothing.
 * The card leaves its column, whose edges would cut it, and its place there stays. Whether it is cut
 * is measured only then: nothing at rest, nor for a pointer passing by.
 *
 * It closes as its reader leaves it, but for its menus; with `Esc`, which then does nothing else;
 * as what it is in scrolls, by the wheel over it too when it has no more to show; as another opens,
 * whose `closeWhole` is the same.
 */
export function useWholeCard(closeWhole: RefObject<(() => void) | null>) {
    const place = useRef<HTMLDivElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const text = useRef<HTMLButtonElement>(null);
    const [whole, setWhole] = useState<{ box: WholeBox; reader: Reader } | null>(null);
    const pointer = usePointerRest(() => open('pointer'));
    const close = () => {
        pointer.stop();
        setWhole(null);
    };
    const open = (reader: Reader) => {
        const hidden = hiddenText(text.current);
        if (!place.current || hidden === 0) return;
        closeWhole.current?.();
        closeWhole.current = close;
        const rest = place.current.getBoundingClientRect();
        setWhole({ box: wholeBox(rest, hidden, window.innerHeight), reader });
    };
    /** The pointer, or the focus, left the card: for its menu, it is as if it were still there. */
    const left = (reader: Reader) => {
        if (whole?.reader === reader && !hasMenuOpen(place.current)) close();
    };
    useClosing(whole !== null, place, close);

    return {
        /** Whether the card is open whole. */
        shown: whole !== null,
        close,
        /** The card's place in its column takes these. */
        placeProps: {
            ref: place,
            style: whole ? { height: whole.box.room } : undefined,
            onPointerLeave: () => left('pointer'),
            // a click acts on the card as it is: it does not move under the pointer
            onPointerDown: pointer.stop,
            onBlur: (event: FocusEvent) => {
                if (!place.current?.contains(event.relatedTarget)) left('focus');
            },
            onWheel: () => {
                const scrolls =
                    body.current && body.current.scrollHeight > body.current.clientHeight;
                if (whole && !scrolls) close();
            },
        },
        cardStyle: whole ? styleOf(whole.box) : undefined,
        /** The card's text and its sub-tasks take these: what the window cannot hold scrolls. */
        bodyProps: {
            ref: body,
            className: whole ? 'min-h-0 overflow-y-auto overscroll-contain' : undefined,
        },
        /** The card's text takes these. */
        textProps: {
            ref: text,
            ...pointer.props,
            onKeyUp: (event: ReactKeyboardEvent) => {
                if (event.key !== 'Tab') return;
                // once the focus has brought the card into view, which scrolls its column
                window.requestAnimationFrame(() => {
                    if (text.current?.matches(':focus-within')) open('focus');
                });
            },
        },
        /** A menu of the card closed: its reader may have left it from there. */
        menuClosed: () => {
            if (!whole) return;
            const there = whole.reader === 'pointer' ? ':hover' : ':focus-within';
            // once the focus is back from the menu
            window.requestAnimationFrame(() => {
                if (!place.current?.matches(there)) close();
            });
        },
    };
}

/** Closes a card open whole: with `Esc`, and as what it is in scrolls or changes size. */
function useClosing(open: boolean, place: RefObject<HTMLElement | null>, onClose: () => void) {
    const close = useEffectEvent(onClose);
    useEffect(() => {
        if (!open) return;
        const keyed = (event: KeyboardEvent) => {
            // a menu takes its own
            if (event.key !== 'Escape' || isInOverlay(event.target)) return;
            event.preventDefault();
            event.stopPropagation();
            close();
        };
        const scrolled = (event: Event) => {
            if (event.target instanceof Node && event.target.contains(place.current)) close();
        };
        const resized = () => close();
        window.addEventListener('keydown', keyed, { capture: true });
        window.addEventListener('scroll', scrolled, { capture: true });
        window.addEventListener('resize', resized);
        return () => {
            window.removeEventListener('keydown', keyed, { capture: true });
            window.removeEventListener('scroll', scrolled, { capture: true });
            window.removeEventListener('resize', resized);
        };
    }, [open, place]);
}

/** How much of a card's text is cut away, in pixels; one is a rounding. */
function hiddenText(text: HTMLElement | null): number {
    let hidden = 0;
    for (const part of text?.querySelectorAll(`[${CUT_ATTRIBUTE}]`) ?? []) {
        hidden += Math.max(0, part.scrollHeight - part.clientHeight - 1);
    }
    return hidden;
}

/** In the window, not in the column, and over the cards after it, whatever look it takes. */
function styleOf({ top, left, width, maxHeight }: WholeBox): CSSProperties {
    return { position: 'fixed', zIndex: 10, top, left, width, maxHeight };
}
