import { type Icon, IconCircle, IconCircleCheckFilled, IconContrast } from '@tabler/icons-react';
import type { SubtaskStatus } from '../../domain/notes.types';

const DOT: Record<SubtaskStatus, { icon: Icon; look: string }> = {
    todo: { icon: IconCircle, look: 'text-ui-text-muted group-hover/dot:text-ui-text' },
    // its half, the last path, filled as well as drawn
    in_progress: {
        icon: IconContrast,
        look: 'text-ui-accent-text [&>path:last-child]:fill-current',
    },
    done: { icon: IconCircleCheckFilled, look: 'text-ui-success' },
};

/** How far a sub-task is: a ring, half full while under way, full with a tick once done. */
export function StatusDot({ status }: { status: SubtaskStatus }) {
    const { icon: Dot, look } = DOT[status];
    return <Dot size={14} className={look} />;
}
