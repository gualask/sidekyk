import { errorToast } from '@/shared/ui/toasts';
import type { Move } from '../../domain/destination';
import { openListOf } from '../../domain/notes';
import type { ListTarget, NoteList } from '../../domain/notes.types';
import { notesKey, notesQuery } from '../notes.queries';
import type { BookChanges } from './book-changes';

/** Makes a list, last and open, as the backend does; undefined when it failed (a toast says why). */
function makeList({ book, port, update, send, i18n }: BookChanges, name: string) {
    return send(
        i18n.t('notes.addListFailed'),
        () => port.addList(book, name),
        (list) =>
            update((notes) => ({
                ...notes,
                lists: [...notes.lists, list],
                openList: list.id,
            })),
    );
}

/**
 * The list a new note goes into: the one given, the one its book opens on, or one made now;
 * undefined when it failed (a toast says why). Asked before the note's own change, never within it:
 * reading a book waits for its changes to end.
 */
export async function listFor(
    changes: BookChanges,
    target: ListTarget,
): Promise<string | undefined> {
    if (target.kind === 'list') return target.id;
    if (target.kind === 'new') return (await makeList(changes, target.name))?.id;
    const { book, port, client, showToast, i18n } = changes;
    try {
        return openListOf(await client.fetchQuery(notesQuery(port, book))).id;
    } catch (error) {
        showToast(errorToast(i18n.t('notes.addFailed'), error, i18n));
        return undefined;
    }
}

/** The changes to a book's lists: each with its notes, as `useNoteActions` makes them. */
export function listActions(changes: BookChanges) {
    const { book, port, client, current, update, reread, forget, send, showToast, i18n } = changes;
    const { t } = i18n;

    /** Takes a list and its notes off the screen, unless it is the last; whether it did. */
    const dropList = (id: string) => {
        const before = current();
        if (!before || before.lists.length < 2) return false;
        const rest = before.lists.filter((l) => l.id !== id);
        update((notes) => ({
            lists: rest,
            notes: notes.notes.filter((n) => n.list !== id),
            openList: notes.openList === id ? rest[0].id : notes.openList,
        }));
        return true;
    };

    return {
        /** Moves a list with its notes to another project; Undo brings it back as it was. */
        moveList: async (id: string, { to, name }: Move) => {
            if (!dropList(id)) return;
            const moved = await send(t('notes.moveListFailed'), () => port.moveList(book, id, to));
            if (!moved) return;
            forget(moved.to);
            showToast({
                title: t('notes.moved', { name }),
                action: {
                    label: t('notes.undo'),
                    // its notes come back as stored: read again
                    run: () =>
                        void send(t('notes.undoFailed'), () => port.unmoveList(moved), reread).then(
                            () => forget(moved.to),
                        ),
                },
            });
        },
        addList: (name: string) => makeList(changes, name),
        listFor: (target: ListTarget) => listFor(changes, target),
        /** Whether a list is the one its book shows. */
        isListOpen: (id: string) => {
            const notes = current();
            return notes !== undefined && openListOf(notes).id === id;
        },
        renameList: async (id: string, name: string) => {
            const rename = (list: NoteList) =>
                update((notes) => ({
                    ...notes,
                    lists: notes.lists.map((l) => (l.id === id ? list : l)),
                }));
            rename({ id, name });
            await send(t('notes.renameListFailed'), () => port.renameList(book, id, name), rename);
        },
        /** Deletes a list with its notes; the toast brings them all back. */
        deleteList: async (id: string) => {
            if (!dropList(id)) return;
            const deleted = await send(t('notes.deleteListFailed'), () =>
                port.deleteList(book, id),
            );
            if (!deleted) return;
            const count = deleted.notes.length;
            showToast({
                title: t('notes.listDeleted', { list: deleted.list.name }),
                description: count ? i18n.tp('notes.listDeletedNotes', count) : '',
                action: {
                    label: t('notes.undo'),
                    run: () =>
                        void send(
                            t('notes.undoFailed'),
                            () => port.restoreList(book, deleted),
                            (restored) => client.setQueryData(notesKey(book), restored),
                        ),
                },
            });
        },
        openList: (id: string) => {
            update((notes) => ({ ...notes, openList: id }));
            void send(t('notes.openListFailed'), () => port.openList(book, id));
        },
    };
}
