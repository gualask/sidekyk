import { useEffect, useState } from 'react';
import { createBrowserRuntime } from '@/infrastructure/fixtures/runtime';
import { isScenario, SCENARIOS } from '@/infrastructure/fixtures/scenario';
import { createTranslator, detectLocale } from '@/shared/i18n';
import { AppShell } from './app-shell/AppShell';
import { AppProviders } from './providers';

/**
 * Browser dev mode: `?dev=app&scenario=review|clean|no-repo|large|problems` renders the real app
 * on fixture data, so a UI change can be checked without Tauri or a real repository. `&open=<name>`
 * and, in the console, `sidekykDev` (`BrowserActions`) stand in for what comes from outside the page:
 * the command line, git, an agent, a global shortcut (`docs/testing.md`, Browser fixtures).
 */
export function DevModePage() {
    const params = new URLSearchParams(window.location.search);
    const scenario = params.get('scenario');
    const [runtime] = useState(() => {
        const made = createBrowserRuntime(isScenario(scenario) ? scenario : 'review');
        const open = params.get('open');
        if (open) made.actions.openFolder(open);
        return made;
    });
    // in an effect: the runtime kept, not the one of a second call StrictMode makes and drops
    useEffect(() => {
        Object.assign(window, { sidekykDev: runtime.actions });
    }, [runtime]);

    if (scenario !== null && !isScenario(scenario)) {
        const locale = detectLocale(navigator.languages);
        const { t } = createTranslator(locale, locale);
        return (
            <p className="p-6 text-sm">
                {t('dev.unknownScenario', { scenario, options: SCENARIOS.join(', ') })}
            </p>
        );
    }

    return (
        <AppProviders runtime={runtime.ports}>
            <AppShell />
        </AppProviders>
    );
}
