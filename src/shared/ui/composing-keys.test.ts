// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { keepComposingKeys } from './composing-keys';

it('keeps from the page the keys an input method has taken, and no other', () => {
    keepComposingKeys();
    const heard = vi.fn();
    window.addEventListener('keydown', (event) => heard(event.key), { capture: true });
    const field = document.body.appendChild(document.createElement('textarea'));
    const press = (key: string, given: KeyboardEventInit = {}) =>
        field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...given }));
    press('Enter', { isComposing: true });
    // as WebKit sends the one that ends a composition
    press('Enter', { keyCode: 229 });
    expect(heard).not.toHaveBeenCalled();
    press('Enter', { keyCode: 13 });
    expect(heard).toHaveBeenCalledExactlyOnceWith('Enter');
});
