import type { ReactNode } from 'react';

/** Shows its children while the hook under test does not wait: what waits takes them off screen. */
export function Gate({
    hook,
    children,
}: {
    hook: () => { waiting: boolean };
    children: ReactNode;
}) {
    return hook().waiting ? null : children;
}
