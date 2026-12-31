import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { type ProjectFolderPort, ProjectFolderProvider } from './project-folder.port';

/**
 * The providers a hook of this module reads, for `renderHook`: a query client of its own, answers
 * not retried, and a port with only the methods the hook calls.
 */
export function projectFolderWrapper(methods: Partial<ProjectFolderPort>) {
    const port = methods as ProjectFolderPort;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <ProjectFolderProvider value={port}>{children}</ProjectFolderProvider>
        </QueryClientProvider>
    );
}
