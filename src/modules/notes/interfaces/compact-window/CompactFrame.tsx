import type { ReactNode, Ref } from 'react';

/** The size the backend gives the compact window for a view (`compact_window/frame.rs`). */
export interface CompactSize {
    width: number;
    height: number;
}

/**
 * What a view of the compact window is in: as large as the backend makes the window, in the middle
 * of one that cannot shrink (full screen). The layout hidden under it keeps its window keys: the
 * view's are its own. Without a `size` it is hidden, what it holds kept.
 */
export function CompactFrame({
    size,
    box,
    children,
}: {
    size: CompactSize | null;
    /** The view's own element, without the room around it. */
    box?: Ref<HTMLElement>;
    children: ReactNode;
}) {
    return (
        <main
            className={`h-screen w-screen items-center justify-center bg-ui-bg font-sans ${
                size ? 'flex' : 'hidden'
            }`}
            onKeyDown={(event) => event.stopPropagation()}
        >
            <section
                ref={box}
                className="flex flex-col bg-ui-surface min-[600px]:rounded-xl"
                style={
                    size
                        ? {
                              width: `min(100vw, ${size.width}px)`,
                              height: `min(100vh, ${size.height}px)`,
                          }
                        : undefined
                }
            >
                {children}
            </section>
        </main>
    );
}
