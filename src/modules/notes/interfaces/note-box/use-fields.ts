import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';

export type Field = RefObject<HTMLTextAreaElement | null>;

/** A box's two fields, for what is around them to send the focus there. */
export function useFields() {
    const title: Field = useRef(null);
    const description: Field = useRef(null);
    const last: Field = useRef(null);
    return {
        title,
        description,
        /** The one that had the focus last. */
        last,
        /** Gives the focus back to the one that had it last. */
        back: () => (last.current ?? title.current)?.focus(),
    };
}

export type Fields = ReturnType<typeof useFields>;

/**
 * Gives the focus to what a box shows, as it comes: to what `first` gives, if anything, else to its
 * fields, where the text goes on from its end.
 */
export function useStartFocus(
    { title, description }: Fields,
    first: () => HTMLElement | null = () => null,
) {
    const start = useEffectEvent(() => {
        const other = first();
        if (other) return other.focus();
        const field = description.current?.value ? description.current : title.current;
        field?.setSelectionRange(field.value.length, field.value.length);
        field?.focus();
    });
    useEffect(() => start(), []);
}
