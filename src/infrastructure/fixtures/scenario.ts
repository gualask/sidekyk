export const SCENARIOS = ['review', 'clean', 'no-repo', 'large', 'problems'] as const;
export type Scenario = (typeof SCENARIOS)[number];

export function isScenario(value: string | null): value is Scenario {
    return SCENARIOS.includes(value as Scenario);
}

/**
 * What the scenario's project holds, its changes, commits and notes alike: a review's, many more of
 * each in `large`, none in `clean`.
 */
export function scenarioData(scenario: Scenario): 'review' | 'large' | null {
    if (scenario === 'clean') return null;
    return scenario === 'large' ? 'large' : 'review';
}
