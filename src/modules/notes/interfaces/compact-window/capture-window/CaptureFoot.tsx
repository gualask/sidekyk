import type { RefObject } from 'react';
import { useTranslation } from '@/shared/i18n';
import { KeyHint } from '@/shared/ui/KeyCaps';
import { useNotes } from '../../../application/notes.queries';
import type { CaptureDraft } from '../../../domain/capture-draft';
import { contentOf, noteTitle } from '../../../domain/notes';
import type { NotePart } from '../../../domain/notes.types';
import { ChoosingKeys, CompactDestination } from '../../destination-field/CompactDestination';
import type { Choice } from '../../destination-field/use-choice';
import type { Destination } from '../../destination-field/use-destination';

/**
 * Below the draft, where it goes: the note or the sub-task it adds to, or the destination field
 * (`CompactDestination`); then the keys the window takes.
 */
export function CaptureFoot({
    draft,
    destination,
    choice,
    where,
    onWrite,
    onText,
}: {
    draft: CaptureDraft;
    destination: Destination;
    choice: Choice;
    /** The destination field. */
    where: RefObject<HTMLInputElement | null>;
    onWrite: () => void;
    /** Back to the draft's text. */
    onText: () => void;
}) {
    const { book, target } = draft.destination;
    return (
        <div className="dialog-foot items-center py-2">
            {target.kind === 'part' ? (
                <PartName book={book} part={target.part} />
            ) : (
                <CompactDestination
                    destination={destination}
                    choice={choice}
                    input={where}
                    onWrite={onWrite}
                    onBack={onText}
                />
            )}
            <CaptureKeys choosing={choice.choosing} where={target.kind === 'new'} />
        </div>
    );
}

/** What a draft adds to, by its title, or by what it is without one. */
function PartName({ book, part }: { book: string; part: NotePart }) {
    const { t } = useTranslation();
    const { data } = useNotes(book);
    const title = noteTitle(contentOf(data ?? [], part)?.text ?? '');
    const kind = part.subtask === null ? 'common.note' : 'subtasks.subtask';
    return (
        <span className="min-w-0 flex-1 truncate text-xs text-ui-text-secondary">
            {t('notes.captureInto', { title: title || t(kind) })}
        </span>
    );
}

/**
 * The keys the capture window takes, as the focus is in the draft or on its destination (`where`:
 * a field to choose it).
 */
function CaptureKeys({ choosing, where }: { choosing: boolean; where: boolean }) {
    const { t } = useTranslation();
    if (choosing) return <ChoosingKeys />;
    return (
        <>
            <span>
                <KeyHint text={t('quickNote.add')} keys={{ enter: 'Enter' }} />
            </span>
            <span>
                <KeyHint text={t('notes.captureKeys')} keys={{ keys: 'Mod+Enter' }} />
            </span>
            {where ? (
                <span>
                    <KeyHint text={t('quickNote.where')} keys={{ tab: 'Tab' }} />
                </span>
            ) : null}
            <span>
                <KeyHint text={t('common.escCloses')} keys={{ esc: 'Escape' }} />
            </span>
        </>
    );
}
