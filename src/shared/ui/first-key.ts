/**
 * Marks the window once a key is pressed in it (`data-keys` on the root), for the `keys:` variant
 * (`main.css`). Before any input, WebKit and Chromium both match `:focus-visible` for a focus given
 * by script, as the row selected takes when the app opens: its ring would show though no key was
 * pressed. After the first input their own rule holds (a click, then a focus by script: no ring).
 */
export function markFirstKey(root: HTMLElement = document.documentElement) {
    addEventListener('keydown', () => root.setAttribute('data-keys', ''), {
        capture: true,
        once: true,
    });
}
