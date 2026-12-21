/** One of the segments: its value, its words, and what its tooltip says, if anything. */
export interface Segment<V extends string> {
    value: V;
    label: string;
    title?: string;
}

/**
 * A choice among a few, as segments (`.seg`): plain buttons, so Base UI stays out of the first
 * paint of what shows them.
 */
export function Segments<V extends string>({
    label,
    options,
    value,
    onChange,
}: {
    /** What the choice is about, for assistive technology. */
    label: string;
    options: readonly Segment<V>[];
    value: V;
    onChange: (value: V) => void;
}) {
    return (
        <fieldset className="seg" aria-label={label}>
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    className="seg-item py-0.5 font-semibold"
                    title={option.title}
                    aria-pressed={option.value === value}
                    data-checked={option.value === value ? '' : undefined}
                    onClick={() => {
                        if (option.value !== value) onChange(option.value);
                    }}
                >
                    {option.label}
                </button>
            ))}
        </fieldset>
    );
}
