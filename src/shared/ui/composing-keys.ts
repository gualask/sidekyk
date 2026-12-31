/** The code of a key an input method has taken. */
const TAKEN = 229;

/**
 * Keeps from the page the keys of a composition: a word chosen in Japanese or Chinese, an accent
 * given to a letter. The input method has taken them, its `↵` writes what is chosen and its `Esc`
 * gives it up, and no field nor shortcut may act on them too. Called before anything else listens
 * to `page`. WebKit sends the `↵` that ends a composition once it has ended, `isComposing` already
 * false: its code alone tells.
 */
export function keepComposingKeys(page: Window = window) {
    page.addEventListener(
        'keydown',
        (event) => {
            if (event.isComposing || event.keyCode === TAKEN) event.stopImmediatePropagation();
        },
        { capture: true },
    );
}
