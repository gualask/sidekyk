// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { NoteActions } from '../../../application/note-actions/note-actions';
import { type NoteReferences, NoteReferencesProvider } from '../../../application/note-references';
import { type NotesPort, NotesProvider } from '../../../application/notes.port';
import { testNote } from '../../../domain/testing';
import { NoteCard } from './NoteCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOTE = testNote('a', { text: 'Buy bulbs' });
const COLUMNS = ['todo', 'review'] as const;

/** A card in one of two columns, and a field beside them; `move` takes it to the other. */
function board() {
    const page = document.body.appendChild(document.createElement('div'));
    const root = createRoot(page);
    const client = new QueryClient();
    // no answer yet: the card shows without the capture
    const port = { canCapture: () => new Promise(() => undefined) } as unknown as NotesPort;
    const references = { filesOf: () => null } as unknown as NoteReferences;
    const shared = { closeWhole: { current: null }, focused: { current: null } };
    const show = (shown: (typeof COLUMNS)[number]) =>
        act(() =>
            root.render(
                <QueryClientProvider client={client}>
                    <NotesProvider value={port}>
                        <NoteReferencesProvider value={references}>
                            {COLUMNS.map((column) => (
                                <section key={column} data-column={column}>
                                    {column === shown ? (
                                        <NoteCard
                                            {...shared}
                                            book="shop"
                                            note={NOTE}
                                            flash={null}
                                            actions={{} as NoteActions}
                                            copied={null}
                                            order={null}
                                            onNest={null}
                                            dropping={false}
                                            onOpen={() => undefined}
                                            onCopy={() => undefined}
                                            onMove={() => undefined}
                                        />
                                    ) : null}
                                </section>
                            ))}
                            <input />
                        </NoteReferencesProvider>
                    </NotesProvider>
                </QueryClientProvider>,
            ),
        );
    const find = (what: string) => page.querySelector<HTMLElement>(what);
    return {
        show,
        find,
        focus: (what: string) => act(() => find(what)?.focus()),
    };
}

describe('NoteCard', () => {
    afterEach(() => document.body.replaceChildren());

    it('keeps the focus in another column, on its ⋯', () => {
        const { show, focus, find } = board();
        show('todo');
        focus('article button');
        show('review');
        const menu = find('[data-column="review"] [aria-haspopup="menu"]');
        expect(menu).not.toBeNull();
        expect(document.activeElement).toBe(menu);
    });

    it('takes no focus there without having had it, nor from what has it by then', () => {
        const { show, focus, find } = board();
        show('todo');
        show('review');
        expect(document.activeElement).toBe(document.body);
        focus('article button');
        focus('input');
        show('todo');
        expect(document.activeElement).toBe(find('input'));
    });
});
