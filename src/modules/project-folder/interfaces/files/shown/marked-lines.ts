import type { FileLines } from '../../../domain/targets';
import { LINES_ABOVE } from '../../viewer/diff/diff-layout';

/**
 * The lines a note names in the file shown, marked until another file is picked, and how many
 * times they were asked for: the viewer opens on them as it mounts, and again at each request.
 */
export interface MarkedLines {
    marked: FileLines | null;
    asked: number;
}

/** The line the viewer opens on for some lines: a few above them, as a change opens. */
export function openingLine(lines: FileLines | null): number | null {
    return lines ? Math.max(1, lines.first - LINES_ABOVE) : null;
}
