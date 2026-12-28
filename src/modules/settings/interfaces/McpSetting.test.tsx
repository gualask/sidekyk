// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { type SettingsPort, SettingsProvider } from '../application/settings.port';
import { McpSetting } from './McpSetting';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('offers one launch command for all projects only while MCP is enabled', async () => {
    const command = 'C:\\Program Files\\Sidekyk\\sidekyk.exe';
    const agentExecutable = vi.fn(async () => command);
    const port = { agentExecutable } as unknown as SettingsPort;
    const client = new QueryClient();
    const onChange = vi.fn();
    const view = document.createElement('div');
    const root = createRoot(view);
    const render = (enabled: boolean) =>
        act(() => {
            root.render(
                <QueryClientProvider client={client}>
                    <SettingsProvider value={port}>
                        <McpSetting enabled={enabled} onChange={onChange} />
                    </SettingsProvider>
                </QueryClientProvider>,
            );
        });
    try {
        render(false);
        expect(agentExecutable).not.toHaveBeenCalled();
        expect(view.querySelector('pre')).toBeNull();
        act(() => view.querySelector<HTMLElement>('[role=switch]')?.click());
        expect(onChange.mock.calls[0]?.[0]).toBe(true);
        render(true);
        await vi.waitFor(() => expect(view.querySelector('pre')).not.toBeNull());
        const config = view.querySelector('pre')?.textContent ?? '';
        expect(JSON.parse(config)).toEqual({
            mcpServers: { sidekyk: { command, args: ['--mcp'] } },
        });
        render(false);
        expect(view.querySelector('pre')).toBeNull();
    } finally {
        act(() => root.unmount());
        client.clear();
    }
});
