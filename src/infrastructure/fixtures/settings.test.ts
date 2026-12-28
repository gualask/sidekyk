import { expect, it } from 'vitest';
import { fixtureSettings } from './settings';

it('keeps registrations local to the fixture and independent of the access switch', async () => {
    const first = fixtureSettings('review');
    const second = fixtureSettings('review');
    const off = await first.getSettings();
    expect(await first.setMcpClient('codex', true)).toBe('available');
    const on = await first.setSettings({ ...off, mcpEnabled: true });
    expect(on.mcpEnabled).toBe(true);
    expect(await first.setMcpClient('codex', true)).toBe('installed');
    expect(await second.mcpClientStatus('codex')).toBe('available');
    await first.setSettings(off);
    expect(await first.mcpClientStatus('codex')).toBe('installed');
    expect(await first.setMcpClient('codex', false)).toBe('available');
    expect((await first.getSettings()).mcpEnabled).toBe(false);
});
