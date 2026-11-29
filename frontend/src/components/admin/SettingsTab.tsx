import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Button,
  Checkbox,
  Chip,
  InputGroup,
  Label,
  Modal,
  Spinner,
  Switch,
  Tabs,
  TextField,
  toast,
} from '@heroui/react';
import {
  AlertTriangle,
  Bell,
  Mail,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { adminApi, notificationsApi } from '@/lib/endpoints';
import { NOTIFICATION_EVENTS } from '@/lib/notificationEvents';
import { formatAdminDateTime } from '@/lib/dates';
import { useConfirm } from '@/components/ConfirmProvider';
import type { NotificationEvent } from '@/types/notification';
import type { EmailLogEntry, SettingResponse } from '@/types/admin';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminRefreshButton,
  AdminTextField,
  type ChipColor,
  type TFunc,
} from './AdminPrimitives';

const EMAIL_STATUS_COLOR: Record<string, ChipColor> = {
  sent: 'success',
  pending: 'warning',
  failed: 'danger',
};

const POLICY_MANAGED_KEYS = new Set([
  'notifications_push_enabled',
  'notifications_email_enabled',
  'notification_defaults',
  'notification_locked_events',
]);

function inferUnitKey(key: string): string | null {
  if (key.endsWith('_mb')) return 'mb';
  if (key.endsWith('_seconds')) return 'seconds';
  if (key.endsWith('_minutes')) return 'minutes';
  if (key.endsWith('_days')) return 'days';
  return null;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

/* ── SMTP / Email Log Card ── */
function EmailAdminCard({ t }: { t: TFunc }) {
  const [log, setLog] = useState<{ configured: boolean; entries: EmailLogEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [to, setTo] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const { data } = await adminApi.getEmailLog();
      setLog(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const sendTest = async () => {
    setSending(true);
    try {
      const { data } = await adminApi.sendTestEmail(to.trim() || undefined);
      toast.success(t('admin.email.testSent', { to: data.to }));
      await load(true);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : t('admin.email.testError'));
    } finally {
      setSending(false);
    }
  };

  if (loading && !log) {
    return (
      <AdminCard icon={Mail} title={t('admin.email.title')}>
        <div className="flex justify-center py-6"><Spinner /></div>
      </AdminCard>
    );
  }

  return (
    <AdminCard
      icon={Mail}
      title={t('admin.email.title')}
      subtitle={log?.configured ? t('admin.email.configured') : t('admin.email.notConfigured')}
      action={(
        <>
          {log && (
            <Chip size="sm" variant="soft" color={log.configured ? 'success' : 'default'}>
              {log.configured ? t('admin.integrations.enabled') : t('admin.integrations.disabled')}
            </Chip>
          )}
          <AdminRefreshButton
            onPress={() => load(true)}
            loading={refreshing}
            label={t('admin.common.refresh')}
          />
        </>
      )}
    >
      {error && (
        <AdminErrorBanner
          message={error}
          onRetry={() => load(true)}
          retryLabel={t('admin.common.retry')}
        />
      )}

      {log?.configured && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <AdminTextField label={t('admin.email.testTo')} className="sm:max-w-sm">
            <InputGroup.Input
              type="email"
              value={to}
              placeholder={t('admin.email.testToPlaceholder')}
              onChange={(e) => setTo(e.target.value)}
            />
          </AdminTextField>
          <Button variant="secondary" isPending={sending} onPress={sendTest} className="shrink-0">
            <Send size={14} />
            {t('admin.email.sendTest')}
          </Button>
        </div>
      )}

      {log && log.entries.length === 0 ? (
        <div className="rounded-xl border border-separator bg-default/40 px-4 py-6 text-center text-xs text-muted">
          {t('admin.email.emptyLog')}
        </div>
      ) : log && log.entries.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-separator">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b border-separator bg-default/40 text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="px-3 py-2.5 font-semibold">{t('admin.email.colDate')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('admin.email.colTo')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('admin.email.colType')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('admin.email.colAttempts')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('admin.email.colStatus')}</th>
              </tr>
            </thead>
            <tbody>
              {log.entries.map((entry) => (
                <tr key={entry.id} className="border-t border-separator align-top transition-colors hover:bg-default/30">
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-muted">
                    {formatAdminDateTime(entry.created_at)}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="max-w-[220px] truncate text-foreground">{entry.to_address}</p>
                    {entry.username && <p className="text-xs text-muted">@{entry.username}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-foreground">
                    {t(`admin.email.templates.${entry.template}`, entry.template)}
                  </td>
                  <td className="px-3 py-2.5 text-xs tabular-nums text-muted">
                    {entry.attempts}
                  </td>
                  <td className="px-3 py-2.5">
                    <Chip size="sm" variant="soft" color={EMAIL_STATUS_COLOR[entry.status] || 'default'}>
                      {t(`admin.email.status.${entry.status}`)}
                    </Chip>
                    {entry.last_error && (
                      <p className="mt-1 max-w-xs break-words text-xs text-danger">{entry.last_error}</p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </AdminCard>
  );
}

/* ── Notification Policy Matrix Editor ── */
type ChannelKey = 'in_app' | 'push' | 'email';
type PolicyDefaults = Record<NotificationEvent, Record<ChannelKey, boolean>>;

interface PolicySnapshot {
  channels: { push: boolean; email: boolean };
  defaults: PolicyDefaults;
  locked: string[];
}

function serializePolicy(s: PolicySnapshot): string {
  return JSON.stringify({
    channels: s.channels,
    defaults: s.defaults,
    locked: [...s.locked].sort(),
  });
}

function NotificationPolicyEditor({ t, onSaved }: { t: TFunc; onSaved: () => void }) {
  const [channels, setChannels] = useState<{ push: boolean; email: boolean } | null>(null);
  const [defaults, setDefaults] = useState<PolicyDefaults | null>(null);
  const [locked, setLocked] = useState<Set<NotificationEvent>>(new Set());
  const [initialSnap, setInitialSnap] = useState<PolicySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data } = await notificationsApi.getPreferences();
      const lockedList = data.events.filter((e) => e.locked).map((e) => e.event_type);
      setChannels(data.channels);
      setDefaults(data.defaults);
      setLocked(new Set(lockedList));
      setInitialSnap({
        channels: data.channels,
        defaults: data.defaults,
        locked: lockedList,
      });
    } catch {
      setError(t('admin.notifications.loadError'));
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const isDirty = useMemo(() => {
    if (!channels || !defaults || !initialSnap) return false;
    return serializePolicy({ channels, defaults, locked: [...locked] }) !== serializePolicy(initialSnap);
  }, [channels, defaults, locked, initialSnap]);

  const discard = () => {
    if (!initialSnap) return;
    setChannels(initialSnap.channels);
    setDefaults(initialSnap.defaults);
    setLocked(new Set(initialSnap.locked as NotificationEvent[]));
  };

  const toggleDefault = (event: NotificationEvent, channel: ChannelKey, value: boolean) => {
    if (!defaults) return;
    setDefaults({ ...defaults, [event]: { ...defaults[event], [channel]: value } });
  };

  const toggleLocked = (event: NotificationEvent) => {
    const next = new Set(locked);
    if (next.has(event)) next.delete(event);
    else next.add(event);
    setLocked(next);
  };

  const save = async () => {
    if (!channels || !defaults) return;
    setBusy(true);
    try {
      const lockedArr = [...locked];
      await Promise.all([
        adminApi.updateSetting('notifications_push_enabled', channels.push),
        adminApi.updateSetting('notifications_email_enabled', channels.email),
        adminApi.updateSetting('notification_defaults', defaults),
        adminApi.updateSetting('notification_locked_events', lockedArr),
      ]);
      setInitialSnap({ channels, defaults, locked: lockedArr });
      toast.success(t('admin.notifications.saved'));
      onSaved();
    } catch {
      toast.danger(t('admin.notifications.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const channelLabel = (c: ChannelKey) =>
    c === 'in_app'
      ? t('settings.notifications.inApp')
      : c === 'push'
        ? t('settings.notifications.push')
        : t('settings.notifications.email');

  if (error && !channels) {
    return (
      <AdminCard icon={Bell} title={t('admin.notifications.title')}>
        <AdminErrorBanner message={error} onRetry={load} retryLabel={t('admin.common.retry')} />
      </AdminCard>
    );
  }

  if (!channels || !defaults) {
    return (
      <AdminCard icon={Bell} title={t('admin.notifications.title')}>
        <div className="flex justify-center py-6"><Spinner /></div>
      </AdminCard>
    );
  }

  return (
    <AdminCard
      icon={Bell}
      title={t('admin.notifications.title')}
      subtitle={t('admin.notifications.desc')}
      action={isDirty ? (
        <Chip size="sm" variant="soft" color="warning">
          {t('admin.settings.unsavedChanges')}
        </Chip>
      ) : undefined}
    >
      <div className="flex flex-wrap gap-6 rounded-xl border border-separator bg-default/40 px-4 py-3">
        <Switch isSelected={channels.push} onChange={(v) => setChannels({ ...channels, push: v })}>
          <Switch.Control><Switch.Thumb /></Switch.Control>
          <Switch.Content>{t('admin.notifications.pushEnabled')}</Switch.Content>
        </Switch>
        <Switch isSelected={channels.email} onChange={(v) => setChannels({ ...channels, email: v })}>
          <Switch.Control><Switch.Thumb /></Switch.Control>
          <Switch.Content>{t('admin.notifications.emailEnabled')}</Switch.Content>
        </Switch>
      </div>

      <div className="overflow-x-auto rounded-xl border border-separator">
        <table className="w-full min-w-[540px] text-sm">
          <thead>
            <tr className="border-b border-separator bg-default/40 text-left text-[11px] uppercase tracking-wider text-muted">
              <th className="px-3 py-2.5 font-semibold">{t('admin.notifications.event')}</th>
              <th className="px-3 py-2.5 text-center font-semibold">{t('settings.notifications.inApp')}</th>
              <th className="px-3 py-2.5 text-center font-semibold">
                <span className={!channels.push ? 'opacity-50' : ''}>{t('settings.notifications.push')}</span>
              </th>
              <th className="px-3 py-2.5 text-center font-semibold">
                <span className={!channels.email ? 'opacity-50' : ''}>{t('settings.notifications.email')}</span>
              </th>
              <th className="px-3 py-2.5 text-center font-semibold">{t('admin.notifications.lock')}</th>
            </tr>
          </thead>
          <tbody>
            {NOTIFICATION_EVENTS.map((event) => (
              <tr key={event} className="border-t border-separator transition-colors hover:bg-default/30">
                <td className="px-3 py-2.5 text-foreground">{t(`settings.notifications.events.${event}`)}</td>
                {(['in_app', 'push', 'email'] as const).map((channel) => {
                  const disabled = (channel === 'push' && !channels.push) || (channel === 'email' && !channels.email);
                  return (
                    <td key={channel} className={`px-3 py-2.5 text-center ${disabled ? 'opacity-40' : ''}`}>
                      <Switch
                        size="sm"
                        isDisabled={disabled}
                        aria-label={`${t(`settings.notifications.events.${event}`)} · ${channelLabel(channel)}`}
                        isSelected={defaults[event][channel]}
                        onChange={(v) => toggleDefault(event, channel, v)}
                      >
                        <Switch.Control><Switch.Thumb /></Switch.Control>
                      </Switch>
                    </td>
                  );
                })}
                <td className="px-3 py-2.5 text-center">
                  <Checkbox
                    aria-label={`${t('admin.notifications.lock')} · ${t(`settings.notifications.events.${event}`)}`}
                    isSelected={locked.has(event)}
                    onChange={() => toggleLocked(event)}
                  >
                    <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                  </Checkbox>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">{t('admin.notifications.lockHint')}</p>
        <div className="flex items-center gap-2">
          {isDirty && (
            <Button size="sm" variant="ghost" onPress={discard} isDisabled={busy}>
              <RotateCcw size={14} />
              {t('admin.settings.discard')}
            </Button>
          )}
          <Button size="sm" isPending={busy} isDisabled={!isDirty} onPress={save}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </AdminCard>
  );
}

/* ── Main SettingsTab ── */
export default function SettingsTab({ t }: { t: TFunc }) {
  const confirm = useConfirm();
  const [settings, setSettings] = useState<SettingResponse[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Typed edit modal state
  const [editing, setEditing] = useState<SettingResponse | null>(null);
  const [valueText, setValueText] = useState('');
  const [arrayItems, setArrayItems] = useState<string[]>([]);
  const [newArrayItem, setNewArrayItem] = useState('');
  const [rawJsonMode, setRawJsonMode] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getSettings();
      setSettings(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const categories = useMemo(() => {
    const cats = [...new Set(settings.map((s) => s.category).filter((c): c is string => Boolean(c)))];
    return ['all', ...cats.sort()];
  }, [settings]);

  const categoryLabel = useCallback((cat: string) => {
    if (cat === 'all') return t('admin.settings.all');
    return t(`admin.settings.categoryNames.${cat}`, cat);
  }, [t]);

  const unitLabel = useCallback((unitKey: string | null) => {
    if (!unitKey) return '';
    return t(`admin.settings.units.${unitKey}`, unitKey);
  }, [t]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return settings
      .filter((s) => !POLICY_MANAGED_KEYS.has(s.key))
      .filter((s) => category === 'all' || s.category === category)
      .filter((s) => {
        if (!q) return true;
        return (
          s.key.toLowerCase().includes(q)
          || (s.description || '').toLowerCase().includes(q)
          || (s.category || '').toLowerCase().includes(q)
        );
      });
  }, [settings, category, search]);

  const handleToggleBoolean = async (setting: SettingResponse, nextVal: boolean) => {
    const prev = setting.value;
    setTogglingKey(setting.key);
    setSettings((list) => list.map((s) => (s.key === setting.key ? { ...s, value: nextVal } : s)));
    try {
      const { data } = await adminApi.updateSetting(setting.key, nextVal);
      setSettings((list) => list.map((s) => (s.key === setting.key ? data : s)));
      toast.success(t('admin.settings.saved'));
    } catch (err) {
      setSettings((list) => list.map((s) => (s.key === setting.key ? { ...s, value: prev } : s)));
      toast.danger(err instanceof Error ? err.message : t('admin.settings.saveError'));
    } finally {
      setTogglingKey(null);
    }
  };

  const openEdit = (setting: SettingResponse) => {
    setEditing(setting);
    setModalError(null);
    setNewArrayItem('');
    setRawJsonMode(false);
    if (isStringArray(setting.value)) {
      setArrayItems([...setting.value]);
      setValueText(JSON.stringify(setting.value, null, 2));
    } else if (typeof setting.value === 'string' || typeof setting.value === 'number') {
      setArrayItems([]);
      setValueText(String(setting.value));
    } else {
      setArrayItems([]);
      setValueText(JSON.stringify(setting.value, null, 2));
    }
  };

  const addArrayItem = () => {
    const trimmed = newArrayItem.trim();
    if (!trimmed) return;
    if (arrayItems.includes(trimmed)) {
      setNewArrayItem('');
      return;
    }
    const next = [...arrayItems, trimmed];
    setArrayItems(next);
    setValueText(JSON.stringify(next, null, 2));
    setNewArrayItem('');
    setModalError(null);
  };

  const removeArrayItem = (item: string) => {
    const next = arrayItems.filter((x) => x !== item);
    setArrayItems(next);
    setValueText(JSON.stringify(next, null, 2));
  };

  const handleSave = async () => {
    if (!editing) return;
    setModalError(null);

    let parsed: unknown;
    const orig = editing.value;

    if (typeof orig === 'number') {
      const trimmed = valueText.trim();
      const num = Number(trimmed);
      if (!trimmed || !Number.isFinite(num) || num < 0) {
        setModalError(t('admin.settings.invalidNumber'));
        return;
      }
      parsed = num;
    } else if (isStringArray(orig) && !rawJsonMode) {
      parsed = arrayItems;
    } else if (typeof orig === 'string') {
      parsed = valueText;
    } else {
      try {
        parsed = JSON.parse(valueText);
      } catch {
        setModalError(t('admin.settings.invalidJson'));
        return;
      }
    }

    // Confirmación para retención destructiva de mensajes
    if (editing.key === 'message_retention_days' && typeof parsed === 'number' && parsed > 0) {
      const ok = await confirm({
        title: t('admin.settings.retentionConfirmTitle'),
        message: t('admin.settings.retentionConfirmMessage', { days: parsed }),
        confirmLabel: t('common.save'),
        status: 'danger',
      });
      if (!ok) return;
    }

    setBusy(true);
    try {
      const { data } = await adminApi.updateSetting(editing.key, parsed);
      setSettings((list) => list.map((s) => (s.key === editing.key ? data : s)));
      setEditing(null);
      toast.success(t('admin.settings.saved'));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('admin.settings.saveError'));
    } finally {
      setBusy(false);
    }
  };

  if (loading && settings.length === 0) {
    return <div className="flex justify-center py-12"><Spinner size="lg" /></div>;
  }

  const editingUnit = editing ? unitLabel(inferUnitKey(editing.key)) : '';
  const editingIsNumber = editing ? typeof editing.value === 'number' : false;
  const editingIsStringArray = editing ? isStringArray(editing.value) : false;
  const editingIsString = editing ? typeof editing.value === 'string' : false;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {error && (
        <AdminErrorBanner
          message={error}
          onRetry={() => load(true)}
          retryLabel={t('admin.common.retry')}
        />
      )}

      {/* Search + Refresh toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TextField aria-label={t('admin.settings.searchPlaceholder')} className="w-full sm:max-w-sm">
          <InputGroup fullWidth variant="secondary">
            <InputGroup.Prefix><Search size={14} className="text-muted" /></InputGroup.Prefix>
            <InputGroup.Input
              placeholder={t('admin.settings.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <InputGroup.Suffix>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={t('admin.common.clearFilters')}
                  className="h-6 w-6 min-w-0"
                  onPress={() => setSearch('')}
                >
                  <X size={13} />
                </Button>
              </InputGroup.Suffix>
            )}
          </InputGroup>
        </TextField>

        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-muted">
            {t('admin.settings.count', { count: filtered.length })}
          </span>
          <AdminRefreshButton
            onPress={() => load(true)}
            loading={refreshing}
            label={t('admin.common.refresh')}
          />
        </div>
      </div>

      {/* Category tabs with clean horizontal overflow */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <Tabs
          selectedKey={category}
          onSelectionChange={(key) => setCategory(String(key))}
          className="w-fit min-w-0"
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label={t('admin.settings.categories')} className="inline-flex w-fit">
              {categories.map((cat) => (
                <Tabs.Tab key={cat} id={cat} className="w-auto shrink-0 whitespace-nowrap px-3">
                  {categoryLabel(cat)}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      </div>

      {/* Discoverability shortcut to Notifications & Email when browsing "All" */}
      {category === 'all' && !search.trim() && (
        <div className="echo-panel-solid echo-border flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft echo-accent-fg">
              <Bell size={17} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{t('admin.settings.notificationsShortcutTitle')}</p>
              <p className="text-xs text-muted">{t('admin.settings.notificationsShortcutDesc')}</p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onPress={() => setCategory('notifications')}>
            {t('admin.settings.openNotifications')}
          </Button>
        </div>
      )}

      {/* Rich editors for Notifications & Email */}
      {category === 'notifications' && (
        <div className="flex flex-col gap-5">
          <NotificationPolicyEditor t={t} onSaved={() => void load(true)} />
          <EmailAdminCard t={t} />
        </div>
      )}

      {/* Typed settings list */}
      {filtered.length === 0 ? (
        category !== 'notifications' && (
          <AdminEmptyState
            icon={SlidersHorizontal}
            title={t('admin.settings.emptyTitle')}
            description={t('admin.settings.emptyDesc')}
            action={search ? (
              <Button size="sm" variant="secondary" onPress={() => setSearch('')}>
                {t('admin.common.clearFilters')}
              </Button>
            ) : undefined}
          />
        )
      ) : (
        <div className="echo-panel-solid echo-border divide-y divide-separator overflow-hidden rounded-2xl border">
          {filtered.map((s) => {
            const isBool = typeof s.value === 'boolean';
            const isNum = typeof s.value === 'number';
            const arrValue = isStringArray(s.value) ? s.value : null;
            const unit = isNum ? unitLabel(inferUnitKey(s.key)) : '';

            return (
              <div
                key={s.key}
                className="flex min-w-0 flex-col gap-3 px-5 py-4 transition-colors hover:bg-default/25 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-sm font-semibold text-foreground">{s.key}</p>
                    {category === 'all' && s.category && (
                      <Chip size="sm" variant="soft">{categoryLabel(s.category)}</Chip>
                    )}
                    {s.key === 'message_retention_days' && (
                      <Chip size="sm" variant="soft" color="warning">
                        <AlertTriangle size={11} className="mr-1 inline" />
                        {t('admin.settings.sensitiveBadge')}
                      </Chip>
                    )}
                  </div>
                  {s.description && (
                    <p className="mt-1 text-xs leading-relaxed text-muted">{s.description}</p>
                  )}
                  {arrValue && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {arrValue.slice(0, 4).map((mime) => (
                        <span
                          key={mime}
                          className="max-w-[220px] truncate rounded-md border border-separator bg-default/50 px-2 py-0.5 font-mono text-[11px] text-foreground"
                          title={mime}
                        >
                          {mime}
                        </span>
                      ))}
                      {arrValue.length > 4 && (
                        <Chip size="sm" variant="soft" color="accent">
                          +{arrValue.length - 4} {t('admin.settings.moreItems')}
                        </Chip>
                      )}
                    </div>
                  )}
                </div>

                {/* Right-aligned value + control */}
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  {isBool ? (
                    <Switch
                      aria-label={s.key}
                      isSelected={Boolean(s.value)}
                      isDisabled={togglingKey === s.key}
                      onChange={(next) => void handleToggleBoolean(s, next)}
                    >
                      <Switch.Control><Switch.Thumb /></Switch.Control>
                    </Switch>
                  ) : (
                    <>
                      {!arrValue && (
                        <div className="max-w-[240px] truncate rounded-lg border border-separator bg-default/50 px-2.5 py-1 font-mono text-xs tabular-nums text-foreground" title={typeof s.value === 'string' ? s.value : JSON.stringify(s.value)}>
                          {isNum
                            ? `${s.value}${unit ? ` ${unit}` : ''}`
                            : typeof s.value === 'string'
                              ? s.value
                              : JSON.stringify(s.value)}
                        </div>
                      )}
                      <Button size="sm" variant="secondary" onPress={() => openEdit(s)}>
                        <Pencil size={13} />
                        {t('admin.settings.edit')}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Typed Edit Modal */}
      <Modal isOpen={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <Modal.Backdrop variant="blur">
          <Modal.Container placement="center" size={editingIsStringArray ? 'lg' : 'md'}>
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Icon className="bg-accent-soft echo-accent-fg">
                  <SlidersHorizontal size={18} />
                </Modal.Icon>
                <div className="min-w-0">
                  <Modal.Heading className="break-all font-mono text-base">{editing?.key}</Modal.Heading>
                  {editing?.updated_at && (
                    <p className="mt-0.5 text-[11px] text-muted">
                      {t('admin.settings.lastUpdated', { date: formatAdminDateTime(editing.updated_at) })}
                    </p>
                  )}
                </div>
                <Modal.CloseTrigger />
              </Modal.Header>

              <Modal.Body className="flex flex-col gap-4">
                {editing?.description && (
                  <p className="text-xs leading-relaxed text-muted">{editing.description}</p>
                )}

                {modalError && <AdminErrorBanner message={modalError} />}

                {editingIsNumber ? (
                  <TextField fullWidth>
                    <Label>{t('admin.settings.valueLabel')}</Label>
                    <InputGroup fullWidth variant="secondary">
                      <InputGroup.Input
                        type="number"
                        min={0}
                        step="any"
                        value={valueText}
                        onChange={(e) => { setValueText(e.target.value); setModalError(null); }}
                        className="font-mono tabular-nums"
                      />
                      {editingUnit && (
                        <InputGroup.Suffix>
                          <span className="text-xs font-medium text-muted">{editingUnit}</span>
                        </InputGroup.Suffix>
                      )}
                    </InputGroup>
                  </TextField>
                ) : editingIsStringArray ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted">
                        {t('admin.settings.itemsCount', { count: arrayItems.length })}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => {
                          if (rawJsonMode) {
                            try {
                              const parsed = JSON.parse(valueText);
                              if (isStringArray(parsed)) {
                                setArrayItems(parsed);
                                setRawJsonMode(false);
                                setModalError(null);
                              } else {
                                setModalError(t('admin.settings.invalidStringArray'));
                              }
                            } catch {
                              setModalError(t('admin.settings.invalidJson'));
                            }
                          } else {
                            setValueText(JSON.stringify(arrayItems, null, 2));
                            setRawJsonMode(true);
                          }
                        }}
                      >
                        {rawJsonMode ? t('admin.settings.visualEditor') : t('admin.settings.jsonEditor')}
                      </Button>
                    </div>

                    {rawJsonMode ? (
                      <TextField fullWidth>
                        <Label>JSON</Label>
                        <InputGroup fullWidth variant="secondary">
                          <InputGroup.TextArea
                            rows={8}
                            className="w-full font-mono text-xs"
                            value={valueText}
                            onChange={(e) => { setValueText(e.target.value); setModalError(null); }}
                          />
                        </InputGroup>
                      </TextField>
                    ) : (
                      <>
                        <div className="flex gap-2">
                          <TextField fullWidth aria-label={t('admin.settings.addItemPlaceholder')}>
                            <InputGroup fullWidth variant="secondary">
                              <InputGroup.Input
                                placeholder={t('admin.settings.addItemPlaceholder')}
                                value={newArrayItem}
                                onChange={(e) => setNewArrayItem(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    addArrayItem();
                                  }
                                }}
                                className="font-mono text-xs"
                              />
                            </InputGroup>
                          </TextField>
                          <Button variant="secondary" onPress={addArrayItem} className="shrink-0">
                            <Plus size={14} />
                            {t('admin.settings.addItem')}
                          </Button>
                        </div>

                        <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-separator bg-default/35 p-3">
                          {arrayItems.length === 0 ? (
                            <p className="text-xs text-muted">{t('admin.settings.emptyList')}</p>
                          ) : arrayItems.map((item) => (
                            <span
                              key={item}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-separator bg-surface px-2.5 py-1 font-mono text-xs text-foreground"
                            >
                              <span className="truncate">{item}</span>
                              <button
                                type="button"
                                onClick={() => removeArrayItem(item)}
                                aria-label={`${t('common.delete')} ${item}`}
                                className="shrink-0 rounded p-0.5 text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                              >
                                <X size={12} />
                              </button>
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ) : editingIsString ? (
                  <TextField fullWidth>
                    <Label>{t('admin.settings.valueLabel')}</Label>
                    <InputGroup fullWidth variant="secondary">
                      <InputGroup.Input
                        value={valueText}
                        onChange={(e) => { setValueText(e.target.value); setModalError(null); }}
                        className="font-mono text-xs"
                      />
                    </InputGroup>
                  </TextField>
                ) : (
                  <TextField fullWidth>
                    <Label>{t('admin.settings.jsonLabel')}</Label>
                    <InputGroup fullWidth variant="secondary">
                      <InputGroup.TextArea
                        rows={7}
                        className="w-full font-mono text-xs"
                        value={valueText}
                        onChange={(e) => { setValueText(e.target.value); setModalError(null); }}
                      />
                    </InputGroup>
                  </TextField>
                )}
              </Modal.Body>

              <Modal.Footer>
                <Button variant="ghost" onPress={() => setEditing(null)}>{t('common.cancel')}</Button>
                <Button isPending={busy} onPress={handleSave}>{t('common.save')}</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}
