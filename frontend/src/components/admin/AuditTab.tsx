import { useState, useEffect, useCallback, useMemo } from 'react';
import type { DateValue } from '@internationalized/date';
import {
  Button,
  Chip,
  DateField,
  DateRangePicker,
  InputGroup,
  Label,
  Modal,
  RangeCalendar,
  Spinner,
  Table,
  TextField,
  Tooltip,
  toast,
} from '@heroui/react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/endpoints';
import { formatAdminDateTime } from '@/lib/dates';
import type { AuditEntryResponse } from '@/types/admin';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminRefreshButton,
  AdminSelect,
  CopyButton,
  useDebouncedValue,
  type ChipColor,
  type TFunc,
} from './AdminPrimitives';

const SEVERITY_COLOR: Record<string, ChipColor> = {
  info: 'default',
  warning: 'warning',
  critical: 'danger',
};

const CATEGORY_COLOR: Record<string, ChipColor> = {
  auth: 'accent',
  admin: 'default',
  content: 'default',
  system: 'accent',
  security: 'warning',
};

function compactIp(ip: string | null | undefined): string {
  if (!ip) return '—';
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

function escapeCsvCell(value: unknown): string {
  const s = value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export default function AuditTab({ t }: { t: TFunc }) {
  const [entries, setEntries] = useState<AuditEntryResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('50');
  const [sortDescriptor, setSortDescriptor] = useState<{ column: string; direction: 'ascending' | 'descending' }>({
    column: 'created_at',
    direction: 'descending',
  });

  const [actionInput, setActionInput] = useState('');
  const [resourceInput, setResourceInput] = useState('');
  const debouncedAction = useDebouncedValue(actionInput, 300);
  const debouncedResource = useDebouncedValue(resourceInput, 300);

  const [category, setCategory] = useState('all');
  const [severity, setSeverity] = useState('all');
  const [successFilter, setSuccessFilter] = useState('all');
  const [dateRange, setDateRange] = useState<{ start: DateValue; end: DateValue } | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<AuditEntryResponse | null>(null);

  const fromDate = dateRange?.start?.toString() ?? '';
  const toDate = dateRange?.end?.toString() ?? '';

  const limit = parseInt(pageSize, 10);
  const offset = (page - 1) * limit;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const hasFilters = Boolean(
    actionInput.trim()
    || resourceInput.trim()
    || category !== 'all'
    || severity !== 'all'
    || successFilter !== 'all'
    || dateRange,
  );

  const clearFilters = () => {
    setActionInput('');
    setResourceInput('');
    setCategory('all');
    setSeverity('all');
    setSuccessFilter('all');
    setDateRange(null);
    setPage(1);
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedAction, debouncedResource]);

  const queryParams = useMemo(() => {
    const params: Record<string, string | number> = {
      limit,
      offset,
      sort_column: sortDescriptor.column,
      sort_dir: sortDescriptor.direction,
    };
    if (debouncedAction.trim()) params.action = debouncedAction.trim();
    if (debouncedResource.trim()) params.resource_type = debouncedResource.trim();
    if (category !== 'all') params.category = category;
    if (severity !== 'all') params.severity = severity;
    if (successFilter !== 'all') params.success = successFilter;
    if (fromDate) params.from = fromDate;
    if (toDate) params.to = `${toDate}T23:59:59Z`;
    return params;
  }, [
    limit,
    offset,
    sortDescriptor,
    debouncedAction,
    debouncedResource,
    category,
    severity,
    successFilter,
    fromDate,
    toDate,
  ]);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const res = await adminApi.getAuditLog(queryParams);
      setEntries(res.data.entries ?? []);
      setTotal(res.data.total ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [queryParams, t]);

  useEffect(() => {
    void load(!initialLoading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryParams]);

  const getActionLabel = useCallback((action: string) => {
    const key = `admin.audit.actions.${action.replace(/\./g, '_').replace(/-/g, '_')}`;
    const label = t(key);
    return label === key ? null : label;
  }, [t]);

  const exportCsv = () => {
    if (entries.length === 0) return;
    const headers = ['id', 'created_at', 'actor_display_name', 'actor_username', 'action', 'severity', 'category', 'resource_type', 'resource_id', 'ip_address', 'success', 'duration_ms', 'error_message'];
    const rows = entries.map((e) => [
      e.id,
      e.created_at,
      e.actor_display_name,
      e.actor_username,
      e.action,
      e.severity,
      e.category,
      e.resource_type,
      e.resource_id,
      e.ip_address,
      e.success,
      e.duration_ms,
      e.error_message,
    ].map(escapeCsvCell).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `echochat-audit-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('admin.audit.exportedCsv'));
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Structured Filter Panel */}
      <div className="echo-panel-solid echo-border flex flex-col gap-3 rounded-2xl border p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TextField fullWidth>
            <Label>{t('admin.audit.colAction')}</Label>
            <InputGroup fullWidth variant="secondary">
              <InputGroup.Prefix><Search size={14} className="text-muted" /></InputGroup.Prefix>
              <InputGroup.Input
                placeholder={t('admin.audit.filterAction')}
                value={actionInput}
                onChange={(e) => setActionInput(e.target.value)}
              />
              {actionInput && (
                <InputGroup.Suffix>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t('admin.common.clearFilters')}
                    className="h-6 w-6 min-w-0"
                    onPress={() => setActionInput('')}
                  >
                    <X size={13} />
                  </Button>
                </InputGroup.Suffix>
              )}
            </InputGroup>
          </TextField>

          <TextField fullWidth>
            <Label>{t('admin.audit.colResource')}</Label>
            <InputGroup fullWidth variant="secondary">
              <InputGroup.Input
                placeholder={t('admin.audit.filterResource')}
                value={resourceInput}
                onChange={(e) => setResourceInput(e.target.value)}
              />
              {resourceInput && (
                <InputGroup.Suffix>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t('admin.common.clearFilters')}
                    className="h-6 w-6 min-w-0"
                    onPress={() => setResourceInput('')}
                  >
                    <X size={13} />
                  </Button>
                </InputGroup.Suffix>
              )}
            </InputGroup>
          </TextField>

          <AdminSelect
            fullWidth
            label={t('admin.audit.colCategory')}
            ariaLabel={t('admin.audit.filterCategory')}
            value={category}
            onChange={(v) => { setCategory(v); setPage(1); }}
            items={[
              { id: 'all', label: t('admin.audit.allCategories') },
              { id: 'auth', label: t('admin.audit.categories.auth') },
              { id: 'admin', label: t('admin.audit.categories.admin') },
              { id: 'content', label: t('admin.audit.categories.content') },
              { id: 'system', label: t('admin.audit.categories.system') },
              { id: 'security', label: t('admin.audit.categories.security') },
            ]}
          />

          <AdminSelect
            fullWidth
            label={t('admin.audit.colSeverity')}
            ariaLabel={t('admin.audit.filterSeverity')}
            value={severity}
            onChange={(v) => { setSeverity(v); setPage(1); }}
            items={[
              { id: 'all', label: t('admin.audit.allSeverities') },
              { id: 'info', label: t('admin.audit.severities.info') },
              { id: 'warning', label: t('admin.audit.severities.warning') },
              { id: 'critical', label: t('admin.audit.severities.critical') },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AdminSelect
            fullWidth
            label={t('admin.audit.colResult')}
            ariaLabel={t('admin.audit.allResults')}
            value={successFilter}
            onChange={(v) => { setSuccessFilter(v); setPage(1); }}
            items={[
              { id: 'all', label: t('admin.audit.allResults') },
              { id: 'true', label: t('admin.audit.success') },
              { id: 'false', label: t('admin.audit.failed') },
            ]}
          />

          <div className="sm:col-span-2 lg:col-span-2">
            <DateRangePicker
              value={dateRange}
              onChange={(range) => { setDateRange(range); setPage(1); }}
              granularity="day"
              className="w-full"
            >
              <Label>{t('admin.audit.dateRange')}</Label>
              <DateField.Group fullWidth variant="secondary">
                <DateField.Input slot="start">
                  {(segment) => <DateField.Segment segment={segment} />}
                </DateField.Input>
                <DateRangePicker.RangeSeparator />
                <DateField.Input slot="end">
                  {(segment) => <DateField.Segment segment={segment} />}
                </DateField.Input>
                <DateField.Suffix>
                  {dateRange && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label={t('admin.common.clearFilters')}
                      className="h-6 w-6 min-w-0"
                      onPress={() => { setDateRange(null); setPage(1); }}
                    >
                      <X size={13} />
                    </Button>
                  )}
                  <DateRangePicker.Trigger>
                    <DateRangePicker.TriggerIndicator />
                  </DateRangePicker.Trigger>
                </DateField.Suffix>
              </DateField.Group>
              <DateRangePicker.Popover>
                <RangeCalendar aria-label={t('admin.audit.dateRange')}>
                  <RangeCalendar.Header>
                    <RangeCalendar.YearPickerTrigger>
                      <RangeCalendar.YearPickerTriggerHeading />
                      <RangeCalendar.YearPickerTriggerIndicator />
                    </RangeCalendar.YearPickerTrigger>
                    <RangeCalendar.NavButton slot="previous" />
                    <RangeCalendar.NavButton slot="next" />
                  </RangeCalendar.Header>
                  <RangeCalendar.Grid>
                    <RangeCalendar.GridHeader>
                      {(day) => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
                    </RangeCalendar.GridHeader>
                    <RangeCalendar.GridBody>
                      {(date) => <RangeCalendar.Cell date={date} />}
                    </RangeCalendar.GridBody>
                  </RangeCalendar.Grid>
                  <RangeCalendar.YearPickerGrid>
                    <RangeCalendar.YearPickerGridBody>
                      {({ year }) => <RangeCalendar.YearPickerCell year={year} />}
                    </RangeCalendar.YearPickerGridBody>
                  </RangeCalendar.YearPickerGrid>
                </RangeCalendar>
              </DateRangePicker.Popover>
            </DateRangePicker>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {hasFilters && (
              <Button size="sm" variant="ghost" onPress={clearFilters}>
                <X size={14} />
                {t('admin.common.clearFilters')}
              </Button>
            )}
            <Tooltip delay={0}>
              <Button
                size="sm"
                variant="secondary"
                isDisabled={entries.length === 0}
                onPress={exportCsv}
              >
                <Download size={14} />
                <span className="hidden sm:inline">{t('admin.audit.exportCsv')}</span>
              </Button>
              <Tooltip.Content><p>{t('admin.audit.exportCsv')}</p></Tooltip.Content>
            </Tooltip>
            <AdminRefreshButton
              onPress={() => load(true)}
              loading={refreshing}
              label={t('admin.common.refresh')}
            />
          </div>
        </div>
      </div>

      {/* Toolbar: total + click hint + rows per page */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium tabular-nums text-foreground">
            {total.toLocaleString()} {t('admin.audit.totalResults')}
          </span>
          <span className="text-xs text-muted">{t('admin.audit.rowClickHint')}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted sm:inline">{t('admin.audit.rowsPerPage')}</span>
          <AdminSelect
            ariaLabel={t('admin.audit.rowsPerPage')}
            className="min-w-[82px]"
            value={pageSize}
            onChange={(v) => { setPageSize(String(v)); setPage(1); }}
            items={[
              { id: '25', label: '25' },
              { id: '50', label: '50' },
              { id: '100', label: '100' },
            ]}
          />
        </div>
      </div>

      {error && (
        <AdminErrorBanner
          message={error}
          onRetry={() => load(true)}
          retryLabel={t('admin.common.retry')}
        />
      )}

      {initialLoading ? (
        <div className="flex justify-center py-12"><Spinner size="lg" /></div>
      ) : entries.length === 0 ? (
        <AdminEmptyState
          icon={ScrollText}
          title={t('admin.audit.emptyTitle')}
          description={hasFilters ? t('admin.audit.emptyFilteredDesc') : t('admin.audit.emptyDesc')}
          action={hasFilters ? (
            <Button size="sm" variant="secondary" onPress={clearFilters}>
              {t('admin.common.clearFilters')}
            </Button>
          ) : undefined}
        />
      ) : (
        <>
          <div className={`transition-opacity ${refreshing ? 'opacity-60' : 'opacity-100'}`}>
            <Table>
              <Table.ScrollContainer className="max-h-[60vh] overflow-auto">
                <Table.Content
                  aria-label={t('admin.sections.audit')}
                  className="w-full [&_td]:px-2.5 [&_th]:px-2.5"
                  sortDescriptor={sortDescriptor}
                  onSortChange={(descriptor) => {
                    setSortDescriptor({ column: String(descriptor.column), direction: descriptor.direction });
                    setPage(1);
                  }}
                  onRowAction={(key) => {
                    const found = entries.find((e) => String(e.id) === String(key));
                    if (found) setSelectedEntry(found);
                  }}
                >
                  <Table.Header className="sticky top-0 z-10">
                    <Table.Column id="created_at" isRowHeader allowsSorting>{t('admin.audit.colTime')}</Table.Column>
                    <Table.Column id="actor" allowsSorting>{t('admin.audit.colActor')}</Table.Column>
                    <Table.Column id="action" allowsSorting>{t('admin.audit.colAction')}</Table.Column>
                    <Table.Column id="severity" allowsSorting>{t('admin.audit.colSeverity')}</Table.Column>
                    <Table.Column id="category" allowsSorting className="hidden 2xl:table-cell">{t('admin.audit.colCategory')}</Table.Column>
                    <Table.Column id="resource">{t('admin.audit.colResource')}</Table.Column>
                    <Table.Column id="ip">{t('admin.audit.colIp')}</Table.Column>
                    <Table.Column id="success" allowsSorting className="text-end">{t('admin.audit.colResult')}</Table.Column>
                  </Table.Header>
                  <Table.Body>
                    {entries.map((e) => {
                      const isSelected = selectedEntry && String(selectedEntry.id) === String(e.id);
                      const localizedAction = getActionLabel(e.action);
                      return (
                        <Table.Row
                          key={String(e.id)}
                          id={String(e.id)}
                          className={`cursor-pointer transition-colors hover:bg-default/40 ${isSelected ? 'bg-accent-soft/35' : ''}`}
                        >
                          <Table.Cell className="whitespace-nowrap font-mono text-[11px] tabular-nums text-muted">
                            {formatAdminDateTime(e.created_at)}
                          </Table.Cell>
                          <Table.Cell className="max-w-[115px] text-xs text-foreground">
                            <span className="block truncate" title={e.actor_display_name || e.actor_username || ''}>
                              {e.actor_display_name || e.actor_username || '—'}
                            </span>
                          </Table.Cell>
                          <Table.Cell className="max-w-[180px]">
                            {localizedAction ? (
                              <div className="min-w-0">
                                <span className="block truncate text-xs font-medium text-foreground">{localizedAction}</span>
                                <span className="block truncate font-mono text-[10px] text-muted">{e.action}</span>
                              </div>
                            ) : (
                              <span className="block truncate font-mono text-xs text-foreground">{e.action}</span>
                            )}
                          </Table.Cell>
                          <Table.Cell>
                            <Chip size="sm" variant="soft" color={SEVERITY_COLOR[e.severity] || 'default'}>
                              {t(`admin.audit.severities.${e.severity}`, e.severity || 'info')}
                            </Chip>
                          </Table.Cell>
                          <Table.Cell className="hidden 2xl:table-cell">
                            <Chip size="sm" variant="soft" color={CATEGORY_COLOR[e.category] || 'default'}>
                              {t(`admin.audit.categories.${e.category}`, e.category || '—')}
                            </Chip>
                          </Table.Cell>
                          <Table.Cell className="max-w-[125px] text-xs text-muted">
                            <span className="block truncate" title={e.resource_id ? `${e.resource_type} / ${e.resource_id}` : e.resource_type || ''}>
                              {e.resource_type || '—'}
                              {e.resource_id ? ` · ${e.resource_id.slice(0, 8)}…` : ''}
                            </span>
                          </Table.Cell>
                          <Table.Cell className="whitespace-nowrap font-mono text-[11px] text-muted">
                            <span title={e.ip_address || ''}>{compactIp(e.ip_address)}</span>
                          </Table.Cell>
                          <Table.Cell className="text-end">
                            <Chip size="sm" variant="soft" color={e.success ? 'success' : 'danger'}>
                              {e.success ? t('admin.audit.success') : t('admin.audit.failed')}
                            </Chip>
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Content>
              </Table.ScrollContainer>
            </Table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                isIconOnly
                aria-label={t('admin.common.prevPage')}
                isDisabled={page <= 1}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
              </Button>
              <span className="px-2 text-sm tabular-nums text-muted">
                {page} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                isIconOnly
                aria-label={t('admin.common.nextPage')}
                isDisabled={page >= totalPages}
                onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight size={16} />
              </Button>
            </div>
          )}
        </>
      )}

      {/* Event Detail Modal (always visible, never buried below 50 rows) */}
      <Modal isOpen={!!selectedEntry} onOpenChange={(o) => { if (!o) setSelectedEntry(null); }}>
        <Modal.Backdrop variant="blur">
          <Modal.Container placement="center" size="lg" scroll="inside">
            <Modal.Dialog className="sm:max-w-2xl">
              <Modal.Header>
                <Modal.Icon className="bg-accent-soft echo-accent-fg">
                  <ScrollText size={18} />
                </Modal.Icon>
                <div className="min-w-0 flex-1">
                  <Modal.Heading className="text-base">
                    {selectedEntry ? (getActionLabel(selectedEntry.action) || selectedEntry.action) : t('admin.audit.detailTitle')}
                  </Modal.Heading>
                  {selectedEntry && (
                    <p className="mt-0.5 font-mono text-xs text-muted">{selectedEntry.action}</p>
                  )}
                </div>
                <Modal.CloseTrigger className="z-10" />
              </Modal.Header>

              {selectedEntry && (
                <Modal.Body className="flex flex-col gap-4 text-sm">
                  {/* Status badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip size="sm" variant="soft" color={selectedEntry.success ? 'success' : 'danger'}>
                      {selectedEntry.success ? t('admin.audit.success') : t('admin.audit.failed')}
                    </Chip>
                    <Chip size="sm" variant="soft" color={SEVERITY_COLOR[selectedEntry.severity] || 'default'}>
                      {t(`admin.audit.severities.${selectedEntry.severity}`, selectedEntry.severity || 'info')}
                    </Chip>
                    <Chip size="sm" variant="soft" color={CATEGORY_COLOR[selectedEntry.category] || 'default'}>
                      {t(`admin.audit.categories.${selectedEntry.category}`, selectedEntry.category || '—')}
                    </Chip>
                    <span className="ml-auto font-mono text-xs tabular-nums text-muted">
                      {formatAdminDateTime(selectedEntry.created_at)}
                    </span>
                  </div>

                  {selectedEntry.error_message && (
                    <AdminErrorBanner message={selectedEntry.error_message} />
                  )}

                  {/* Metadata grid */}
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-separator bg-default/40 p-4 sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.audit.detail.id')}</dt>
                      <dd className="mt-0.5 flex items-center gap-1 font-mono text-xs text-foreground">
                        <span className="truncate">{selectedEntry.id}</span>
                        <CopyButton value={String(selectedEntry.id)} label={t('admin.common.copy')} copiedLabel={t('admin.common.copied')} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.audit.colActor')}</dt>
                      <dd className="mt-0.5 text-xs text-foreground">
                        {selectedEntry.actor_display_name || '—'}
                        {selectedEntry.actor_username && (
                          <span className="ml-1 font-mono text-muted">@{selectedEntry.actor_username}</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.audit.colResource')}</dt>
                      <dd className="mt-0.5 flex items-center gap-1 font-mono text-xs text-foreground">
                        <span className="truncate">
                          {selectedEntry.resource_type || '—'}
                          {selectedEntry.resource_id ? ` / ${selectedEntry.resource_id}` : ''}
                        </span>
                        {selectedEntry.resource_id && (
                          <CopyButton value={selectedEntry.resource_id} label={t('admin.common.copy')} copiedLabel={t('admin.common.copied')} />
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.audit.colIp')}</dt>
                      <dd className="mt-0.5 flex items-center gap-1 font-mono text-xs text-foreground">
                        <span className="truncate">{selectedEntry.ip_address || '—'}</span>
                        {selectedEntry.ip_address && (
                          <CopyButton value={selectedEntry.ip_address} label={t('admin.common.copy')} copiedLabel={t('admin.common.copied')} />
                        )}
                      </dd>
                    </div>
                    {selectedEntry.duration_ms != null && (
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.audit.detail.duration')}</dt>
                        <dd className="mt-0.5 font-mono text-xs tabular-nums text-foreground">{selectedEntry.duration_ms} ms</dd>
                      </div>
                    )}
                    {selectedEntry.session_id && (
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.audit.detail.session')}</dt>
                        <dd className="mt-0.5 truncate font-mono text-xs text-foreground" title={selectedEntry.session_id}>
                          {selectedEntry.session_id}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {selectedEntry.metadata && Object.keys(selectedEntry.metadata).length > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                          {t('admin.audit.detail.metadata')}
                        </p>
                        <CopyButton
                          value={JSON.stringify(selectedEntry.metadata, null, 2)}
                          label={t('admin.common.copy')}
                          copiedLabel={t('admin.common.copied')}
                        />
                      </div>
                      <pre className="max-h-40 overflow-auto rounded-xl border border-separator bg-default/40 p-3 font-mono text-xs text-foreground">
                        {JSON.stringify(selectedEntry.metadata, null, 2)}
                      </pre>
                    </div>
                  )}

                  {Boolean(selectedEntry.data_before || selectedEntry.data_after) && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                            {t('admin.audit.detail.before')}
                          </p>
                          {selectedEntry.data_before != null && (
                            <CopyButton
                              value={JSON.stringify(selectedEntry.data_before, null, 2)}
                              label={t('admin.common.copy')}
                              copiedLabel={t('admin.common.copied')}
                            />
                          )}
                        </div>
                        <pre className="max-h-48 overflow-auto rounded-xl border border-separator bg-default/40 p-3 font-mono text-xs text-foreground">
                          {selectedEntry.data_before ? JSON.stringify(selectedEntry.data_before, null, 2) : '—'}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                            {t('admin.audit.detail.after')}
                          </p>
                          {selectedEntry.data_after != null && (
                            <CopyButton
                              value={JSON.stringify(selectedEntry.data_after, null, 2)}
                              label={t('admin.common.copy')}
                              copiedLabel={t('admin.common.copied')}
                            />
                          )}
                        </div>
                        <pre className="max-h-48 overflow-auto rounded-xl border border-separator bg-default/40 p-3 font-mono text-xs text-foreground">
                          {selectedEntry.data_after ? JSON.stringify(selectedEntry.data_after, null, 2) : '—'}
                        </pre>
                      </div>
                    </div>
                  )}
                </Modal.Body>
              )}

              <Modal.Footer>
                <Button variant="secondary" onPress={() => setSelectedEntry(null)}>{t('common.close')}</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}
