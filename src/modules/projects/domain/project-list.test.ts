import { describe, expect, it } from 'vitest';
import type { ProjectInfo } from '@/shared/projects/project-info';
import { neighbourProject, neighbourRow } from './project-list';

const project = (name: string): ProjectInfo => ({
    id: `/p/${name}`,
    name,
    // a name in capitals is a project without folder
    folders:
        name === name.toUpperCase()
            ? []
            : [{ id: `/p/${name}`, kind: 'local', root: `/p/${name}` }],
    avatar: { color: 1, letters: null },
});
const list = (active: string | null, ...names: string[]) => ({
    projects: names.map(project),
    active: active ? `/p/${active}` : null,
});

describe('neighbourRow', () => {
    const rows = list(null, 'a', 'b');

    it('steps from the Inbox through the projects, in their order', () => {
        expect(neighbourRow(rows, null, 1, false)).toBe('/p/a');
        expect(neighbourRow(rows, '/p/a', 1, false)).toBe('/p/b');
        expect(neighbourRow(rows, '/p/a', -1, false)).toBeNull();
    });

    it('stops at either end, or goes round', () => {
        expect(neighbourRow(rows, '/p/b', 1, false)).toBeUndefined();
        expect(neighbourRow(rows, null, -1, false)).toBeUndefined();
        expect(neighbourRow(rows, '/p/b', 1, true)).toBeNull();
        expect(neighbourRow(rows, null, -1, true)).toBe('/p/b');
    });

    it('has the Inbox alone without projects', () => {
        expect(neighbourRow(list(null), null, 1, true)).toBeNull();
        expect(neighbourRow(list(null), null, 1, false)).toBeUndefined();
    });

    it('starts from the Inbox from a row gone', () => {
        expect(neighbourRow(rows, '/p/gone', 1, false)).toBe('/p/a');
    });
});

describe('neighbourProject', () => {
    it('steps through the projects with a folder, going round at either end', () => {
        expect(neighbourProject(list('a', 'a', 'b', 'c'), 1)).toBe('/p/b');
        expect(neighbourProject(list('c', 'a', 'b', 'c'), 1)).toBe('/p/a');
        expect(neighbourProject(list('a', 'a', 'b', 'c'), -1)).toBe('/p/c');
    });

    it('skips the projects without folder', () => {
        expect(neighbourProject(list('a', 'a', 'B', 'c'), 1)).toBe('/p/c');
        expect(neighbourProject(list('c', 'a', 'B', 'c'), 1)).toBe('/p/a');
    });

    it('has nowhere to go with fewer than two projects with a folder', () => {
        expect(neighbourProject(list('a', 'a'), 1)).toBeNull();
        expect(neighbourProject(list('a', 'a', 'B'), 1)).toBeNull();
        expect(neighbourProject(list(null, 'a', 'b'), -1)).toBeNull();
    });
});
