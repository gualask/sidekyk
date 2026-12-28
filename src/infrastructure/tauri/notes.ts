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

/** Native notes adapter: the commands in `src-tauri/src/notes/interfaces/`. */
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
    addNote: (book, list, text) => invoke('add_note', { book, list, text }),
    setNoteText: (book, id, text) => invoke('set_note_text', { book, id, text }),
    setNoteDone: (book, id, done) => invoke('set_note_done', { book, id, done }),
    placeNote: (book, id, list, index) => invoke('place_note', { book, id, list, index }),
    restoreNote: (book, note) => invoke('restore_note', { book, note }),
    deleteNote: (book, id) => invoke('delete_note', { book, id }),
    moveNote: (from, id, to, list) => invoke('move_note', { from, id, to, list }),
    unmoveNote: (at, original, home) => invoke('unmove_note', { at, original, home }),
    moveList: (from, list, to) => invoke('move_list', { from, list, to }),
    unmoveList: (moved) => invoke('unmove_list', { moved }),
    addList: (book, name) => invoke('add_note_list', { book, name }),
    renameList: (book, id, name) => invoke('rename_note_list', { book, id, name }),
    deleteList: (book, id) => invoke('delete_note_list', { book, id }),
    restoreList: (book, deleted) => invoke('restore_note_list', { book, deleted }),
    openList: (book, id) => invoke('open_note_list', { book, id }),
    countNotes: (book) => invoke('count_notes', { book }),
    exportNotes: (projectId) => invoke('export_notes', { projectId }),
    // the bytes cross raw, as the body; the book and the target as headers (`notes.rs`, `pasted`)
    addImage: (book, target, bytes) =>
        invoke('add_note_image', bytes, {
            headers: { 'x-book': encodeURIComponent(book), 'x-target': JSON.stringify(target) },
        }),
    // `mark_note_image`: the marking, then the PNG drawn with its marks, none without
    markImage: (book, id, image, marks, drawn) =>
        invoke('mark_note_image', jsonLineThen({ book, id, image, marks }, drawn ? [drawn] : [])),
    removeImage: (book, id, image) => invoke('remove_note_image', { book, id, image }),
    copyNote: (book, id) => invoke('copy_note', { book, id }),
    imagePng: async (book, image) =>
        new Blob(
            [await invoke<ArrayBuffer>('note_image_png', { book, file: imageFile(image, false) })],
            {
                type: 'image/png',
            },
        ),
    // `notes/interfaces/image_scheme.rs`: the book and the file encoded whole, the book once
    // before (an older id is a path)
    imageUrl: (book, image, thumb) =>
        convertFileSrc(`${encodeURIComponent(book)}/${imageFile(image, thumb)}`, 'note-image'),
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
