// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { NotesSettingsProvider } from '../application/notes-settings';
import { NoteField } from './NoteField';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => document.body.replaceChildren());

it('switches how long lines show with ⌥Z, and leaves its caller every other key', () => {
    const setLines = vi.fn();
    const other = vi.fn();
    const page = document.body.appendChild(document.createElement('div'));
    act(() =>
        createRoot(page).render(
            <NotesSettingsProvider value={{ lines: 'wrap', mcpEnabled: false, setLines }}>
                <NoteField
                    field={{ current: null }}
                    text="a"
                    onText={() => undefined}
                    className=""
                    onKeyDown={(event) => other(event.key)}
                />
            </NotesSettingsProvider>,
        ),
    );
    const press = (given: KeyboardEventInit) =>
        act(() => {
            const event = new KeyboardEvent('keydown', { bubbles: true, ...given });
            page.querySelector('textarea')?.dispatchEvent(event);
        });
    // what the key types with ⌥, on macOS
    press({ key: 'Ω', code: 'KeyZ', altKey: true });
    expect(setLines).toHaveBeenCalledExactlyOnceWith('scroll');
    expect(other).not.toHaveBeenCalled();
    press({ key: 'z', code: 'KeyZ' });
    expect(setLines).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledExactlyOnceWith('z');
});
