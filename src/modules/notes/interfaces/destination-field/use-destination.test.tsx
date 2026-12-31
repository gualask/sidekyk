// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { renderHook } from '@/shared/testing/render-hook';
import { MoveTargetsProvider } from '../../application/move-targets';
import { type NotesPort, NotesProvider } from '../../application/notes.port';
import { chipsPlace, type MoveSubject, typed } from '../../domain/destination';
import { useChoice } from './use-choice';
import { useDestination } from './use-destination';

const avatar = { color: 1, letters: null };
const SHOP: ProjectInfo = { id: 'shop', name: 'shop', folders: [], avatar };
const IDEAS: ProjectInfo = { id: 'ideas', name: 'Ideas', folders: [], avatar };
const GENERAL = { id: 'g', name: 'General' };
const FOR_IDEAS: MoveSubject = { kind: 'new', book: 'ideas', list: null };

const port = {
    getNotes: async () => ({ lists: [GENERAL], notes: [], openList: 'g' }),
} as unknown as NotesPort;

/** The destination of a card for Ideas in a box just open, the projects at first `known`. */
function boxOpen(known: readonly ProjectInfo[]) {
    let tell: (projects: readonly ProjectInfo[]) => void = () => undefined;
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => {
        const [projects, setProjects] = useState(known);
        tell = setProjects;
        return (
            <QueryClientProvider client={client}>
                <NotesProvider value={port}>
                    <MoveTargetsProvider value={{ projects, rank: async () => [] }}>
                        {children}
                    </MoveTargetsProvider>
                </NotesProvider>
            </QueryClientProvider>
        );
    };
    const { result } = renderHook(
        () => {
            const destination = useDestination(FOR_IDEAS);
            return { destination, choice: useChoice(true, destination) };
        },
        { wrapper },
    );
    return {
        place: () => chipsPlace(result.current.destination.state),
        choice: () => result.current.choice,
        type: (text: string) =>
            act(() => result.current.destination.setState((state) => typed(state, text))),
        tell: (projects: readonly ProjectInfo[]) => act(() => tell(projects)),
    };
}

describe('where a new card goes', () => {
    const general = { to: 'ideas', list: { kind: 'list', id: 'g' }, name: 'Ideas' };

    it('starts on its project, on the list that opens on', async () => {
        const { place } = boxOpen([SHOP, IDEAS]);
        await vi.waitFor(() => expect(place()).toMatchObject(general));
    });

    it('even when the project, just made, is told after the box opened', async () => {
        const { place, tell } = boxOpen([SHOP]);
        expect(place()).toBeNull();
        tell([SHOP]);
        tell([SHOP, IDEAS]);
        await vi.waitFor(() => expect(place()).toMatchObject(general));
    });

    it('goes back there from a choice given up, whatever was told meanwhile', async () => {
        const { place, choice, type, tell } = boxOpen([SHOP, IDEAS]);
        await vi.waitFor(() => expect(place()).toMatchObject(general));
        act(() => choice().start());
        type('zz');
        tell([IDEAS]);
        expect(place()).toMatchObject({ to: 'ideas', list: { kind: 'open' } });
        act(() => choice().end());
        await vi.waitFor(() => expect(place()).toMatchObject(general));
    });
});
