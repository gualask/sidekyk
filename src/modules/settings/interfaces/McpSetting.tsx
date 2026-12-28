import { Switch } from '@base-ui/react/switch';
import { IconChevronRight } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/shared/i18n';
import { CopyIcon } from '@/shared/ui/CopyIcon';
import { copyLabel, useCopyToClipboard } from '@/shared/ui/hooks/use-copy-to-clipboard';
import { useSettingsPort } from '../application/settings.port';
import { clientConfiguration } from '../domain/mcp-clients';
import { McpClientRow } from './McpClientRow';
import { Setting } from './Setting';

export function McpSetting({
    enabled,
    onChange,
}: {
    enabled: boolean;
    onChange: (enabled: boolean) => void;
}) {
    const { t } = useTranslation();
    const [manage, setManage] = useState(false);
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
            {enabled ? null : (
                <Disclosure
                    expanded={manage}
                    onToggle={() => setManage(!manage)}
                    label={t('agents.manage')}
                />
            )}
            {enabled || manage ? <McpClients enabled={enabled} /> : null}
        </>
    );
}

function Disclosure({
    expanded,
    onToggle,
    label,
}: {
    expanded: boolean;
    onToggle: () => void;
    label: string;
}) {
    return (
        <button
            className="btn-ghost-sm bg-transparent px-0"
            type="button"
            aria-expanded={expanded}
            onClick={onToggle}
        >
            <IconChevronRight size={14} className={expanded ? 'rotate-90' : ''} />
            {label}
        </button>
    );
}

function McpClients({ enabled }: { enabled: boolean }) {
    const { t } = useTranslation();
    const { section, seen } = useFirstView();
    return (
        <div ref={section} className="min-h-28 pb-2">
            <p className="mb-1.5 text-xs text-ui-text-muted">
                {t(enabled ? 'agents.installScope' : 'agents.off')}
            </p>
            {seen ? (
                <>
                    <div className="divide-y divide-ui-border rounded-lg border border-ui-border px-2.5">
                        <McpClientRow client="codex" enabled={enabled} />
                        <McpClientRow client="claudeCode" enabled={enabled} />
                    </div>
                    {enabled ? <McpConfiguration /> : null}
                </>
            ) : null}
        </div>
    );
}

/** The settings form scrolls. A client check can launch a CLI, so wait for the rows to
 * come into view and disconnect after the first look. */
function useFirstView() {
    const section = useRef<HTMLDivElement>(null);
    const [seen, setSeen] = useState(false);
    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setSeen(true);
                observer.disconnect();
            }
        });
        if (section.current) observer.observe(section.current);
        return () => observer.disconnect();
    }, []);
    return { section, seen };
}

function McpConfiguration() {
    const port = useSettingsPort();
    const executable = useQuery({
        queryKey: ['settings', 'agent-executable'],
        queryFn: () => port.agentExecutable(),
        staleTime: Number.POSITIVE_INFINITY,
    });
    if (executable.isPending) return null;
    return <ConfigurationPanel config={clientConfiguration(executable.data ?? null)} />;
}

function ConfigurationPanel({ config }: { config: string }) {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    return (
        <div className="mt-2 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
                <Disclosure
                    expanded={expanded}
                    onToggle={() => setExpanded(!expanded)}
                    label={t('agents.config')}
                />
                <CopyConfiguration config={config} />
            </div>
            {expanded ? (
                <>
                    <pre className="select-text whitespace-pre-wrap break-all rounded-md border border-ui-border bg-ui-surface-raised p-2 text-[11px] leading-4">
                        {config}
                    </pre>
                    <p className="text-xs text-ui-text-muted">{t('agents.launch')}</p>
                </>
            ) : null}
        </div>
    );
}

function CopyConfiguration({ config }: { config: string }) {
    const i18n = useTranslation();
    const { copy, copied } = useCopyToClipboard();
    return (
        <button className="btn-ghost-sm" type="button" onClick={() => void copy('mcp', config)}>
            <CopyIcon copied={copied} />
            {copyLabel(copied, i18n.t('agents.copy'), i18n)}
        </button>
    );
}
