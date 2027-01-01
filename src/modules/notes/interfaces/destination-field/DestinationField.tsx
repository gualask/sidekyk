import { Autocomplete } from '@base-ui/react/autocomplete';
import { IconX } from '@tabler/icons-react';
import type { ComponentProps, RefObject } from 'react';
import { useTranslation } from '@/shared/i18n';
import { hasModifier } from '@/shared/platform/shortcut';
import { PickerField } from '@/shared/ui/PickerDialog';
import { type MoveBook, type MoveState, typed } from '../../domain/destination';
import { INBOX_BOOK } from '../../domain/notes.types';
import { Suggestions, SuggestionsPopup } from './Suggestions';
import type { Destination } from './use-destination';

/** The field with its chip taken away. */
const NOTHING_TYPED: MoveState = { kind: 'typing', query: '' };

/** A key pressed in the field, as Base UI gives it. */
type FieldKeyEvent = Parameters<NonNullable<ComponentProps<typeof PickerField>['onKeyDown']>>[0];

/**
 * The field that chooses a book for something, as Move and a new note have it: the one chosen, as a
 * chip, or what is typed, the suggestions ranked as the palette ranks names. For a note being
 * written `Tab` makes the suggestion chosen a chip, and with none leaves the field; Backspace takes
 * the chip away, as × does; typing over it chooses again in its place. `↵` calls `onEnter` with the
 * suggestion chosen, if any. The suggestions show under the field, always (a dialog), or in a popup
 * by it while `popup` says (a compact bar).
 */
export function DestinationField({
    destination,
    input,
    label,
    popup = null,
    place,
    onEnter,
    onEscape,
    onFocus,
    onBlur,
}: {
    destination: Destination;
    input: RefObject<HTMLInputElement | null>;
    label: string;
    /** Null: the suggestions under the field, always; else in a popup above it, while true. */
    popup?: boolean | null;
    /** The field's margins, when not under a dialog's title. */
    place?: string;
    onEnter: (book: MoveBook | null) => void;
    /** `Esc` in the field, if it takes it (else the dialog's). */
    onEscape?: () => void;
    onFocus?: () => void;
    onBlur?: () => void;
}) {
    const { t } = useTranslation();
    const { subject, chosen, query, setState, rows } = destination;
    // from the Inbox a note goes to a project alone
    const projectsOnly = subject.kind === 'note' && subject.book === INBOX_BOOK;
    const list = (
        <Suggestions destination={destination} inline={popup === null} onEnter={onEnter} />
    );

    return (
        <Autocomplete.Root
            // a popup shows only with something to choose
            open={popup === null || (popup && rows.length > 0)}
            inline={popup === null}
            items={rows}
            filter={null}
            value={query}
            onValueChange={(next) => setState((current) => typed(current, next))}
            itemToStringValue={(book: MoveBook) => book.name}
            autoHighlight
            onItemHighlighted={(book) => destination.setHighlighted(book ?? null)}
        >
            <PickerField
                place={place}
                pending={destination.pending}
                before={
                    chosen ? (
                        <Chip
                            name={chosen.name}
                            onRemove={() => {
                                setState(NOTHING_TYPED);
                                input.current?.focus();
                            }}
                        />
                    ) : null
                }
                ref={input}
                aria-label={label}
                // what to type, while its suggestions can show
                placeholder={
                    popup === false
                        ? undefined
                        : t(projectsOnly ? 'notes.moveToProject' : 'notes.moveToBook')
                }
                onFocus={onFocus}
                onBlur={onBlur}
                onKeyDown={(event) => fieldKey(event, destination, onEnter, onEscape)}
            />
            {popup === null ? list : <SuggestionsPopup>{list}</SuggestionsPopup>}
        </Autocomplete.Root>
    );
}

/** A key in the field: `Tab`, Backspace, `↵` and `Esc` (if the field takes it), unmodified. */
function fieldKey(
    event: FieldKeyEvent,
    destination: Destination,
    onEnter: (book: MoveBook | null) => void,
    onEscape: (() => void) | undefined,
) {
    const { subject, chosen, setState, highlighted } = destination;
    if (hasModifier(event)) return;
    if (event.key === 'Tab' && !event.shiftKey) {
        if (subject.kind !== 'new' || !highlighted) return;
        event.preventDefault();
        setState({ kind: 'chosen', book: highlighted });
    } else if (event.key === 'Backspace') {
        if (!chosen) return;
        event.preventDefault();
        setState(NOTHING_TYPED);
    } else if (event.key === 'Enter') {
        // one way for every ↵: with a row chosen or not
        event.preventDefault();
        event.preventBaseUIHandler();
        onEnter(highlighted);
    } else if (event.key === 'Escape' && onEscape) {
        // the field's alone: a dialog around it (a new card's box) stays open
        event.preventDefault();
        event.preventBaseUIHandler();
        event.stopPropagation();
        onEscape();
    }
}

/**
 * A choice made, as a chip, its name cut short where the field has no more room; × takes it away.
 * Out of the Tab order: Tab completes.
 */
function Chip({ name, onRemove }: { name: string; onRemove: () => void }) {
    const { t } = useTranslation();
    return (
        <span className="chip min-w-0 gap-0.5 pr-0.5" title={name}>
            <span className="max-w-[180px] truncate">{name}</span>
            <button
                type="button"
                tabIndex={-1}
                className="btn-icon h-5 w-5 shrink-0"
                aria-label={t('notes.moveUnchip', { name })}
                // the field keeps the focus
                onMouseDown={(event) => event.preventDefault()}
                onClick={onRemove}
            >
                <IconX size={12} />
            </button>
        </span>
    );
}
