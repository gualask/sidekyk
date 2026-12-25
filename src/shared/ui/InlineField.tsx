import { type ComponentProps, useEffect, useRef } from 'react';

/**
 * A value typed in place, such as a name being given: focused and selected as it shows; `↵` or
 * leaving it keeps what was typed, `Esc` drops it (before the workspace's keys, which would only
 * blur it). It ends once.
 */
export function InlineField({
    initial,
    onEnd,
    ...input
}: {
    initial: string;
    /**
     * What was typed, or null when dropped; `left` when the focus went elsewhere, else a key ended
     * it, and the caller may move the focus.
     */
    onEnd: (value: string | null, left: boolean) => void;
} & Omit<ComponentProps<'input'>, 'defaultValue' | 'value' | 'onKeyDown' | 'onBlur' | 'ref'>) {
    const field = useRef<HTMLInputElement>(null);
    const ended = useRef(false);
    const end = (value: string | null, left: boolean) => {
        if (ended.current) return;
        ended.current = true;
        onEnd(value, left);
    };
    useEffect(() => {
        field.current?.focus();
        field.current?.select();
    }, []);
    return (
        <input
            {...input}
            ref={field}
            defaultValue={initial}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    end(event.currentTarget.value, false);
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    end(null, false);
                }
            }}
            onBlur={(event) => end(event.currentTarget.value, true)}
        />
    );
}
