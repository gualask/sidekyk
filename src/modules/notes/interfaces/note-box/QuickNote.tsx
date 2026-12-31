import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { hasModifier } from '@/shared/platform/shortcut';
import { KeyHint } from '@/shared/ui/KeyCaps';
import { type AddNote, useNoteActions } from '../../application/note-actions/note-actions';
import { type MoveSubject, moveOf } from '../../domain/destination';
import { INBOX_BOOK } from '../../domain/notes.types';
import { ChoosingKeys, CompactDestination } from '../destination-field/CompactDestination';
import { useChoice } from '../destination-field/use-choice';
import { useDestination } from '../destination-field/use-destination';
import { NoteField } from '../NoteField';
import { PendingList } from '../note-images/PendingList';
import { useImageDrops } from '../use-image-drops';
import { NO_DRAFT, useNoteDraft } from '../use-note-draft';

/** What the quick note writes: a new note, for the Inbox unless its destination says otherwise. */
const NEW_NOTE: MoveSubject = { kind: 'new', book: INBOX_BOOK, list: null };

/**
 * The quick note: the window shrunk to a note's text, over any app, and below it where it goes
 * (`CompactDestination`). `↵` in the note adds it and closes, as a paste into the empty note does;
 * images pasted or dropped after text wait for `↵`. `Tab` goes to the destination, `⇧Tab` back;
 * there `↵` without a suggestion adds the note. It goes into the Inbox, then where its destination
 * says, as Move moves it (a list to make is made there); Undo leaves it in the Inbox. `Esc` in the
 * note closes, keeping what was typed and where it goes for the next time; a note added starts the
 * next one for the Inbox. In a window larger than itself (full screen) it sits in the middle.
 */
export function QuickNote({ open, onDone }: { open: boolean; onDone: () => void }) {
    const { t } = useTranslation();
    const box = useRef<HTMLElement>(null);
    const field = useRef<HTMLTextAreaElement>(null);
    const where = useRef<HTMLInputElement>(null);
    const destination = useDestination(NEW_NOTE);
    const choice = useChoice(open, destination);
    const actions = useNoteActions(INBOX_BOOK);
    /** Adds the note to the Inbox, then sends it where its destination says. */
    const add: AddNote = async (text, images) => {
        const list = { kind: 'open' } as const;
        const added = await actions.addNote({ list, text, images });
        if (added.note) {
            // the destination as it was when the note was sent; none for the Inbox, where it is
            const move = moveOf(NEW_NOTE, destination.state, undefined);
            if (move) void actions.moveNote(added.note, move, { added: true });
            destination.reset();
            onDone();
        }
        return added;
    };
    const draft = useNoteDraft(useState(NO_DRAFT), add);
    useImageDrops(box, (images) => draft.take([images]));
    useEffect(() => {
        if (open) field.current?.focus();
    }, [open]);

    return (
        <main
            className={`h-screen w-screen items-center justify-center bg-ui-bg font-sans ${
                open ? 'flex' : 'hidden'
            }`}
            // the layout, hidden under the note, keeps its window keys: the note's are its own
            onKeyDown={(event) => event.stopPropagation()}
        >
            {/* the window's size as the backend makes it (`compact_window/frame.rs`), for a larger one */}
            <section
                ref={box}
                className="flex h-[min(100vh,168px)] w-full max-w-[560px] flex-col bg-ui-surface min-[600px]:rounded-xl"
            >
                <div className="flex min-h-0 flex-1 flex-col px-4 pt-3.5 pb-2">
                    <NoteField
                        {...draft.field}
                        field={field}
                        placeholder={t('quickNote.placeholder')}
                        aria-label={t('notes.note')}
                        className="min-h-0 flex-1 bg-transparent text-[15px]/[1.5] text-ui-text"
                        onKeyDown={(event) =>
                            noteKey(
                                event,
                                onDone,
                                () => where.current?.focus(),
                                draft.field.onKeyDown,
                            )
                        }
                    />
                    <PendingList pending={draft.pending} onDrop={draft.drop} />
                </div>
                <div className="dialog-foot items-center py-2">
                    <CompactDestination
                        destination={destination}
                        choice={choice}
                        input={where}
                        // a note written goes; else it is written next, there
                        onWrite={() => {
                            if (draft.written) draft.submit();
                            else field.current?.focus();
                        }}
                        onBack={() => field.current?.focus()}
                    />
                    <QuickNoteKeys choosing={choice.choosing} />
                </div>
            </section>
        </main>
    );
}

/** A key in the note: `Esc` closes, `Tab` goes to the destination, the rest is the draft's. */
function noteKey(
    event: KeyboardEvent<HTMLTextAreaElement>,
    onClose: () => void,
    onWhere: () => void,
    onOther: (event: KeyboardEvent<HTMLTextAreaElement>) => void,
) {
    if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
    } else if (event.key === 'Tab' && !hasModifier(event) && !event.shiftKey) {
        // past the images waiting
        event.preventDefault();
        onWhere();
    } else onOther(event);
}

/** The keys the quick note takes, as the focus is in the note or on its destination. */
function QuickNoteKeys({ choosing }: { choosing: boolean }) {
    const { t } = useTranslation();
    if (choosing) return <ChoosingKeys />;
    return (
        <>
            <span>
                <KeyHint text={t('quickNote.add')} keys={{ enter: 'Enter' }} />
            </span>
            <span>
                <KeyHint text={t('quickNote.newLine')} keys={{ keys: 'Shift+Enter' }} />
            </span>
            <span>
                <KeyHint text={t('quickNote.where')} keys={{ tab: 'Tab' }} />
            </span>
            <span>
                <KeyHint text={t('common.escCloses')} keys={{ esc: 'Escape' }} />
            </span>
        </>
    );
}
