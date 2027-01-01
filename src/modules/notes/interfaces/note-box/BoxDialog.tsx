import { Dialog } from '@base-ui/react/dialog';
import type { ReactNode, RefObject } from 'react';
import { hasShortcutModifier } from '@/shared/platform/shortcut';

/**
 * The box a note is written in, over the page while it is mounted. `⌘↵` from anywhere in it is
 * `onDone`; a menu or a list over it keeps its keys. `Esc` is `onLeave`, a click outside `onClose`.
 * What it shows (`BoxBody`) may change while it is open, and takes the focus by itself.
 */
export function BoxDialog({
    ref,
    label,
    finalFocus,
    onDone,
    onLeave,
    onClose,
    children,
}: {
    /** The box itself: files dragged over it are its own. */
    ref: RefObject<HTMLDivElement | null>;
    /** What a screen reader calls it. */
    label: string;
    /** Gives what takes the focus as it closes; else what had it before, as when it gives none. */
    finalFocus?: () => HTMLElement | null;
    onDone: () => void;
    onLeave: () => void;
    onClose: () => void;
    children: ReactNode;
}) {
    return (
        <Dialog.Root
            open
            onOpenChange={(open, { reason }) => {
                if (open) return;
                if (reason === 'escape-key') onLeave();
                else onClose();
            }}
        >
            <Dialog.Portal>
                <Dialog.Backdrop className="dialog-backdrop" />
                <Dialog.Popup
                    ref={ref}
                    aria-label={label}
                    initialFocus={false}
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
                    {children}
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
