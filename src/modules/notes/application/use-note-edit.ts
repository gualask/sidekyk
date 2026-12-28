import { useEffect, useState } from 'react';
import { INBOX_BOOK } from '../domain/notes.types';
import { changeQueue } from './change-queue';
import { useNotesPort } from './notes.port';

/** Register before accepting text. On unmount the text-saving effect enqueues
 * its final save synchronously, before the token can be released. */
export function useNoteEdit(book: string, id: string, mcpEnabled: boolean) {
    const register = mcpEnabled && book !== INBOX_BOOK;
    const port = useNotesPort();
    const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting');
    useEffect(() => {
        if (!register) return;
        let live = true;
        setState('starting');
        const registered = port.beginEdit(book, id).catch(() => null);
        void registered.then((token) => {
            if (live) setState(token ? 'ready' : 'failed');
        });
        return () => {
            live = false;
            void registered.then(async (token) => {
                if (!token) return;
                await changeQueue(book).drained();
                // A replacement page also retires this page's outstanding tokens.
                await port.endEdit(token).catch(() => undefined);
            });
        };
    }, [port, book, id, register]);
    return register ? state : 'ready';
}
