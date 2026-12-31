import { Dialog } from '@base-ui/react/dialog';
import type { ReactNode, RefObject } from 'react';
import { hasShortcutModifier } from '@/shared/platform/shortcut';

/**
 * The box a note is written in, over the page while it is mounted: its fields (`children`), its
 * images, then a foot. `⌘↵` from anywhere in it is `onDone`; a menu or a list over it keeps its
 * keys. `Esc` or a click outside is `onClose`. As tall as what it holds, up to a part of the window:
 * then the images scroll in their own part of it, the fields in the rest.
 */
export function BoxDialog({
    ref,
    label,
    initialFocus,
    finalFocus,
    onDone,
    onClose,
    images,
    foot,
    children,
}: {
    /** The box itself: files dragged over it are its own. */
    ref: RefObject<HTMLDivElement | null>;
    /** What a screen reader calls it. */
    label: string;
    /** Gives what takes the focus as it opens. */
    initialFocus: () => HTMLElement | null;
    /** Gives what takes it as it closes; else what had it before, as when it gives none. */
    finalFocus?: () => HTMLElement | null;
    onDone: () => void;
    onClose: () => void;
    images: ReactNode;
    foot: ReactNode;
    children: ReactNode;
}) {
    return (
        <Dialog.Root
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <Dialog.Portal>
                <Dialog.Backdrop className="dialog-backdrop" />
                <Dialog.Popup
                    ref={ref}
                    aria-label={label}
                    initialFocus={initialFocus}
                    finalFocus={finalFocus}
                    className="dialog-popup top-[14vh] flex w-[min(560px,calc(100vw-32px))] flex-col overflow-hidden"
                    onKeyDown={(event) => {
                        if (event.key !== 'Enter' || !hasShortcutModifier(event)) return;
                        // a menu over it bubbles here too, though it is elsewhere in the page
                        if (!ref.current?.contains(event.target as Node)) return;
                        event.preventDefault();
                        onDone();
                    }}
                >
                    <div className="flex min-h-[138px] flex-col px-4 pt-3.5 pb-2">
                        {children}
                        {/* a little wider than the text: the ring of the focus on an image is not cut */}
                        <div className="-mx-0.5 mt-1 max-h-[24vh] shrink-0 overflow-y-auto px-0.5 pb-0.5 empty:hidden">
                            {images}
                        </div>
                    </div>
                    <div className="dialog-foot items-center gap-2 py-2">{foot}</div>
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
