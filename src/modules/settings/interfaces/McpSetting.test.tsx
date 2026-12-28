// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { type SettingsPort, SettingsProvider } from '../application/settings.port';
import type { McpClient, McpClientStatus } from '../domain/settings.types';
import { McpSetting } from './McpSetting';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

const command = 'C:\\Program Files\\Sidekyk\\sidekyk.exe';

function setup() {
    let intersect: (visible: boolean) => void;
    const disconnect = vi.fn();
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
                intersect = (visible) => callback([{ isIntersecting: visible }]);
            }
            observe() {}
            disconnect = disconnect;
        },
    );
    const states: Record<McpClient, McpClientStatus> = {
        codex: 'available',
        claudeCode: 'available',
    };
    const agentExecutable = vi.fn(async () => command);
    const mcpClientStatus = vi.fn<SettingsPort['mcpClientStatus']>(
        async (client) => states[client],
    );
    const setMcpClient = vi.fn<SettingsPort['setMcpClient']>(async (client, installed) => {
        states[client] = installed ? 'installed' : 'available';
        return states[client];
    });
    const port = {
        agentExecutable,
        mcpClientStatus,
        setMcpClient,
    } as Partial<SettingsPort> as SettingsPort;
    const cache = new QueryClient();
    const onChange = vi.fn();
    const view = document.createElement('div');
    const root = createRoot(view);
    const render = (enabled: boolean) =>
        act(() => {
            root.render(
                <QueryClientProvider client={cache}>
                    <SettingsProvider value={port}>
                        <McpSetting enabled={enabled} onChange={onChange} />
                    </SettingsProvider>
                </QueryClientProvider>,
            );
        });
    const button = (label: string) =>
        Array.from(view.querySelectorAll('button')).find(
            (item) => (item.getAttribute('aria-label') ?? item.textContent) === label,
        );
    const click = (label: string) => {
        const item = button(label);
        if (!item) throw new Error(`Missing button: ${label}`);
        act(() => item.click());
    };
    return {
        view,
        render,
        click,
        button,
        onChange,
        states,
        mcpClientStatus,
        setMcpClient,
        agentExecutable,
        disconnect,
        show: (visible = true) => act(() => intersect(visible)),
        close() {
            act(() => root.unmount());
            cache.clear();
        },
    };
}

it('waits for visible rows and keeps the manual configuration available while enabled', async () => {
    const ui = setup();
    try {
        ui.render(false);
        expect(ui.agentExecutable).not.toHaveBeenCalled();
        expect(ui.mcpClientStatus).not.toHaveBeenCalled();
        act(() => ui.view.querySelector<HTMLElement>('[role=switch]')?.click());
        expect(ui.onChange.mock.calls[0]?.[0]).toBe(true);
        ui.render(true);
        ui.show(false);
        expect(ui.agentExecutable).not.toHaveBeenCalled();
        expect(ui.mcpClientStatus).not.toHaveBeenCalled();
        ui.show();
        await vi.waitFor(() => expect(ui.button('Copy configuration')).toBeDefined());
        expect(ui.disconnect).toHaveBeenCalledOnce();
        expect(ui.mcpClientStatus).toHaveBeenCalledTimes(2);
        expect(ui.mcpClientStatus).toHaveBeenCalledWith('codex');
        expect(ui.mcpClientStatus).toHaveBeenCalledWith('claudeCode');
        expect(ui.setMcpClient).not.toHaveBeenCalled();
        expect(ui.view.querySelector('pre')).toBeNull();
        ui.click('Other MCP clients');
        expect(JSON.parse(ui.view.querySelector('pre')?.textContent ?? '')).toEqual({
            mcpServers: { sidekyk: { command, args: ['--mcp'] } },
        });
        ui.render(false);
        expect(ui.view.querySelector('pre')).toBeNull();
        expect(ui.button('Copy configuration')).toBeUndefined();
    } finally {
        ui.close();
    }
});

it('installs only the chosen client and allows removal with access off', async () => {
    const ui = setup();
    try {
        ui.render(true);
        ui.show();
        await vi.waitFor(() => expect(ui.button('Install Sidekyk in Codex')).toBeDefined());
        ui.click('Install Sidekyk in Codex');
        await vi.waitFor(() => expect(ui.button('Remove Sidekyk from Codex')).toBeDefined());
        expect(ui.button('Install Sidekyk in Claude Code')).toBeDefined();
        ui.render(false);
        expect(ui.setMcpClient.mock.calls).toEqual([['codex', true]]);
        ui.click('Manage MCP installations');
        ui.show();
        await vi.waitFor(() =>
            expect(ui.button('Remove Sidekyk from Codex')?.disabled).toBe(false),
        );
        expect(ui.button('Install Sidekyk in Claude Code')).toBeUndefined();
        ui.click('Remove Sidekyk from Codex');
        await vi.waitFor(() => expect(ui.button('Remove Sidekyk from Codex')).toBeUndefined());
        expect(ui.setMcpClient.mock.calls).toEqual([
            ['codex', true],
            ['codex', false],
        ]);
        expect(ui.onChange).not.toHaveBeenCalled();
    } finally {
        ui.close();
    }
});

it('protects existing entries and offers manual setup and a fresh check for a missing CLI', async () => {
    const ui = setup();
    try {
        ui.states.codex = 'conflict';
        ui.states.claudeCode = 'cliMissing';
        ui.render(true);
        ui.show();
        await vi.waitFor(() => expect(ui.view.textContent).toContain('CLI not found'));
        expect(ui.view.textContent).toContain('Another entry');
        expect(ui.button('Remove Sidekyk from Codex')).toBeUndefined();
        expect(ui.button('Install Sidekyk in Codex')).toBeUndefined();
        expect(ui.button('Copy configuration')).toBeDefined();
        ui.states.claudeCode = 'manual';
        ui.click('Check Claude Code again');
        await vi.waitFor(() => expect(ui.view.textContent).toContain('Configured manually'));
        expect(ui.button('Remove Sidekyk from Claude Code')).toBeUndefined();
        expect(ui.setMcpClient).not.toHaveBeenCalled();
    } finally {
        ui.close();
    }
});

it('never retries a write and shows the verified registration after a failed change', async () => {
    const ui = setup();
    try {
        ui.mcpClientStatus.mockImplementation(async (client) => {
            if (client === 'codex') throw new Error('private data');
            return ui.states[client];
        });
        ui.setMcpClient.mockRejectedValueOnce(new Error('private data'));
        ui.render(true);
        ui.show();
        await vi.waitFor(() => expect(ui.view.textContent).toContain('Could not read'));
        expect(ui.button('Install Sidekyk in Codex')).toBeUndefined();
        ui.click('Install Sidekyk in Claude Code');
        await vi.waitFor(() => expect(ui.view.textContent).toContain('Could not verify'));
        expect(ui.view.textContent).not.toContain('private data');
        ui.states.claudeCode = 'installed';
        ui.click('Check Claude Code again');
        await vi.waitFor(() => expect(ui.button('Remove Sidekyk from Claude Code')).toBeDefined());
        expect(ui.setMcpClient).toHaveBeenCalledExactlyOnceWith('claudeCode', true);
    } finally {
        ui.close();
    }
});
