import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';

import { type CaptureEvent, type ImageDrop, imageFile, type NotesPort } from '@/modules/notes';
import { WINDOWS } from '@/shared/platform/system';
import { systemPathName } from '@/shared/projects/file-path';
import { attachListener, onTauriEvent } from './events';

/**
 * A command's body that is a line of JSON, then `parts` raw, back to back: what the backend's
 * `raw.rs` reads (`json_line`), the bytes crossing as they are.
 */
function jsonLineThen(json: unknown, parts: readonly Uint8Array[]): Uint8Array {
    const line = new TextEncoder().encode(`${JSON.stringify(json)}\n`);
    const body = new Uint8Array(line.length + parts.reduce((sum, part) => sum + part.length, 0));
    body.set(line);
    let at = line.length;
    for (const part of parts) {
        body.set(part, at);
        at += part.length;
    }
    return body;
}

/**
 * Where a drag is, in CSS pixels. Tauri calls its positions physical on every system, but passes on
 * what the system gives: physical pixels on Windows, points on macOS and GTK's own pixels on Linux,
 * which are the page's (wry's `drag_drop.rs`).
 */
function cssPoint({ x, y }: { x: number; y: number }): { x: number; y: number } {
    const scale = WINDOWS ? window.devicePixelRatio : 1;
    return { x: x / scale, y: y / scale };
}

/**
 * Follows the system's file drags over the webview (Tauri takes them all: the page never sees
 * them). A drop's files are read by the backend, from their paths.
 */
function onImageDrop(listener: (drop: ImageDrop) => void): () => void {
    return attachListener(() =>
        getCurrentWebview().onDragDropEvent(({ payload }) => {
            if (payload.type === 'leave') {
                listener({ kind: 'leave' });
            } else if (payload.type === 'drop') {
                const { paths } = payload;
                listener({
                    kind: 'drop',
                    ...cssPoint(payload.position),
                    names: paths.map(systemPathName),
                    add: (book, target) => invoke('add_note_image_files', { book, target, paths }),
                });
            } else {
                listener({ kind: 'over', ...cssPoint(payload.position) });
            }
        }),
    );
}

let page: Promise<string> | undefined;

/** Native notes adapter; where each command is: `src-tauri/src/bootstrap/commands.rs`. */
export const tauriNotes: NotesPort = {
    onNotesChanged: (listener) => onTauriEvent<string[]>('notes-changed', listener),
    beginEdit: async (book, id) => {
        page ??= invoke<string>('note_page').catch((error) => {
            page = undefined;
            throw error;
        });
        return invoke('begin_note_edit', { page: await page, book, id });
    },
    endEdit: (token) => invoke('end_note_edit', { token }),
    getNotes: (book) => invoke('get_notes', { book }),
    addNote: (book, text, status, subtasks) => invoke('add_note', { book, text, status, subtasks }),
    setNoteText: (book, part, text) => invoke('set_note_text', { book, part, text }),
    setNoteStatus: (book, id, status) => invoke('set_note_status', { book, id, status }),
    undoNoteStatus: (book, id, since) => invoke('undo_note_status', { book, id, since }),
    placeNote: (book, id, after) => invoke('place_note', { book, id, after }),
    restoreNote: (book, was) => invoke('restore_note', { book, was }),
    deleteNote: (book, id) => invoke('delete_note', { book, id }),
    addSubtask: (book, note, text) => invoke('add_subtask', { book, note, text }),
    setSubtaskStatus: (book, note, id, status) =>
        invoke('set_subtask_status', { book, note, id, status }),
    placeSubtask: (book, note, id, into, after) =>
        invoke('place_subtask', { book, note, id, into, after }),
    nestNote: (book, id, into) => invoke('nest_note', { book, id, into }),
    takeSubtaskOut: (book, note, id, status, after) =>
        invoke('take_subtask_out', { book, note, id, status, after }),
    deleteSubtask: (book, note, id) => invoke('delete_subtask', { book, note, id }),
    restoreSubtask: (book, note, was, index) =>
        invoke('restore_subtask', { book, note, was, index }),
    moveNote: (from, id, to) => invoke('move_note', { from, id, to }),
    unmoveNote: (at, original, home) => invoke('unmove_note', { at, original, home }),
    countNotes: (book) => invoke('count_notes', { book }),
    exportNotes: (projectId) => invoke('export_notes', { projectId }),
    // the bytes cross raw, as the body; the book and the target as headers (`pasted` in
    // `notes/interfaces/images.rs`)
    addImage: (book, target, bytes) =>
        invoke('add_note_image', bytes, {
            headers: { 'x-book': book, 'x-target': JSON.stringify(target) },
        }),
    // `mark_note_image`: the marking, then the PNG drawn with its marks, none without
    markImage: (book, part, image, marks, drawn) =>
        invoke('mark_note_image', jsonLineThen({ book, part, image, marks }, drawn ? [drawn] : [])),
    removeImage: (book, part, image) => invoke('remove_note_image', { book, part, image }),
    restoreImage: (book, part, image, index) =>
        invoke('restore_note_image', { book, part, image, index }),
    copyNote: (book, id) => invoke('copy_note', { book, id }),
    imagePng: async (book, image) =>
        new Blob(
            [await invoke<ArrayBuffer>('note_image_png', { book, file: imageFile(image, false) })],
            {
                type: 'image/png',
            },
        ),
    // `notes/interfaces/image_scheme.rs`: the book and the file encoded whole
    imageUrl: (book, image, thumb) =>
        convertFileSrc(`${book}/${imageFile(image, thumb)}`, 'note-image'),
    onImageDrop,
    // `capture/`
    canCapture: () => invoke('can_capture'),
    startCapture: (into) => invoke('start_capture', { into }),
    onCapture: (listener) => onTauriEvent<CaptureEvent>('capture', listener),
    // `write_capture`: the note, each image's PNG told by its length, then the PNGs
    writeCapture: ({ book, target, text, images }) => {
        const told = images.map(({ drawn, ...image }) => ({ ...image, png: drawn?.length ?? 0 }));
        const pngs = images.flatMap((image) => (image.drawn ? [image.drawn] : []));
        return invoke('write_capture', jsonLineThen({ book, target, text, images: told }, pngs));
    },
    dropCrops: (crops) => invoke('drop_crops', { crops }),
    cropPng: async (crop) =>
        new Blob([await invoke<ArrayBuffer>('crop_png', { crop })], { type: 'image/png' }),
    // `capture/image_scheme.rs`
    cropUrl: (crop, thumb) =>
        convertFileSrc(`${crop}${thumb ? '.thumb.png' : '.png'}`, 'capture-image'),
    openCaptureSettings: () => invoke('open_capture_settings'),
};
