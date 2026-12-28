import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { McpClient } from '../domain/settings.types';
import { useSettingsPort } from './settings.port';

/** Check on opening the section and on request. Writes return the verified registration. */
export function useMcpClient(client: McpClient) {
    const port = useSettingsPort();
    const cache = useQueryClient();
    const key = ['settings', 'mcp-client', client] as const;
    const pending = useIsMutating({ mutationKey: key }) > 0;
    const query = useQuery({
        queryKey: key,
        queryFn: () => port.mcpClientStatus(client),
        retry: false,
        refetchOnWindowFocus: false,
    });
    const mutation = useMutation({
        mutationKey: key,
        retry: false,
        mutationFn: (install: boolean) => port.setMcpClient(client, install),
        onSuccess: (status) => cache.setQueryData(key, status),
    });
    return {
        status: query.data,
        busy: query.isFetching || pending,
        failed: query.isError ? 'read' : mutation.isError ? 'write' : null,
        change: mutation.mutate,
        recheck: () => {
            mutation.reset();
            void query.refetch();
        },
    };
}
