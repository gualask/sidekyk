import { IconScreenshot } from '@tabler/icons-react';

/** Captures an area of the screen for a note; shown where the system can (`useCanCapture`). */
export function CaptureButton({
    label,
    className = '',
    onCapture,
}: {
    /** What the capture is for: a new note, or a part of one there. */
    label: string;
    className?: string;
    onCapture: () => void;
}) {
    return (
        <button
            type="button"
            className={`btn-icon ${className}`}
            title={label}
            aria-label={label}
            onClick={onCapture}
        >
            <IconScreenshot size={16} />
        </button>
    );
}
