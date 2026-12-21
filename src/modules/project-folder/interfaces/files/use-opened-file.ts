import { useState } from 'react';
import type { useSelectedFile } from '../../application/selection';
import { selectionOf } from '../../domain/selection';
import type { FileLines } from '../../domain/targets';

/**
 * The file opened, wherever it was asked for, and how many times lines were asked for
 * (`linesAsked`): the viewer opens on the marked lines as it mounts, and again at each request
 * (`askLines`).
 */
export function useOpenedFile(setSelection: ReturnType<typeof useSelectedFile>['setSelection']) {
    const [linesAsked, setLinesAsked] = useState(0);
    const openFile = (path: string, lines: FileLines | null = null) =>
        setSelection(selectionOf(path, lines));
    const askLines = () => setLinesAsked((count) => count + 1);
    return { linesAsked, openFile, askLines };
}
