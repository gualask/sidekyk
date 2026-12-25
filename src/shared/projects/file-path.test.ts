import { describe, expect, it } from 'vitest';
import { splitPath, systemPathName } from './file-path';

describe('splitPath', () => {
    it('splits a path into name and folder', () => {
        expect(splitPath('src/app/App.tsx')).toEqual({ name: 'App.tsx', dir: 'src/app' });
        expect(splitPath('README.md')).toEqual({ name: 'README.md', dir: '' });
    });
});

describe('systemPathName', () => {
    it('is the last part, whichever separator the system writes', () => {
        expect(systemPathName('/Users/ale/shot.png')).toBe('shot.png');
        expect(systemPathName('C:\\Users\\ale\\shot.png')).toBe('shot.png');
        expect(systemPathName('/Users/ale/api/')).toBe('api');
        expect(systemPathName('/')).toBe('/');
    });
});
