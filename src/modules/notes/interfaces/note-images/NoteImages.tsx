import { IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import type { NoteActions } from '../../application/note-actions/note-actions';
import { useNotesPort } from '../../application/notes.port';
import { thumbBox } from '../../domain/notes';
import type { NoteImage, NotePart } from '../../domain/notes.types';
import { ImageViewer } from './ImageViewer';

/**
 * The images of a part of a note below its text, on its card and in its box: thumbnails of a fixed
 * height, so what holds them never moves while they load. A click opens the image large; on hover a
 * × takes it out (with Undo).
 */
export function NoteImages({
    book,
    part,
    images,
    actions,
}: {
    book: string;
    part: NotePart;
    images: readonly NoteImage[];
    actions: NoteActions;
}) {
    const [open, setOpen] = useState<number | null>(null);
    const { t } = useTranslation();
    if (images.length === 0) return null;
    return (
        <>
            <ul className="mt-1 flex flex-wrap gap-1.5" aria-label={t('notes.images')}>
                {images.map((image, index) => (
                    <Thumbnail
                        key={image.id}
                        book={book}
                        image={image}
                        onOpen={() => setOpen(index)}
                        onRemove={() => void actions.removeImage(part, image)}
                    />
                ))}
            </ul>
            {open !== null && images[open] ? (
                <ImageViewer
                    book={book}
                    part={part}
                    images={images}
                    actions={actions}
                    index={open}
                    onIndex={setOpen}
                    onClose={() => setOpen(null)}
                />
            ) : null}
        </>
    );
}

/** An image's thumbnail, which opens it large, and on hover its ×, which takes it out. */
function Thumbnail({
    book,
    image,
    onOpen,
    onRemove,
}: {
    book: string;
    image: NoteImage;
    onOpen: () => void;
    onRemove: () => void;
}) {
    const port = useNotesPort();
    const { t } = useTranslation();
    const box = thumbBox(image);
    return (
        <li className="group/image relative">
            <button
                type="button"
                className="block overflow-hidden rounded-md bg-ui-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted"
                title={t('notes.openImage')}
                onClick={onOpen}
            >
                <img
                    src={port.imageUrl(book, image, true)}
                    alt={t('notes.image')}
                    width={box.width}
                    height={box.height}
                    style={box}
                    className="block object-cover"
                    decoding="async"
                    draggable={false}
                />
            </button>
            <button
                type="button"
                className="absolute top-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-ui-surface text-ui-text-secondary opacity-0 group-hover/image:opacity-100 hover:text-ui-danger focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent-muted"
                title={t('notes.removeImage')}
                aria-label={t('notes.removeImage')}
                onClick={onRemove}
            >
                <IconX size={12} stroke={2.5} />
            </button>
        </li>
    );
}
