import { useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { Activity, AlertTriangle, Gauge, ShieldAlert, Timer, Zap } from 'lucide-react';
import { Chip, ListBox, Popover, Select, Table } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import {
  sortItems,
  STATUS_BG_CLASSES,
  STATUS_TEXT_CLASSES,
  type SortDescriptor,
} from './monitoreo.helpers';
import { LabelWithTooltip, HttpRouteLabel, TableColumnHeader, MonitoringCard } from './monitoreo.ui';
import { CopyButton } from '@/components/admin/AdminPrimitives';
import type { DashboardData, RouteStat, HttpError5xx } from '@/types/monitoring';

type IconType = ComponentType<{ className?: string }>;

const BAR_BG: Record<string, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  accent: 'bg-accent',
  default: 'bg-muted',
};

const latencyColor = (ms: number | null | undefined): string => {
  if (ms == null) return 'default';
  if (ms < 300) return 'success';
  if (ms < 1000) return 'warning';
  return 'danger';
};

const errorRateColor = (pct: number | null | undefined): string => {
  if (pct == null) return 'default';
  if (pct < 1) return 'success';
  if (pct < 5) return 'warning';
  return 'danger';
};

interface KpiCardProps {
  icon: IconType;
  label: ReactNode;
  tooltip?: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  accent?: string;
  colorValue?: boolean;
  footer?: ReactNode;
}

function KpiCard({
  icon,
  label,
  tooltip,
  value,
  unit,
  accent = 'accent',
  colorValue = false,
  footer,
}: KpiCardProps) {
  const IconEl = icon;
  const bg = STATUS_BG_CLASSES[accent] || STATUS_BG_CLASSES.accent;
  const fg = STATUS_TEXT_CLASSES[accent] || STATUS_TEXT_CLASSES.accent;

  return (
    <div className="echo-panel-solid echo-border flex flex-col gap-2 rounded-2xl border p-4">
      <div className="flex items-start justify-between gap-2">
        <LabelWithTooltip label={label} tooltip={tooltip} className="text-xs font-medium text-muted" />
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${bg}`}>
          <IconEl className={`h-4 w-4 ${fg}`} />
        </div>
      </div>
      <div className="flex items-baseline gap-1">
        <span className={`text-2xl font-bold tabular-nums ${colorValue ? fg : 'text-foreground'}`}>
          {value}
        </span>
        {unit && <span className="text-sm font-medium text-muted">{unit}</span>}
      </div>
      {footer && <div className="text-xs text-muted">{footer}</div>}
    </div>
  );
}

interface LatencyBarProps {
  label: ReactNode;
  caption: string;
  value: number | null | undefined;
  tooltip?: ReactNode;
  max: number;
}

function LatencyBar({ label, caption, value, tooltip, max }: LatencyBarProps) {
  const color = latencyColor(value);
  const pct = max > 0 ? Math.min(100, ((value ?? 0) / max) * 100) : 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <LabelWithTooltip label={label} tooltip={tooltip} className="text-xs font-semibold uppercase tracking-wide text-foreground" />
          <span className="text-[11px] text-muted">{caption}</span>
        </div>
        <span className={`text-lg font-bold tabular-nums ${STATUS_TEXT_CLASSES[color]}`}>
          {value ?? '—'}
          {value != null && <span className="ml-0.5 text-xs font-normal text-muted">ms</span>}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-default">
        <div
          className={`h-full rounded-full transition-all ${BAR_BG[color]}`}
          style={{ width: `${Math.max(pct, (value ?? 0) > 0 ? 2 : 0)}%` }}
        />
      </div>
    </div>
  );
}

interface RouteRow {
  id: number;
  route: string;
  count: number;
  avgMs: number;
  p95Ms: number;
}

interface ErrorRow {
  id: number;
  route: string;
  statusCode: number;
  message: string | null;
  timestampLabel: string;
}

const VistaHttp = ({ dashboard }: { dashboard?: DashboardData | null }) => {
  const { t, i18n } = useTranslation();
  const http = dashboard?.http;
  const [routeLimit, setRouteLimit] = useState('10');
  const [routeSort, setRouteSort] = useState<SortDescriptor>({
    column: 'p95Ms',
    direction: 'descending',
  });

  const allRoutes: RouteStat[] = http?.routes || http?.topRoutes || [];

  const routeRows = useMemo(() => {
    const mapped: RouteRow[] = allRoutes.map((r, id) => ({
      id,
      route: r.route,
      count: r.count ?? 0,
      avgMs: r.avgMs ?? 0,
      p95Ms: r.p95Ms ?? 0,
    }));
    const sorted = sortItems<RouteRow>(
      mapped,
      routeSort,
      (item, col) => item[col as keyof RouteRow],
      i18n.language,
    );
    return routeLimit === 'all' ? sorted : sorted.slice(0, 10);
  }, [allRoutes, routeLimit, routeSort, i18n.language]);

  const errorRows = useMemo<ErrorRow[]>(() => (
    (http?.recentErrors5xx || []).map((err: HttpError5xx, id: number) => ({
      id,
      route: err.route,
      statusCode: err.statusCode ?? 0,
      message: err.message || null,
      timestampLabel: err.timestamp ? new Date(err.timestamp).toLocaleTimeString() : '—',
    }))
  ), [http?.recentErrors5xx]);

  const latencyMax = Math.max(http?.latency?.p99 ?? 0, 1);
  const errorAccent = errorRateColor(http?.errorRatePct);
  const has5xx = (http?.error5xx ?? 0) > 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          icon={Activity}
          label={t('monitoring.http.totalRequests')}
          tooltip={t('monitoring.tooltips.totalRequests')}
          accent="accent"
          value={http?.totalRequests?.toLocaleString() ?? 0}
          footer={t('monitoring.http.sinceStart')}
        />
        <KpiCard
          icon={Gauge}
          label={t('monitoring.http.reqPerMin')}
          tooltip={t('monitoring.tooltips.reqPorMin')}
          accent="accent"
          value={http?.requestsPerMinute ?? 0}
          footer={t('monitoring.http.window60s')}
        />
        <KpiCard
          icon={AlertTriangle}
          label={t('monitoring.http.errorRate')}
          tooltip={t('monitoring.tooltips.errorRate')}
          accent={errorAccent}
          colorValue
          value={(http?.errorRatePct ?? 0).toFixed(2)}
          unit="%"
          footer={`4xx: ${http?.error4xx ?? 0} · 5xx: ${http?.error5xx ?? 0}`}
        />
        <KpiCard
          icon={ShieldAlert}
          label={t('monitoring.http.errors5xx')}
          tooltip={t('monitoring.tooltips.errores5xx')}
          accent={has5xx ? 'danger' : 'success'}
          colorValue
          value={http?.error5xx ?? 0}
          footer={has5xx ? t('monitoring.http.needsAttention') : t('monitoring.http.noInternalErrors')}
        />
      </div>

      <MonitoringCard
        title={t('monitoring.http.latencyTitle')}
        icon={Timer}
        tooltip={t('monitoring.tooltips.latenciaHttp')}
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <LatencyBar label="p50" caption={t('monitoring.http.p50Caption')} value={http?.latency?.p50} tooltip={t('monitoring.tooltips.p50')} max={latencyMax} />
          <LatencyBar label="p95" caption={t('monitoring.http.p95Caption')} value={http?.latency?.p95} tooltip={t('monitoring.tooltips.p95')} max={latencyMax} />
          <LatencyBar label="p99" caption={t('monitoring.http.p99Caption')} value={http?.latency?.p99} tooltip={t('monitoring.tooltips.p99')} max={latencyMax} />
        </div>
      </MonitoringCard>

      <MonitoringCard
        title={t('monitoring.http.slowestRoutes')}
        icon={Zap}
        iconBgClass="bg-warning-soft"
        iconTextClass="text-warning"
        tooltip={t('monitoring.tooltips.rutasLentas')}
        bodyClassName="p-0"
        action={(
          <Select
            variant="secondary"
            value={routeLimit}
            onChange={(v) => { if (v != null) setRouteLimit(String(v)); }}
            className="w-28"
            aria-label={t('monitoring.http.routeLimitAria')}
          >
            <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="10" textValue={t('monitoring.http.top10')}>
                  {t('monitoring.http.top10')}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item id="all" textValue={t('monitoring.http.all')}>
                  {t('monitoring.http.all')}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
        )}
      >
        {routeRows.length > 0 ? (
          <Table>
            <Table.ScrollContainer className="max-h-[460px] overflow-auto">
              <Table.Content
                aria-label={t('monitoring.http.slowestRoutes')}
                className="min-w-[520px]"
                sortDescriptor={routeSort}
                onSortChange={(d) => setRouteSort({ column: String(d.column), direction: d.direction })}
              >
                <Table.Header className="sticky top-0 z-10">
                  <Table.Column id="route" isRowHeader allowsSorting>
                    <TableColumnHeader label={t('monitoring.http.colRoute')} tooltip={t('monitoring.tooltips.rutasLentas')} />
                  </Table.Column>
                  <Table.Column id="count" allowsSorting className="text-end">
                    <TableColumnHeader label={t('monitoring.http.colSamples')} tooltip={t('monitoring.tooltips.muestras')} />
                  </Table.Column>
                  <Table.Column id="avgMs" allowsSorting className="text-end">
                    <TableColumnHeader label={t('monitoring.http.colAvg')} tooltip={t('monitoring.tooltips.avg')} />
                  </Table.Column>
                  <Table.Column id="p95Ms" allowsSorting className="text-end">
                    <TableColumnHeader label="p95" tooltip={t('monitoring.tooltips.p95')} />
                  </Table.Column>
                </Table.Header>
                <Table.Body>
                  {routeRows.map((item) => (
                    <Table.Row key={item.id} id={String(item.id)}>
                      <Table.Cell><HttpRouteLabel route={item.route} /></Table.Cell>
                      <Table.Cell className="text-right tabular-nums text-muted">{item.count}</Table.Cell>
                      <Table.Cell className="text-right tabular-nums text-foreground">{item.avgMs} ms</Table.Cell>
                      <Table.Cell className={`text-right font-semibold tabular-nums ${STATUS_TEXT_CLASSES[latencyColor(item.p95Ms)]}`}>
                        {item.p95Ms} ms
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        ) : (
          <div className="p-8 text-center text-sm text-muted">{t('monitoring.http.noRoutes')}</div>
        )}
      </MonitoringCard>

      <MonitoringCard
        title={t('monitoring.http.recent5xxTitle')}
        icon={AlertTriangle}
        iconBgClass={errorRows.length ? 'bg-danger-soft' : 'bg-default'}
        iconTextClass={errorRows.length ? 'text-danger' : 'text-muted'}
        tooltip={t('monitoring.tooltips.errores5xx')}
        bodyClassName="p-0"
      >
        {errorRows.length > 0 ? (
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label={t('monitoring.http.recent5xxTitle')} className="min-w-[560px]">
                <Table.Header>
                  <Table.Column isRowHeader>{t('monitoring.http.colRoute')}</Table.Column>
                  <Table.Column>{t('monitoring.http.colDetail')}</Table.Column>
                  <Table.Column className="text-center">{t('monitoring.http.colCode')}</Table.Column>
                  <Table.Column className="text-end">{t('monitoring.http.colTime')}</Table.Column>
                </Table.Header>
                <Table.Body>
                  {errorRows.map((item) => {
                    const detailText = item.message || `HTTP ${item.statusCode}`;
                    return (
                      <Table.Row key={item.id} id={String(item.id)}>
                        <Table.Cell><HttpRouteLabel route={item.route} /></Table.Cell>
                        <Table.Cell className="max-w-[260px]">
                          <Popover>
                            <Popover.Trigger>
                              <button
                                type="button"
                                className="block max-w-full cursor-pointer truncate text-left text-xs text-muted underline-offset-2 hover:text-foreground hover:underline"
                              >
                                {detailText}
                              </button>
                            </Popover.Trigger>
                            <Popover.Content placement="top" className="max-w-sm p-0">
                              <Popover.Dialog className="flex items-start justify-between gap-2 p-3 text-xs">
                                <p className="break-words font-mono text-foreground">{detailText}</p>
                                <CopyButton
                                  value={detailText}
                                  label={t('admin.common.copy')}
                                  copiedLabel={t('admin.common.copied')}
                                />
                              </Popover.Dialog>
                            </Popover.Content>
                          </Popover>
                        </Table.Cell>
                        <Table.Cell className="text-center">
                          <Chip size="sm" color="danger" variant="soft">{item.statusCode}</Chip>
                        </Table.Cell>
                        <Table.Cell className="text-right font-mono text-xs tabular-nums text-muted">
                          {item.timestampLabel}
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        ) : (
          <div className="p-8 text-center text-sm text-muted">{t('monitoring.http.no5xx')}</div>
        )}
      </MonitoringCard>
    </div>
  );
};

export default VistaHttp;
