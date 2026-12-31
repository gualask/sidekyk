import { useTranslation } from '@/shared/i18n';
import type { NoteStatus } from '../../../domain/notes.types';
import { REVIEW_REASONS } from '../../../domain/status';
import { Tag } from './Tag';

/** The fills are mixed with the card's, on which the soft tokens, made for the panel's, do not show. */
const TO_CONFIRM = 'bg-ui-success/15 text-ui-success-soft-text';
const QUESTION = 'bg-ui-accent/15 text-ui-accent-on-soft';

/** Why a note is in Review; nothing in the other columns. */
export function ReviewTag({ status }: { status: NoteStatus }) {
    const { t } = useTranslation();
    const reason = REVIEW_REASONS[status];
    if (!reason) return null;
    return <Tag className={status === 'question' ? QUESTION : TO_CONFIRM}>{t(reason)}</Tag>;
}
