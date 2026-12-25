import type { MoveSubject } from '../../domain/destination';
import { INBOX_BOOK } from '../../domain/notes.types';
import { NoteBox } from './NoteBox';

/** What the quick note writes: a new note, for the Inbox unless its destination says otherwise. */
const NEW_NOTE: MoveSubject = { kind: 'new', book: INBOX_BOOK };

/**
 * The quick note: the window shrunk to a note's box (`NoteBox`), over any app, the note for the
 * Inbox unless its destination says otherwise. Closed, it keeps what was typed and where it goes
 * for the next time; Undo puts a note moved back into the Inbox. In a window larger than itself
 * (full screen) it sits in the middle.
 */
export function QuickNote({ open, onDone }: { open: boolean; onDone: () => void }) {
    return (
        <main
            className={`h-screen w-screen items-center justify-center bg-ui-bg font-sans ${
                open ? 'flex' : 'hidden'
            }`}
            // the layout, hidden under the note, keeps its window keys: the note's are its own
            onKeyDown={(event) => event.stopPropagation()}
        >
            {/* the window's size as the backend makes it (`compact_window/frame.rs`), for a larger one */}
            <NoteBox
                subject={NEW_NOTE}
                open={open}
                fresh={false}
                undo="back"
                className="h-[min(100vh,168px)] w-full max-w-[560px] min-[600px]:rounded-xl"
                onDone={onDone}
            />
        </main>
    );
}
