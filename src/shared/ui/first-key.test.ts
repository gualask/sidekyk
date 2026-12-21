// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { markFirstKey } from './first-key';

describe('markFirstKey', () => {
    it('marks the root once a key is pressed, not before', () => {
        const root = document.createElement('div');
        markFirstKey(root);
        expect(root.hasAttribute('data-keys')).toBe(false);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
        expect(root.hasAttribute('data-keys')).toBe(true);
    });
});
