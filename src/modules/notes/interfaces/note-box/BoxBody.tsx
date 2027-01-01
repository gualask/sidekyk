import type { ReactNode } from 'react';

/**
 * What a box shows: its fields (`children`), its sub-tasks, its images, then a foot. As tall as
 * what it holds, up to a part of the window: then the sub-tasks and the images scroll each in their
 * own part of it, the fields in the rest.
 */
export function BoxBody({
    above = null,
    subtasks = null,
    images,
    foot,
    children,
}: {
    /** Over the fields. */
    above?: ReactNode;
    subtasks?: ReactNode;
    images: ReactNode;
    foot: ReactNode;
    children: ReactNode;
}) {
    return (
        <>
            <div className="flex min-h-[138px] flex-col px-4 pt-3.5 pb-2">
                {above}
                {children}
                {subtasks}
                {/* a little wider than the text: the ring of the focus on an image is not cut */}
                <div className="-mx-0.5 mt-1 max-h-[24vh] shrink-0 overflow-y-auto px-0.5 pb-0.5 empty:hidden">
                    {images}
                </div>
            </div>
            <div className="dialog-foot items-center gap-2 py-2">{foot}</div>
        </>
    );
}
