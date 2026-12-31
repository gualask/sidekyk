import { IconPhoto, IconX } from '@tabler/icons-react';
import { useTranslation } from '@/shared/i18n';
import type { PendingImages } from '../../application/pending-images';

/** The images waiting below a field for its note, if any. */
export function PendingList({
    pending,
    onDrop,
}: {
    pending: readonly PendingImages[];
    onDrop: (images: PendingImages) => void;
}) {
    const { t } = useTranslation();
    if (pending.length === 0) return null;
    return (
        <ul className="flex flex-wrap gap-1.5 pt-1.5" aria-label={t('notes.pending')}>
            {pending.map((images) => (
                <PendingChip key={images.id} images={images} onDrop={() => onDrop(images)} />
            ))}
        </ul>
    );
}

/** Images waiting: a pasted one's preview, else their names; × leaves them out. */
function PendingChip({ images, onDrop }: { images: PendingImages; onDrop: () => void }) {
    const { t } = useTranslation();
    const name = images.names.join(', ');
    return (
        <li className="flex h-9 items-center gap-1 rounded-md bg-ui-surface-subtle pr-0.5 pl-1">
            {images.previews.length > 0 ? (
                <Previews urls={images.previews} />
            ) : (
                <span className="flex min-w-0 items-center gap-1 text-xs text-ui-text-secondary">
                    <IconPhoto size={14} className="shrink-0 text-ui-text-muted" />
                    <span className="max-w-48 truncate">{name}</span>
                </span>
            )}
            <button
                type="button"
                className="btn-icon h-6 w-6"
                title={t('notes.dropPending', { name })}
                aria-label={t('notes.dropPending', { name })}
                onClick={onDrop}
            >
                <IconX size={12} />
            </button>
        </li>
    );
}

/** Pasted images, small. */
function Previews({ urls }: { urls: readonly string[] }) {
    const { t } = useTranslation();
    return (
        <>
            {urls.map((url) => (
                <img
                    key={url}
                    src={url}
                    alt={t('notes.image')}
                    className="h-7 w-auto max-w-16 rounded object-cover"
                    draggable={false}
                />
            ))}
        </>
    );
}
