import type { Translator } from '@/shared/i18n';
import { projectFolder } from '@/shared/projects/project-info';
import type { PaletteItem, PaletteRow } from './palette-items';
import type { SearchResults } from './search.types';

/** Typed, this many of each kind come first, so a kind found by the dozen hides no other. */
const FIRST_OF_EACH = 2;

interface Ranked {
    item: PaletteItem;
    score: number;
}

/** Items under a title, or none when `label` is null. */
interface RankedGroup {
    label: string | null;
    found: Ranked[];
}

/**
 * The items, in the order the list shows them, and the rows that show them. With nothing typed,
 * where to go: the projects under their title; typed, one list by score, the best two of each
 * kind first, equal scores a project, then a file, then a note. `bookName` names the books of the
 * notes found at all projects; null inside a project, whose own they all are.
 */
export function paletteRows(
    results: SearchResults,
    typed: boolean,
    bookName: ((book: string) => string) | null,
    i18n: Translator,
): { items: PaletteItem[]; rows: PaletteRow[] } {
    const projects = foundProjects(results.projects);
    const groups: RankedGroup[] = typed
        ? [
              {
                  label: null,
                  found: byScore([
                      projects,
                      foundFiles(results.files),
                      foundNotes(results.notes, bookName, i18n),
                  ]),
              },
          ]
        : [{ label: i18n.t('palette.projects'), found: projects }];
    const { items, rows } = rowsOf(groups);
    if (results.moreFiles > 0) rows.push({ kind: 'more', count: results.moreFiles });
    return { items, rows };
}

function foundProjects(found: SearchResults['projects']): Ranked[] {
    return found.map((project) => ({
        item: {
            kind: 'project',
            projectId: project.id,
            folder: projectFolder(project),
            avatar: project.avatar,
            label: project.name,
            highlights: project.highlights,
        },
        score: project.score,
    }));
}

function foundFiles(found: SearchResults['files']): Ranked[] {
    return found.map((file) => ({
        item: {
            kind: 'file',
            path: file.path,
            mark: file.mark,
            label: file.path,
            highlights: file.highlights,
        },
        score: file.score,
    }));
}

function foundNotes(
    found: SearchResults['notes'],
    bookName: ((book: string) => string) | null,
    { t }: Translator,
): Ranked[] {
    return found.map((note) => ({
        item: {
            kind: 'note',
            book: note.book,
            id: note.id,
            subtask: note.subtask?.id ?? null,
            inNote: note.subtask && (note.subtask.noteTitle || t('common.note')),
            inBook: bookName?.(note.book) ?? null,
            label: note.snippet?.text ?? note.title,
            highlights: note.snippet?.highlights ?? note.highlights,
        },
        score: note.score,
    }));
}

/** Each kind best first, its first FIRST_OF_EACH ahead of all; the order of the kinds breaks ties. */
function byScore(kinds: readonly Ranked[][]): Ranked[] {
    const ranked = kinds.flatMap((found, kind) =>
        found.map((entry, place) => ({ ...entry, kind, first: place < FIRST_OF_EACH })),
    );
    return ranked.sort(
        (a, b) => Number(b.first) - Number(a.first) || b.score - a.score || a.kind - b.kind,
    );
}

/** A group with nothing found shows no row, not even its title. */
function rowsOf(groups: readonly RankedGroup[]): { items: PaletteItem[]; rows: PaletteRow[] } {
    const items: PaletteItem[] = [];
    const rows: PaletteRow[] = [];
    for (const { label, found } of groups.filter((group) => group.found.length > 0)) {
        if (label !== null) rows.push({ kind: 'group', label });
        for (const { item } of found) {
            rows.push({ kind: 'item', item, index: items.length });
            items.push(item);
        }
    }
    return { items, rows };
}
