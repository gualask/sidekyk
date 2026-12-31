// @vitest-environment happy-dom
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectFolder } from '@/shared/projects/project-info';
import { Gate } from '@/shared/testing/gate';
import { Probe } from '@/shared/testing/probe';
import { projectFolderWrapper } from '../testing';
import { useFolderKind, useProjectKind } from './folder-kind';
import { useRepositorySummaries } from './snapshot';

const API: ProjectFolder = { id: 'api', kind: 'local', root: '/dev/api' };
const WEB: ProjectFolder = { id: 'web', kind: 'local', root: '/dev/web' };

/** `api` is gone; each answer takes a moment, as over the backend's channel. */
async function apiGone<T>(folderId: string, answer: T): Promise<T> {
    await new Promise((answered) => setTimeout(answered, 1));
    if (folderId === API.id) throw { code: 'folder_missing', message: 'not there' };
    return answer;
}

/** Tells each time what it is beside comes on screen. */
function useMounts(onMount: () => void) {
    useEffect(() => onMount(), [onMount]);
}

/**
 * How many times what shows only once `useDecision` waits no more, and calls `useShown`, came on
 * screen, up to 60 ms after the first: long enough for dozens of reads. Without React's `act`, which
 * would hold every render back until the end.
 */
async function timesShown(
    useDecision: () => { waiting: boolean },
    useShown: () => unknown,
): Promise<number> {
    const Wrapper = projectFolderWrapper({
        getFolderKind: (folderId) => apiGone(folderId, 'repository' as const),
        getSummary: (folderId) => apiGone(folderId, { branch: null, totals: null } as never),
    });
    const onMount = vi.fn();
    const root = createRoot(document.createElement('div'));
    root.render(
        <Wrapper>
            <Gate hook={useDecision}>
                <Probe hook={useShown} props={undefined} result={{ current: undefined }} />
                <Probe hook={useMounts} props={onMount} result={{ current: undefined }} />
            </Gate>
        </Wrapper>,
    );
    await vi.waitFor(() => expect(onMount).toHaveBeenCalled());
    await new Promise((passed) => setTimeout(passed, 60));
    root.unmount();
    return onMount.mock.calls.length;
}

describe('a folder whose kind cannot be read', () => {
    it('keeps its panel on screen while the panel reads the kind again', async () => {
        const shown = await timesShown(
            () => useFolderKind(API),
            () => useFolderKind(API),
        );
        expect(shown).toBe(1);
    });

    it('keeps the summary on the row of a project of several folders', async () => {
        const folders = [API, WEB];
        const shown = await timesShown(
            () => useProjectKind(folders),
            () => useRepositorySummaries(folders),
        );
        expect(shown).toBe(1);
    });
});
