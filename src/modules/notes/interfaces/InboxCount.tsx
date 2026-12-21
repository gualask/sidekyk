import { useTranslation } from '@/shared/i18n';
import { useOpenNotes } from '../application/notes.queries';
import { INBOX_BOOK } from '../domain/notes.types';

/** How many notes wait in the Inbox, on its row at all projects; muted when none. */
export function InboxCount() {
    const count = useOpenNotes(INBOX_BOOK).data;
    const { tp } = useTranslation();
    if (count === undefined) return null;
    return (
        <span className={`text-xs ${count > 0 ? 'text-ui-text-secondary' : 'text-ui-text-muted'}`}>
            {tp('inbox.count', count)}
        </span>
    );
}
