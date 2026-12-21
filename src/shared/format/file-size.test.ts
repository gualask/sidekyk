import { describe, expect, it } from 'vitest';
import { fileSize } from './file-size';

describe('fileSize', () => {
    it('sizes files as file managers do', () => {
        expect(fileSize(858, 'en-GB')).toBe('858 byte');
        expect(fileSize(7874, 'en-GB')).toBe('7.9 kB');
        expect(fileSize(16_777_216, 'it-IT')).toBe('16,8 MB');
        expect(fileSize(11_275_322_182, 'it-IT')).toBe('11,3 GB');
        expect(fileSize(2_400_000_000_000, 'en-GB')).toBe('2.4 TB');
    });
});
