import type { KeyboardEvent } from 'react';
import { isField } from '@/shared/ui/keys';

/**
 * How many places down a key moves the element that hears it among its own: 1, -1 for up, or none.
 * In a field of it the key is the field's, and what it opens elsewhere in the page has its own.
 */
export function placesDown({
    altKey,
    metaKey,
    ctrlKey,
    shiftKey,
    key,
    target,
    currentTarget,
}: KeyboardEvent): number {
    if (!altKey || metaKey || ctrlKey || shiftKey) return 0;
    if (isField(target) || !currentTarget.contains(target as Node)) return 0;
    if (key === 'ArrowDown') return 1;
    return key === 'ArrowUp' ? -1 : 0;
}
