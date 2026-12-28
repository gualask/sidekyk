import { IconCheck, IconRefresh } from '@tabler/icons-react';
import { type MessageKey, useTranslation } from '@/shared/i18n';
import { useMcpClient } from '../application/mcp-clients';
import { mcpChange } from '../domain/mcp-clients';
import type { McpClient, McpClientStatus } from '../domain/settings.types';

const STATUS = {
    installed: 'agents.installed',
    manual: 'agents.manual',
    conflict: 'agents.conflict',
    cliMissing: 'agents.cliMissing',
    available: 'agents.notInstalled',
} satisfies Record<McpClientStatus, MessageKey>;

type Registration = ReturnType<typeof useMcpClient>;

export function McpClientRow({ client, enabled }: { client: McpClient; enabled: boolean }) {
    const { t } = useTranslation();
    const name = t(client === 'codex' ? 'agents.codex' : 'agents.claudeCode');
    const registration = useMcpClient(client);
    const { status, failed } = registration;
    const action = status && !failed ? mcpChange(status, enabled) : null;
    const warning = failed || status === 'conflict';

    return (
        <div className="flex min-h-11 items-center gap-2 py-1.5 text-xs">
            <span className="shrink-0 font-semibold">{name}</span>
            <span
                aria-live="polite"
                className={`ml-auto flex items-center gap-1 text-right ${warning ? 'text-ui-warning-soft-text' : 'text-ui-text-muted'}`}
            >
                <ClientStatus registration={registration} canInstall={action?.install} />
            </span>
            <ClientAction registration={registration} name={name} install={action?.install} />
        </div>
    );
}

function ClientStatus({
    registration,
    canInstall,
}: {
    registration: Registration;
    canInstall?: boolean;
}) {
    const { t } = useTranslation();
    const { busy, failed, status } = registration;
    if (busy) return t('common.loading');
    if (failed) return t(failed === 'read' ? 'agents.checkFailed' : 'agents.changeFailed');
    if (!status || canInstall) return null;
    return (
        <>
            {status === 'installed' ? <IconCheck size={14} className="text-ui-success" /> : null}
            {t(STATUS[status])}
        </>
    );
}

function ClientAction({
    registration,
    name,
    install,
}: {
    registration: Registration;
    name: string;
    install?: boolean;
}) {
    const { t } = useTranslation();
    const { busy, failed, status, change, recheck } = registration;
    if (install !== undefined) {
        return (
            <button
                className="btn-ghost-sm min-h-7 min-w-20 shrink-0 justify-center"
                type="button"
                disabled={busy}
                aria-label={t(install ? 'agents.installIn' : 'agents.removeFrom', { client: name })}
                onClick={() => change(install)}
            >
                {t(install ? 'agents.install' : 'common.remove')}
            </button>
        );
    }
    if (!failed && status !== 'conflict' && status !== 'cliMissing') return null;
    const label = t('agents.recheck', { client: name });
    return (
        <button
            className="btn-icon h-7 w-7"
            type="button"
            title={label}
            aria-label={label}
            disabled={busy}
            onClick={recheck}
        >
            <IconRefresh size={15} />
        </button>
    );
}
