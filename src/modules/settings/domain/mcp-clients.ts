import mcp from './mcp-contract.json';
import type { McpClientStatus } from './settings.types';

/** The desktop checks this same transition against a fresh read before every change. */
export function mcpChange(status: McpClientStatus, enabled: boolean) {
    const targets = enabled ? mcp.enabled : mcp.disabled;
    const target = targets[status] as McpClientStatus | null;
    return target ? { target, install: target === 'installed' } : null;
}

export function clientConfiguration(executable: string | null) {
    const server = { command: executable ?? mcp.server, args: [mcp.flag] };
    return JSON.stringify({ mcpServers: { [mcp.server]: server } }, null, 2);
}
