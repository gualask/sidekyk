// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode, useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { renderHook } from '@/shared/testing/render-hook';
import { MoveTargetsProvider } from '../../application/move-targets';
import { type MoveSubject, typed } from '../../domain/destination';
import { useChoice } from './use-choice';
import { useDestination } from './use-destination';

const avatar = { color: 1, letters: null };
const SHOP: ProjectInfo = { id: 'shop', name: 'shop', folders: [], avatar };
const IDEAS: ProjectInfo = { id: 'ideas', name: 'Ideas', folders: [], avatar };
const FOR_IDEAS: MoveSubject = { kind: 'new', book: 'ideas' };

/** The destination of a card for Ideas in a box just open, the projects at first `known`. */
function boxOpen(known: readonly ProjectInfo[]) {
    let tell: (projects: readonly ProjectInfo[]) => void = () => undefined;
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => {
        const [projects, setProjects] = useState(known);
        tell = setProjects;
        return (
            <QueryClientProvider client={client}>
                <MoveTargetsProvider value={{ projects, rank: async () => [] }}>
                    {children}
                </MoveTargetsProvider>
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
        book: () => result.current.destination.chosen?.name ?? null,
        choice: () => result.current.choice,
        type: (text: string) =>
            act(() => result.current.destination.setState((state) => typed(state, text))),
        tell: (projects: readonly ProjectInfo[]) => act(() => tell(projects)),
    };
}

describe('where a new card goes', () => {
    it('starts on its project, even one just made, told after the box opened', () => {
        const { book, tell } = boxOpen([SHOP]);
        expect(book()).toBeNull();
        tell([SHOP]);
        tell([SHOP, IDEAS]);
        expect(book()).toBe('Ideas');
    });

    it('goes back there from a choice given up, whatever was told meanwhile', () => {
        const { book, choice, type, tell } = boxOpen([SHOP, IDEAS]);
        expect(book()).toBe('Ideas');
        act(() => choice().start());
        type('zz');
        tell([IDEAS]);
        expect(book()).toBeNull();
        act(() => choice().end());
        expect(book()).toBe('Ideas');
    });
});
