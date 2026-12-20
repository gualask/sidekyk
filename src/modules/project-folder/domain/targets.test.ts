import { describe, expect, it } from 'vitest';
import { fileTarget, shownBy } from './targets';

describe('panel targets', () => {
    it('carry a path, a text to look for and lines to mark', () => {
        expect(shownBy(fileTarget('src/a.ts'))).toEqual({
            path: 'src/a.ts',
            find: null,
            lines: null,
        });
        expect(shownBy(fileTarget('src/a.ts', { query: 'total', line: 12 }))).toEqual({
            path: 'src/a.ts',
            find: { query: 'total', line: 12 },
            lines: null,
        });
        expect(shownBy(fileTarget('src/a.ts', null, { first: 4, last: 9 }))).toEqual({
            path: 'src/a.ts',
            find: null,
            lines: { first: 4, last: 9 },
        });
    });

    it('read nothing from any other key', () => {
        expect(shownBy({ key: 'plain' })).toBeNull();
        expect(shownBy({ key: '{"find":null,"lines":null}' })).toBeNull();
        expect(shownBy({ key: '{"path":1,"find":null,"lines":null}' })).toBeNull();
        expect(shownBy({ key: '{"path":"a","find":{"query":"x"},"lines":null}' })).toBeNull();
        expect(shownBy({ key: '{"path":"a","find":null,"lines":{"first":1}}' })).toBeNull();
    });
});
