import { useTranslation } from '@/shared/i18n';
import { InlineField } from '@/shared/ui/InlineField';

/** The longest list name, as the backend keeps it (`MAX_LIST_NAME` in `book/lists.rs`). */
const MAX_LIST_NAME = 200;

/** A list's name being typed in a chip's place: `↵` or leaving keeps it, `Esc` drops it. */
export function NameField({
    initial,
    onEnd,
}: {
    initial: string;
    onEnd: (name: string | null) => void;
}) {
    const { t } = useTranslation();
    return (
        <InlineField
            initial={initial}
            onEnd={(name) => onEnd(name?.trim() || null)}
            spellCheck={false}
            placeholder={t('notes.listName')}
            aria-label={t('notes.listName')}
            maxLength={MAX_LIST_NAME}
            className="h-7 w-44 shrink-0 rounded-md border border-ui-accent bg-ui-surface px-2.5 text-[13px] outline-none"
        />
    );
}
