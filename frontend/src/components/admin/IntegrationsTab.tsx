import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { Button, Chip, Spinner, toast } from '@heroui/react';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  KeyRound,
  Network,
  Plug,
  RefreshCw,
  UserCog,
} from 'lucide-react';
import { adminApi } from '@/lib/endpoints';
import { getServerUrl } from '@/lib/runtimeConfig';
import { useConfirm } from '@/components/ConfirmProvider';
import type { IntegrationsResponse, LdapSyncSummary } from '@/types/admin';
import {
  AdminCard,
  AdminErrorBanner,
  AdminRefreshButton,
  CodeSnippet,
  CopyButton,
  useAdminAccess,
  type TFunc,
} from './AdminPrimitives';

const INTEGRATIONS_DOCS_URL = 'https://echochat.netlify.app/docs/admin/integraciones/';

function StatusPill({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active?: boolean;
  activeLabel: string;
  inactiveLabel: string;
}) {
  return (
    <Chip size="sm" variant="soft" color={active ? 'success' : 'default'} className="gap-1">
      {active ? <CheckCircle2 size={12} /> : <Circle size={12} />}
      {active ? activeLabel : inactiveLabel}
    </Chip>
  );
}

function IntegrationRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator py-2.5 last:border-0">
      <span className="text-xs font-medium text-muted">{label}</span>
      <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}

function OnOffChip({ on, t }: { on?: boolean; t: TFunc }) {
  return (
    <Chip size="sm" variant="soft" color={on ? 'accent' : 'default'}>
      {on ? t('admin.integrations.ldap.on') : t('admin.integrations.ldap.off')}
    </Chip>
  );
}

function EnvVarBadges({ vars }: { vars: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {vars.map((v) => (
        <code
          key={v}
          className="rounded-md border border-separator bg-default/50 px-2 py-0.5 font-mono text-[11px] text-foreground"
        >
          {v}
        </code>
      ))}
    </div>
  );
}

export default function IntegrationsTab({ t }: { t: TFunc }) {
  const { canUsers } = useAdminAccess();
  const confirm = useConfirm();
  const [data, setData] = useState<IntegrationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<LdapSyncSummary | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getIntegrations();
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const handleSync = async () => {
    if (data?.ldap?.deprovision) {
      const ok = await confirm({
        status: 'warning',
        title: t('admin.integrations.ldap.syncConfirmTitle'),
        message: t('admin.integrations.ldap.syncConfirmDeprovision'),
        confirmLabel: t('admin.integrations.ldap.syncNow'),
      });
      if (!ok) return;
    }

    setSyncing(true);
    try {
      const res = await adminApi.syncLdap();
      setSyncResult(res.data);
      const { created = 0, updated = 0, disabled = 0, failed = 0 } = res.data || {};
      toast.success(t('admin.integrations.ldap.syncResult', { created, updated, disabled, failed }));
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : t('admin.common.saveError'));
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !data) {
    return <div className="flex justify-center py-12"><Spinner size="lg" /></div>;
  }

  if (error && !data) {
    return (
      <AdminErrorBanner
        message={error}
        onRetry={() => load(false)}
        retryLabel={t('admin.common.retry')}
      />
    );
  }

  const ldap = data?.ldap;
  const sso = data?.sso;
  const scim = data?.scim;
  const activeCount = [ldap?.enabled, sso?.enabled, scim?.enabled].filter(Boolean).length;
  const scimEndpoint = `${getServerUrl() || window.location.origin}/scim/v2`;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {error && (
        <AdminErrorBanner
          message={error}
          onRetry={() => load(true)}
          retryLabel={t('admin.common.retry')}
        />
      )}

      {/* Summary & quick actions bar */}
      <div className="echo-panel-solid echo-border flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Chip size="sm" variant="soft" color={activeCount > 0 ? 'success' : 'default'}>
            {t('admin.integrations.activeSummary', { count: activeCount, total: 3 })}
          </Chip>
          <span className="text-xs text-muted">{t('admin.integrations.docsHint')}</span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={INTEGRATIONS_DOCS_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-separator bg-default/50 px-3 text-xs font-medium text-foreground transition-colors hover:bg-default"
          >
            {t('admin.integrations.docsLink')}
            <ExternalLink size={12} />
          </a>
          <AdminRefreshButton
            onPress={() => load(true)}
            loading={refreshing}
            label={t('admin.common.refresh')}
          />
        </div>
      </div>

      {/* Balanced grid filling full width: 3 equal columns when LDAP is off, or full-width LDAP + 2 cols below when enabled */}
      <div className={ldap?.enabled ? 'grid grid-cols-1 gap-4 xl:grid-cols-2' : 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'}>
        {/* LDAP / Active Directory */}
        <AdminCard
          icon={Network}
          title={t('admin.integrations.ldap.title')}
          subtitle={t('admin.integrations.ldap.subtitle')}
          className={ldap?.enabled ? 'xl:col-span-2' : ''}
          action={(
            <StatusPill
              active={ldap?.enabled}
              activeLabel={t('admin.integrations.ldap.connected')}
              inactiveLabel={t('admin.integrations.ldap.disabled')}
            />
          )}
        >
          {ldap?.enabled ? (
            <>
              <div className="rounded-xl border border-separator bg-default/40 px-4">
                {ldap.url && (
                  <IntegrationRow label={t('admin.integrations.ldap.serverUrl')}>
                    <code className="max-w-[300px] truncate font-mono text-xs text-foreground" title={ldap.url}>
                      {ldap.url}
                    </code>
                    <CopyButton value={ldap.url} label={t('admin.common.copy')} copiedLabel={t('admin.common.copied')} />
                  </IntegrationRow>
                )}
                <IntegrationRow label={t('admin.integrations.ldap.baseDn')}>
                  <code className="max-w-[300px] truncate font-mono text-xs text-foreground" title={ldap.base_dn || ''}>
                    {ldap.base_dn || '—'}
                  </code>
                  {ldap.base_dn && (
                    <CopyButton value={ldap.base_dn} label={t('admin.common.copy')} copiedLabel={t('admin.common.copied')} />
                  )}
                </IntegrationRow>
                <IntegrationRow label={t('admin.integrations.ldap.autoSync')}>
                  {ldap.sync_enabled && (
                    <code className="rounded bg-default px-1.5 py-0.5 font-mono text-xs text-muted">
                      {ldap.sync_cron}
                    </code>
                  )}
                  <OnOffChip on={ldap.sync_enabled} t={t} />
                </IntegrationRow>
                <IntegrationRow label={t('admin.integrations.ldap.deprovision')}>
                  <OnOffChip on={ldap.deprovision} t={t} />
                </IntegrationRow>
                <IntegrationRow label={t('admin.integrations.ldap.syncRoles')}>
                  <OnOffChip on={ldap.sync_roles} t={t} />
                </IntegrationRow>
              </div>

              {canUsers && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button variant="secondary" className="gap-2" isPending={syncing} onPress={handleSync}>
                    <RefreshCw size={15} />
                    {t('admin.integrations.ldap.syncNow')}
                  </Button>
                  {syncResult && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="font-medium tabular-nums text-foreground">
                        {t('admin.integrations.ldap.syncSummaryFull', {
                          total: syncResult.total ?? 0,
                          created: syncResult.created ?? 0,
                          updated: syncResult.updated ?? 0,
                          reactivated: syncResult.reactivated ?? 0,
                          disabled: syncResult.disabled ?? 0,
                          failed: syncResult.failed ?? 0,
                        })}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-xs leading-relaxed text-muted">{t('admin.integrations.ldap.disabledHint')}</p>
              <EnvVarBadges vars={['LDAP_URL', 'LDAP_BIND_DN', 'LDAP_BASE_DN']} />
            </div>
          )}
        </AdminCard>

        {/* SSO / OIDC */}
        <AdminCard
          icon={KeyRound}
          title={t('admin.integrations.sso.title')}
          subtitle={t('admin.integrations.sso.subtitle')}
          action={(
            <StatusPill
              active={sso?.enabled}
              activeLabel={t('admin.integrations.sso.enabled')}
              inactiveLabel={t('admin.integrations.sso.disabled')}
            />
          )}
        >
          {sso?.enabled ? (
            <div className="flex flex-col gap-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {t('admin.integrations.sso.providers')}
              </p>
              {sso.providers?.length ? (
                <div className="flex flex-wrap gap-2">
                  {sso.providers.map((p) => (
                    <Chip key={p.name} variant="soft" color="accent" className="gap-1.5">
                      <Plug size={13} />
                      {p.label}
                    </Chip>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">{t('admin.integrations.sso.noProviders')}</p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-xs leading-relaxed text-muted">{t('admin.integrations.sso.disabledHint')}</p>
              <EnvVarBadges vars={['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET']} />
            </div>
          )}
        </AdminCard>

        {/* SCIM 2.0 */}
        <AdminCard
          icon={UserCog}
          title={t('admin.integrations.scim.title')}
          subtitle={t('admin.integrations.scim.subtitle')}
          action={(
            <StatusPill
              active={scim?.enabled}
              activeLabel={t('admin.integrations.scim.enabled')}
              inactiveLabel={t('admin.integrations.scim.disabled')}
            />
          )}
        >
          {scim?.enabled ? (
            <div className="flex flex-col gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {t('admin.integrations.scim.endpoint')}
              </p>
              <CodeSnippet
                value={scimEndpoint}
                copyLabel={t('admin.common.copy')}
                copiedLabel={t('admin.common.copied')}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-xs leading-relaxed text-muted">{t('admin.integrations.scim.disabledHint')}</p>
              <EnvVarBadges vars={['SCIM_ENABLED=true', 'SCIM_TOKEN']} />
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
