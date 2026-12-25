/**
 * The system the app runs on: the backend tells it before the page's scripts run
 * (`src-tauri/src/desktop/application/window.rs`); in the browser's dev mode, `&platform=` stands in
 * for it, macOS when absent (`docs/testing.md`); in the tests, none.
 */
function platform(): string | null {
    const told = (globalThis as { __SIDEKYK_PLATFORM__?: string }).__SIDEKYK_PLATFORM__;
    if (told) return told;
    if (typeof location === 'undefined') return null;
    return new URLSearchParams(location.search).get('platform') ?? 'macos';
}

/** Whether the app runs on macOS: its shortcuts take `⌘`, and its window an overlay title bar. */
export const MACOS = platform() === 'macos';

/** Whether the app runs on Windows. */
export const WINDOWS = platform() === 'windows';
