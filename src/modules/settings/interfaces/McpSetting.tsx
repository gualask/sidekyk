import { Switch } from '@base-ui/react/switch';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/shared/i18n';
import { CopyIcon } from '@/shared/ui/CopyIcon';
import { copyLabel, useCopyToClipboard } from '@/shared/ui/hooks/use-copy-to-clipboard';
import { useSettingsPort } from '../application/settings.port';
import { Setting } from './Setting';

export function McpSetting({
    enabled,
    onChange,
}: {
    enabled: boolean;
    onChange: (enabled: boolean) => void;
}) {
    const { t } = useTranslation();
    return (
        <>
            <Setting label={t('agents.enable')} description={t('agents.scope')}>
                {(labelId) => (
                    <Switch.Root
                        aria-labelledby={labelId}
                        className="switch"
                        checked={enabled}
                        onCheckedChange={onChange}
                    >
                        <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                )}
            </Setting>
            {enabled ? <McpConfiguration /> : null}
        </>
    );
}

function McpConfiguration() {
    const port = useSettingsPort();
    const i18n = useTranslation();
    const { t } = i18n;
    const { copy, copied } = useCopyToClipboard();
    const executable = useQuery({
        queryKey: ['settings', 'agent-executable'],
        queryFn: () => port.agentExecutable(),
        staleTime: Number.POSITIVE_INFINITY,
    });
    if (executable.isPending) return null;
    const config = clientConfiguration(executable.data ?? 'sidekyk');
    return (
        <div className="flex flex-col gap-2 pb-2">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">{t('agents.config')}</span>
                <button
                    className="btn-ghost-sm"
                    type="button"
                    onClick={() => void copy('mcp', config)}
                >
                    <CopyIcon copied={copied} />
                    {copyLabel(copied, t('agents.copy'), i18n)}
                </button>
            </div>
            <pre className="select-text whitespace-pre-wrap break-all rounded-md border border-ui-border bg-ui-surface-raised p-2 text-[11px] leading-4">
                {config}
            </pre>
            <p className="text-xs text-ui-text-muted">{t('agents.launch')}</p>
        </div>
    );
}

function clientConfiguration(command: string) {
    return JSON.stringify({ mcpServers: { sidekyk: { command, args: ['--mcp'] } } }, null, 2);
}
