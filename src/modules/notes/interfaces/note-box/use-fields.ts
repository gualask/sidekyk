import { type RefObject, useRef } from 'react';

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
        /** What takes the focus as the box opens: the text goes on from its end. */
        start: () => {
            const field = description.current?.value ? description.current : title.current;
            field?.setSelectionRange(field.value.length, field.value.length);
            return field;
        },
    };
}

export type Fields = ReturnType<typeof useFields>;
