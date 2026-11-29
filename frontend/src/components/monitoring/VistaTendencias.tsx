import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Spinner, Tooltip } from '@heroui/react';
import { AlertTriangle, RotateCcw, ZoomOut } from 'lucide-react';
import { Chart, type ChartOptions, type Plugin } from 'chart.js';
import zoomPlugin from 'chartjs-plugin-zoom';
import { useTranslation } from 'react-i18next';
import LineChart, { type LineChartHandle } from './LineChart';
import monitoreoServices from '@/services/monitoring/monitoring.service';
import { LabelWithTooltip, MonitoringCard } from './monitoreo.ui';
import { AdminErrorBanner } from '@/components/admin/AdminPrimitives';
import { useThemeStore } from '@/stores/themeStore';
import type { MonitoringSnapshot } from '@/types/monitoring';

type MetricKey =
  | 'heap_pct' | 'mem_sistema_pct' | 'cpu_proceso_pct'
  | 'latencia_db_ms' | 'qps' | 'requests_por_min' | 'error_rate_pct';

interface GapSpan {
  start: number;
  end: number;
  ms: number;
  label: string;
}

interface RestartMarker {
  index: number;
  label: string;
}

interface GapHighlightOptions {
  gaps?: GapSpan[];
  restarts?: RestartMarker[];
  isDark?: boolean;
}

const gapHighlightPlugin: Plugin<'line'> = {
  id: 'gapHighlight',
  beforeDatasetsDraw(chart, _args, opts: GapHighlightOptions) {
    const gaps = opts?.gaps ?? [];
    const restarts = opts?.restarts ?? [];
    const isDark = opts?.isDark ?? true;
    if (!gaps.length && !restarts.length) return;

    const { ctx, chartArea: { top, bottom } } = chart;
    const points = chart.getDatasetMeta(0)?.data;
    if (!points) return;

    ctx.save();

    // Outage gaps (amber shaded band)
    gaps.forEach(({ start, end, label }) => {
      const xPrev = points[start - 1]?.x;
      const xNext = points[end + 1]?.x;
      if (xPrev == null || xNext == null) return;

      const left = Math.min(xPrev, xNext);
      const width = Math.abs(xNext - xPrev);

      ctx.fillStyle = isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.12)';
      ctx.fillRect(left, top, width, bottom - top);

      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      [xPrev, xNext].forEach((xp) => {
        ctx.beginPath();
        ctx.moveTo(xp, top);
        ctx.lineTo(xp, bottom);
        ctx.stroke();
      });

      if (label) {
        ctx.setLineDash([]);
        ctx.fillStyle = isDark ? 'rgba(251, 191, 36, 0.95)' : 'rgba(180, 83, 9, 0.95)';
        ctx.font = '600 9px sans-serif';
        const cx = left + width / 2;
        if (width > 24) {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(label, cx, top + 3);
        } else {
          ctx.save();
          ctx.translate(cx, (top + bottom) / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      }
    });

    // Process restarts — skip overlapping text labels when markers are within 24px
    let lastLabeledX = -Infinity;
    const strokeColor = isDark ? 'rgba(167, 139, 250, 0.75)' : 'rgba(109, 40, 217, 0.7)';
    const textColor = isDark ? 'rgba(196, 181, 253, 0.95)' : 'rgba(109, 40, 217, 0.95)';

    restarts.forEach((ri) => {
      const index = typeof ri === 'number' ? ri : ri.index;
      const label = typeof ri === 'number' ? null : ri.label;
      const x = points[index]?.x;
      if (x == null) return;

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = textColor;
      ctx.beginPath();
      ctx.moveTo(x - 4, top);
      ctx.lineTo(x + 4, top);
      ctx.lineTo(x, top + 6);
      ctx.closePath();
      ctx.fill();

      if (label && Math.abs(x - lastLabeledX) >= 24) {
        lastLabeledX = x;
        ctx.save();
        ctx.fillStyle = textColor;
        ctx.font = '600 9px sans-serif';
        ctx.translate(x + 6, top + (bottom - top) * 0.28);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`⟲ ${label}`, 0, 0);
        ctx.restore();
      }
    });

    ctx.restore();
  },
};

Chart.register(gapHighlightPlugin, zoomPlugin);

const RANGES = [
  { key: '1h', label: '1h' },
  { key: '6h', label: '6h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
];

const CHART_HEIGHT = 224;
const EXPECTED_INTERVAL_MS = 5 * 60 * 1000;
const GAP_FACTOR = 3;
const GAP_MIN_MS = 15 * 60 * 1000;
const MAX_GAP_SLOTS = 14;

const METRIC_KEYS: MetricKey[] = [
  'heap_pct', 'mem_sistema_pct', 'cpu_proceso_pct',
  'latencia_db_ms', 'qps', 'requests_por_min', 'error_rate_pct',
];

interface MetricDef {
  key: MetricKey;
  labelKey: string;
  tooltipKey: string;
  colorDark: string;
  colorLight: string;
}

const METRIC_DEFS: MetricDef[] = [
  { key: 'heap_pct', labelKey: 'monitoring.trends.metrics.heap_pct', tooltipKey: 'monitoring.tooltips.heapPct', colorDark: '#38BDF8', colorLight: '#0074BD' },
  { key: 'mem_sistema_pct', labelKey: 'monitoring.trends.metrics.mem_sistema_pct', tooltipKey: 'monitoring.tooltips.memSistemaPct', colorDark: '#A78BFA', colorLight: '#7C3AED' },
  { key: 'cpu_proceso_pct', labelKey: 'monitoring.trends.metrics.cpu_proceso_pct', tooltipKey: 'monitoring.tooltips.cpuProcesoPct', colorDark: '#FBBF24', colorLight: '#D97706' },
  { key: 'latencia_db_ms', labelKey: 'monitoring.trends.metrics.latencia_db_ms', tooltipKey: 'monitoring.tooltips.latenciaDbMs', colorDark: '#4ADE80', colorLight: '#16A34A' },
  { key: 'qps', labelKey: 'monitoring.trends.metrics.qps', tooltipKey: 'monitoring.tooltips.qps', colorDark: '#FB7185', colorLight: '#E11D48' },
  { key: 'requests_por_min', labelKey: 'monitoring.trends.metrics.requests_por_min', tooltipKey: 'monitoring.tooltips.requestsPorMin', colorDark: '#22D3EE', colorLight: '#334155' },
  { key: 'error_rate_pct', labelKey: 'monitoring.trends.metrics.error_rate_pct', tooltipKey: 'monitoring.tooltips.errorRatePct', colorDark: '#F87171', colorLight: '#DC2626' },
];

interface ResolvedMetric {
  key: MetricKey;
  label: string;
  color: string;
  tooltip: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const fmtTime = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtDate = (d: Date): string => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
const fmtFull = (d: Date): string => `${fmtDate(d)} ${fmtTime(d)}`;

const formatDuration = (ms: number): string => {
  const totalMin = Math.round(ms / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

type SnapshotRow = Omit<MonitoringSnapshot, MetricKey> & Record<MetricKey, number> & {
  ts: Date;
  procesoInicio: number | null;
};

const toRow = (row: MonitoringSnapshot): SnapshotRow => {
  const ts = new Date(row.fecha_registro);
  const numeric = {} as Record<MetricKey, number>;
  METRIC_KEYS.forEach((k) => { numeric[k] = Number(row[k]); });
  const procesoInicio = row.proceso_inicio ? new Date(row.proceso_inicio).getTime() : null;
  return { ...row, ts, procesoInicio, ...numeric };
};

const emptyMetrics = (): Record<MetricKey, null> =>
  Object.fromEntries(METRIC_KEYS.map((k) => [k, null])) as Record<MetricKey, null>;

const detectRestart = (prev: SnapshotRow, row: SnapshotRow): boolean => {
  if (prev.procesoInicio != null && row.procesoInicio != null) {
    return prev.procesoInicio !== row.procesoInicio;
  }
  return Number.isFinite(prev.heap_pct) && Number.isFinite(row.heap_pct)
    && prev.heap_pct - row.heap_pct >= 40 && row.heap_pct <= 15;
};

type SeriesPoint = (SnapshotRow | Record<MetricKey, null>) & {
  gap?: boolean;
  axisLabel: string;
  fullLabel: string | null;
};

interface GapInfo {
  from: Date;
  to: Date;
  ms: number;
}

interface RestartInfo {
  at: Date;
  startedAt: Date | null;
}

const buildSeries = (rawRows: MonitoringSnapshot[]) => {
  const rows = rawRows.map(toRow).sort((a, b) => a.ts.getTime() - b.ts.getTime());
  const series: SeriesPoint[] = [];
  const gaps: GapInfo[] = [];
  const gapSpans: GapSpan[] = [];
  const restarts: RestartInfo[] = [];
  const restartIndices: number[] = [];
  let prevDay: string | null = null;

  rows.forEach((row, i) => {
    if (i > 0) {
      const prev = rows[i - 1];
      const delta = row.ts.getTime() - prev.ts.getTime();
      if (delta >= GAP_MIN_MS && delta > EXPECTED_INTERVAL_MS * GAP_FACTOR) {
        gaps.push({ from: prev.ts, to: row.ts, ms: delta });
        const missing = Math.round(delta / EXPECTED_INTERVAL_MS) - 1;
        const slots = Math.min(Math.max(missing, 1), MAX_GAP_SLOTS);
        const start = series.length;
        for (let s = 0; s < slots; s += 1) {
          series.push({ gap: true, axisLabel: '', fullLabel: null, ...emptyMetrics() });
        }
        gapSpans.push({ start, end: series.length - 1, ms: delta, label: formatDuration(delta) });
      }

      if (detectRestart(prev, row)) {
        restarts.push({
          at: row.ts,
          startedAt: row.procesoInicio ? new Date(row.procesoInicio) : null,
        });
        restartIndices.push(series.length);
      }
    }

    const day = row.ts.toDateString();
    const showDate = day !== prevDay;
    prevDay = day;

    series.push({
      ...row,
      axisLabel: showDate ? fmtFull(row.ts) : fmtTime(row.ts),
      fullLabel: fmtFull(row.ts),
    });
  });

  const restartMarkers = restarts.map((rs, i) => ({
    index: restartIndices[i],
    label: fmtTime(rs.startedAt ?? new Date(rs.at)),
  }));

  return { series, gaps, gapSpans, restarts, restartIndices, restartMarkers };
};

const buildChartJsData = (metric: ResolvedMetric, series: SeriesPoint[]) => ({
  labels: series.map((row) => row.axisLabel),
  datasets: [{
    label: metric.label,
    data: series.map((row) => row[metric.key]),
    borderColor: metric.color,
    backgroundColor: metric.color,
    tension: 0.3,
    fill: false,
    spanGaps: false,
    pointRadius: 2,
    pointHoverRadius: 5,
    borderWidth: 2,
  }],
});

const buildChartOptions = (
  metric: ResolvedMetric,
  fullLabels: (string | null)[],
  gapSpans: GapSpan[],
  restartMarkers: RestartMarker[],
  isDark: boolean,
) => {
  const tickColor = isDark ? '#94A3B8' : '#475569';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const titleColor = isDark ? '#CBD5E1' : '#334155';

  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      datalabels: { display: false },
      title: { display: false },
      gapHighlight: { gaps: gapSpans, restarts: restartMarkers, isDark },
      tooltip: {
        mode: 'index',
        intersect: false,
        callbacks: {
          title: (items: { dataIndex: number }[]) => fullLabels[items[0]?.dataIndex] ?? '',
        },
      },
      zoom: {
        // Ctrl + wheel zooms (never hijacks normal vertical page scroll); drag zooms; Shift + drag pans.
        pan: { enabled: true, mode: 'x', modifierKey: 'shift' },
        zoom: {
          wheel: { enabled: true, modifierKey: 'ctrl', speed: 0.1 },
          drag: {
            enabled: true,
            backgroundColor: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(0, 116, 189, 0.15)',
            borderColor: isDark ? 'rgba(56, 189, 248, 0.65)' : 'rgba(0, 116, 189, 0.6)',
            borderWidth: 1,
          },
          pinch: { enabled: true },
          mode: 'x',
        },
      },
    },
    scales: {
      x: {
        ticks: { color: tickColor, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
        grid: { display: false },
        border: { color: gridColor },
      },
      y: {
        beginAtZero: true,
        ticks: { color: tickColor, font: { size: 10 } },
        grid: { color: gridColor },
        border: { color: gridColor },
        title: { display: true, text: metric.label, color: titleColor, font: { size: 11 } },
      },
    },
  };
};

interface MetricChartProps {
  metric: ResolvedMetric;
  series: SeriesPoint[];
  fullLabels: (string | null)[];
  gapSpans: GapSpan[];
  restartMarkers: RestartMarker[];
  isDark: boolean;
  resetSignal: number;
}

const MetricChart = ({
  metric,
  series,
  fullLabels,
  gapSpans,
  restartMarkers,
  isDark,
  resetSignal,
}: MetricChartProps) => {
  const { t } = useTranslation();
  const chartRef = useRef<LineChartHandle | null>(null);
  const chartData = useMemo(() => buildChartJsData(metric, series), [metric, series]);
  const chartOptions = useMemo(
    () => buildChartOptions(metric, fullLabels, gapSpans, restartMarkers, isDark) as unknown as ChartOptions<'line'>,
    [metric, fullLabels, gapSpans, restartMarkers, isDark],
  );

  const resetZoom = () => chartRef.current?.resetZoom?.();

  useEffect(() => {
    if (resetSignal > 0) chartRef.current?.resetZoom?.();
  }, [resetSignal]);

  return (
    <MonitoringCard
      title={metric.label}
      tooltip={metric.tooltip}
      bodyClassName="p-3"
      action={(
        <Tooltip delay={0}>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={resetZoom}
            aria-label={t('monitoring.trends.resetZoom')}
          >
            <ZoomOut className="h-4 w-4 text-muted" />
          </Button>
          <Tooltip.Content placement="top">
            <p>{t('monitoring.trends.resetZoomHint')}</p>
          </Tooltip.Content>
        </Tooltip>
      )}
    >
      <div
        className="w-full min-w-0"
        style={{ height: CHART_HEIGHT }}
        onDoubleClick={resetZoom}
      >
        <LineChart ref={chartRef} data={chartData} options={chartOptions} height={CHART_HEIGHT} />
      </div>
    </MonitoringCard>
  );
};

interface VistaTendenciasProps {
  initialData?: MonitoringSnapshot[];
  isActive?: boolean;
}

const VistaTendencias = ({ initialData = [], isActive = true }: VistaTendenciasProps) => {
  const { t } = useTranslation();
  const themeMode = useThemeStore((s) => s.mode);
  const [range, setRange] = useState('24h');
  const [rows, setRows] = useState<MonitoringSnapshot[]>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedHost, setSelectedHost] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const isDark = useMemo(() => {
    if (themeMode === 'dark') return true;
    if (themeMode === 'light') return false;
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  }, [themeMode]);

  const unknownHost = t('monitoring.trends.unknownHost');
  const hostOf = useCallback((row: MonitoringSnapshot): string => row.host || unknownHost, [unknownHost]);

  const hosts = useMemo(() => [...new Set(rows.map(hostOf))], [rows, hostOf]);

  useEffect(() => {
    if (hosts.length === 0) return;
    if (selectedHost && hosts.includes(selectedHost)) return;
    const latest = rows.reduce<MonitoringSnapshot | null>(
      (acc, row) => (acc && new Date(acc.fecha_registro) >= new Date(row.fecha_registro) ? acc : row),
      null,
    );
    setSelectedHost(latest ? hostOf(latest) : hosts[0]);
  }, [hosts, rows, selectedHost, hostOf]);

  const filteredRows = useMemo(() => {
    if (hosts.length <= 1) return rows;
    return rows.filter((row) => hostOf(row) === selectedHost);
  }, [rows, hosts, selectedHost, hostOf]);

  const { series, gaps, gapSpans, restarts, restartMarkers } = useMemo(
    () => buildSeries(filteredRows),
    [filteredRows],
  );
  const fullLabels = useMemo(() => series.map((row) => row.fullLabel), [series]);

  const resolvedMetrics = useMemo<ResolvedMetric[]>(() => (
    METRIC_DEFS.map((m) => ({
      key: m.key,
      label: t(m.labelKey),
      color: isDark ? m.colorDark : m.colorLight,
      tooltip: t(m.tooltipKey),
    }))
  ), [t, isDark]);

  const fmtRelative = useCallback((d: Date): string => {
    const diff = Date.now() - d.getTime();
    if (diff < 0) return t('monitoring.trends.relativeScheduled');
    const min = Math.floor(diff / 60000);
    if (min < 1) return t('monitoring.trends.relativeJustNow');
    if (min < 60) return t('monitoring.trends.relativeMin', { count: min });
    const h = Math.floor(min / 60);
    if (h < 24) return t('monitoring.trends.relativeHours', { count: h });
    return t('monitoring.trends.relativeDays', { count: Math.floor(h / 24) });
  }, [t]);

  const loadHistory = useCallback(async (selectedRange: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await monitoreoServices.getHistory(selectedRange);
      setRows(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      setError(t('monitoring.trends.loadError'));
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!isActive) return;
    void loadHistory(range);
  }, [range, loadHistory, isActive]);

  if (!isActive) return null;

  return (
    <div className="space-y-4">
      {/* Range & controls bar */}
      <div className="echo-panel-solid echo-border flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <LabelWithTooltip
            label={t('monitoring.trends.rangeLabel')}
            tooltip={t('monitoring.trends.rangeTooltip')}
            className="mr-1 text-xs font-medium text-muted"
          />
          {RANGES.map((r) => (
            <Button
              key={r.key}
              size="sm"
              variant={range === r.key ? 'primary' : 'ghost'}
              onPress={() => setRange(r.key)}
            >
              {r.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {hosts.length === 1 && rows.length > 0 && (
            <span className="text-xs text-muted">
              Host: <span className="font-mono text-foreground">{hosts[0]}</span>
            </span>
          )}
          {series.length > 0 && (
            <Button size="sm" variant="secondary" onPress={() => setResetSignal((n) => n + 1)}>
              <ZoomOut className="h-3.5 w-3.5" />
              {t('monitoring.trends.resetAllZoom')}
            </Button>
          )}
        </div>
      </div>

      {hosts.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <LabelWithTooltip
            label={t('monitoring.trends.hostLabel')}
            tooltip={t('monitoring.trends.hostTooltip')}
            className="mr-1 text-xs font-medium text-muted"
          />
          {hosts.map((h) => (
            <Button
              key={h}
              size="sm"
              variant={selectedHost === h ? 'primary' : 'secondary'}
              onPress={() => setSelectedHost(h)}
              className="font-mono"
            >
              {h}
            </Button>
          ))}
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center gap-2 py-12">
          <Spinner />
          <p className="text-sm text-muted">{t('monitoring.trends.loadingHistory')}</p>
        </div>
      )}

      {error && !loading && (
        <AdminErrorBanner
          message={error}
          onRetry={() => loadHistory(range)}
          retryLabel={t('monitoring.retry')}
        />
      )}

      {!loading && !error && series.length === 0 && (
        <div className="echo-panel-solid echo-border rounded-2xl border p-8 text-center text-sm text-muted">
          {t('monitoring.trends.emptyHistory')}
        </div>
      )}

      {!loading && !error && (gaps.length > 0 || restarts.length > 0) && (
        <div className="rounded-2xl border border-warning/30 border-l-4 border-l-warning bg-warning-soft/50 p-4 space-y-3">
          {gaps.length > 0 && (
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-warning">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{t('monitoring.trends.gapsDetected', { count: gaps.length })}</span>
                <span className="font-normal text-muted">— {t('monitoring.trends.gapsDesc')}</span>
              </div>
              <ul className="space-y-0.5 pl-6 text-xs text-foreground">
                {gaps.map((gap, i) => (
                  <li key={`gap-${i}`}>
                    <span className="font-mono">{fmtFull(gap.from)}</span>
                    {' → '}
                    <span className="font-mono">{fmtFull(gap.to)}</span>
                    {' · '}
                    <span className="font-semibold text-warning">
                      {t('monitoring.trends.gapDuration', { duration: formatDuration(gap.ms) })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {restarts.length > 0 && (
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-accent">
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>{t('monitoring.trends.restartsDetected', { count: restarts.length })}</span>
                <span className="font-normal text-muted">— {t('monitoring.trends.restartsDesc')}</span>
              </div>
              <ul className="max-h-36 space-y-0.5 overflow-y-auto pl-6 text-xs text-foreground">
                {restarts.map((rs, i) => {
                  const d = rs.startedAt ?? new Date(rs.at);
                  return (
                    <li key={`rs-${i}`} className="flex flex-wrap items-center gap-2">
                      <span className="font-mono">{fmtFull(d)}</span>
                      <span className="text-muted">· {fmtRelative(d)}</span>
                      <span className="text-muted">
                        ({rs.startedAt ? t('monitoring.trends.restartDetectedStart') : t('monitoring.trends.restartEstimated')})
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {!loading && series.length > 0 && (
        <p className="text-xs text-muted">
          {t('monitoring.trends.zoomHint')}
        </p>
      )}

      {!loading && series.length > 0 && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {resolvedMetrics.map((metric) => (
            <MetricChart
              key={metric.key}
              metric={metric}
              series={series}
              fullLabels={fullLabels}
              gapSpans={gapSpans}
              restartMarkers={restartMarkers}
              isDark={isDark}
              resetSignal={resetSignal}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default VistaTendencias;
