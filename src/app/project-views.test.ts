import { describe, expect, it } from 'vitest';
import { filesPanel, startPanel } from '@/modules/project-folder';
import { projectPanel, rowSummaries } from './project-views';

describe('projectPanel', () => {
    it('gives a folder Files, with git or without', () => {
        expect(projectPanel('repository')).toBe(filesPanel);
        expect(projectPanel('plain')).toBe(filesPanel);
    });

    it('gives a project without folder none: its notes are at all projects', () => {
        expect(projectPanel(null)).toBeNull();
    });

    it('puts Start in place of Files in a stopped distro', () => {
        expect(projectPanel('stopped')).toBe(startPanel);
    });
});

describe('rowSummaries', () => {
    it("shows Files' summary with a folder, the notes' always", () => {
        expect(rowSummaries('repository').map((summary) => summary.id)).toEqual(['files', 'notes']);
        expect(rowSummaries('plain').map((summary) => summary.id)).toEqual(['files', 'notes']);
        expect(rowSummaries(null).map((summary) => summary.id)).toEqual(['notes']);
    });
});
