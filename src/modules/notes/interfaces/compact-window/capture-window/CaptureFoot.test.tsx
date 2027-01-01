// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { type NotesPort, NotesProvider } from '../../../application/notes.port';
import { notesKey } from '../../../application/notes.queries';
import { newDraft } from '../../../domain/capture-draft';
import { ownPart } from '../../../domain/notes';
import type { NotePart } from '../../../domain/notes.types';
import { testNote } from '../../../domain/testing';
import type { Choice } from '../../destination-field/use-choice';
import type { Destination } from '../../destination-field/use-destination';
import { CaptureFoot } from './CaptureFoot';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOTES = [
    testNote('titled', { text: 'Buy bulbs' }),
    testNote('images', {
        text: '',
        subtasks: [{ id: 'part', text: '', status: 'todo', images: [] }],
    }),
];

/** What is said below a draft that adds to a part of a note. */
function said(part: NotePart): string {
    const page = document.createElement('div');
    const root = createRoot(page);
    const client = new QueryClient();
    client.setQueryData(notesKey('shop'), NOTES);
    const destination = { book: 'shop', target: { kind: 'part', part } } as const;
    const crop = { crop: 'c', width: 1, height: 1 };
    act(() =>
        root.render(
            <QueryClientProvider client={client}>
                <NotesProvider value={{} as NotesPort}>
                    <CaptureFoot
                        draft={newDraft(destination, null, crop)}
                        destination={{} as Destination}
                        choice={{ choosing: false } as Choice}
                        where={{ current: null }}
                        onWrite={() => undefined}
                        onText={() => undefined}
                    />
                </NotesProvider>
            </QueryClientProvider>,
        ),
    );
    return page.textContent;
}

it('names what a draft adds to by its title, or by what it is without one', () => {
    expect(said(ownPart('titled'))).toContain('Adding to “Buy bulbs”');
    expect(said(ownPart('images'))).toContain('Adding to “Note”');
    expect(said({ note: 'images', subtask: 'part' })).toContain('Adding to “Sub-task”');
});
