import { describe, expect, it } from 'vitest';
import { type Asked, notesTargetFor, taken, targetFor } from './asked';

const FILE: Asked = {
    level: 1,
    project: 'shop',
    folder: 'f1',
    panel: 'files',
    target: { key: 'a.ts' },
};
const ANY_FOLDER: Asked = {
    level: 1,
    project: 'shop',
    folder: null,
    panel: 'files',
    target: { key: 'b.ts' },
};
const NOTE: Asked = { level: 0, book: 'shop', target: { key: 'note' } };

describe('a panel request', () => {
    it('reaches only the panel asked for, of its project and folder', () => {
        expect(targetFor(FILE, { project: 'shop', folder: 'f1', panel: 'files' })).toBe(
            FILE.target,
        );
        expect(targetFor(FILE, { project: 'shop', folder: 'f1', panel: 'start' })).toBeNull();
        expect(targetFor(FILE, { project: 'docs', folder: 'f1', panel: 'files' })).toBeNull();
        // another folder of the project on screen: its path may not be there
        expect(targetFor(FILE, { project: 'shop', folder: 'f2', panel: 'files' })).toBeNull();
        expect(targetFor(null, { project: 'shop', folder: 'f1', panel: 'files' })).toBeNull();
    });

    it('for no folder in particular, reaches the panel whichever folder shows', () => {
        expect(targetFor(ANY_FOLDER, { project: 'shop', folder: 'f2', panel: 'files' })).toBe(
            ANY_FOLDER.target,
        );
    });

    it('never reaches the notes at all projects', () => {
        expect(notesTargetFor(FILE, 'shop')).toBeNull();
    });

    it('goes once taken, not when an older one is', () => {
        expect(taken(FILE, FILE.target)).toBeNull();
        // the same file asked again is another request
        expect(taken(FILE, { key: 'a.ts' })).toBe(FILE);
        expect(taken(null, FILE.target)).toBeNull();
    });
});

describe('a request to the notes at all projects', () => {
    it("reaches only its book's, never a panel", () => {
        expect(notesTargetFor(NOTE, 'shop')).toBe(NOTE.target);
        expect(notesTargetFor(NOTE, 'docs')).toBeNull();
        expect(notesTargetFor(null, 'shop')).toBeNull();
        expect(targetFor(NOTE, { project: 'shop', folder: null, panel: 'files' })).toBeNull();
    });

    it('goes once taken', () => {
        expect(taken(NOTE, NOTE.target)).toBeNull();
    });
});
