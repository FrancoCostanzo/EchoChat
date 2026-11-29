import { useMemo, useState, type ComponentType } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  Hand,
  Package,
  Power,
  Radio,
  Timer,
  Users,
  Wifi,
  XCircle,
} from 'lucide-react';
import { Chip, Table } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { LabelWithTooltip, MonitoringCard, StatBlock, TableColumnHeader } from './monitoreo.ui';
import { sortItems, type SortDescriptor } from './monitoreo.helpers';
import type { DashboardData } from '@/types/monitoring';

type ChipColor = 'default' | 'accent' | 'success' | 'warning' | 'danger';
type IconType = ComponentType<{ className?: string }>;

const RESULTADO_ORDEN: Record<string, number> = { success: 1, error: 2, pendiente: 3 };
const RESULTADO_ICON: Record<string, IconType> = { success: CheckCircle2, error: XCircle, pendiente: Clock };

const getResultadoColor = (resultado: string): ChipColor => {
  if (resultado === 'success') return 'success';
  if (resultado === 'error') return 'danger';
  return 'default';
};

interface CronRow {
  id: number;
  key: string;
  descripcion: string;
  ultimaEjecucionTs: number;
  ultimaEjecucionLabel: string;
  origen: string;
  resultado: string;
}

const getCronSortValue = (item: CronRow, column: string): unknown => {
  switch (column) {
    case 'ultimaEjecucion':
      return item.ultimaEjecucionTs;
    case 'resultado':
      return RESULTADO_ORDEN[item.resultado] ?? 99;
    default:
      return item[column as keyof CronRow];
  }
};

interface SocketStatProps {
  icon: IconType;
  label: string;
  value: number;
  tooltip?: string;
  boxClass: string;
  iconClass: string;
  live?: boolean;
}

function SocketStat({ icon, label, value, tooltip, boxClass, iconClass, live = false }: SocketStatProps) {
  const IconEl = icon;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-separator bg-default/40 p-4">
      <div className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${boxClass}`}>
        <IconEl className={`h-5 w-5 ${iconClass}`} />
        {live && value > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col">
        <LabelWithTooltip
          label={label}
          tooltip={tooltip}
          className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-muted"
        />
        <span className="text-2xl font-bold tabular-nums text-foreground">{value}</span>
      </div>
    </div>
  );
}

interface WorkerStateRowProps {
  icon: IconType;
  label: string;
  color: ChipColor;
  text: string;
}

function WorkerStateRow({ icon, label, color, text }: WorkerStateRowProps) {
  const IconEl = icon;
  return (
    <div className="flex items-center justify-between gap-2 py-2.5">
      <span className="flex items-center gap-2 text-sm text-muted">
        <IconEl className="h-4 w-4 text-muted" />
        {label}
      </span>
      <Chip color={color} variant="soft" size="sm">{text}</Chip>
    </div>
  );
}

const VistaCronSocket = ({ dashboard }: { dashboard?: DashboardData | null }) => {
  const { t, i18n } = useTranslation();
  const socket = dashboard?.socket;
  const cronWorker = dashboard?.cronWorker;
  const build = dashboard?.build;

  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
    column: 'ultimaEjecucion',
    direction: 'descending',
  });

  const cronRows = useMemo(() => {
    const jobs = dashboard?.cronJobs || {};
    const rows: CronRow[] = Object.entries(jobs).map(([key, job], id) => {
      const i18nKey = `monitoring.cron.jobNames.${key}`;
      const translated = t(i18nKey);
      const descripcion = translated !== i18nKey ? translated : (job.descripcion || key);
      return {
        id,
        key,
        descripcion,
        ultimaEjecucionTs: job.ultimaEjecucion ? new Date(job.ultimaEjecucion).getTime() : 0,
        ultimaEjecucionLabel: job.ultimaEjecucion
          ? new Date(job.ultimaEjecucion).toLocaleString()
          : t('monitoring.cron.never'),
        origen: job.origen || '-',
        resultado: job.resultado || 'pendiente',
      };
    });
    return sortItems(rows, sortDescriptor, getCronSortValue, i18n.language);
  }, [dashboard?.cronJobs, sortDescriptor, t, i18n.language]);

  const successCount = cronRows.filter((r) => r.resultado === 'success').length;
  const errorCount = cronRows.filter((r) => r.resultado === 'error').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MonitoringCard
          title="Socket.IO"
          icon={Wifi}
          action={(
            <Chip size="sm" variant="soft" color={(socket?.activeSockets ?? 0) > 0 ? 'success' : 'default'}>
              {(socket?.activeSockets ?? 0) > 0
                ? t('monitoring.cron.live')
                : t('monitoring.cron.noConnections')}
            </Chip>
          )}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SocketStat
              icon={Radio}
              label={t('monitoring.cron.activeSockets')}
              value={socket?.activeSockets ?? 0}
              tooltip={t('monitoring.tooltips.socketsActivos')}
              boxClass="bg-accent-soft"
              iconClass="echo-accent-fg"
              live
            />
            <SocketStat
              icon={Users}
              label={t('monitoring.cron.uniqueUsers')}
              value={socket?.uniqueUsers ?? 0}
              tooltip={t('monitoring.tooltips.usuariosUnicos')}
              boxClass="bg-success-soft"
              iconClass="text-success"
            />
          </div>
        </MonitoringCard>

        <MonitoringCard
          title={t('monitoring.cron.workerTitle')}
          icon={Timer}
          tooltip={t('monitoring.tooltips.cronWorker')}
          bodyClassName="px-5 py-2"
        >
          <div className="divide-y divide-separator">
            <WorkerStateRow
              icon={Power}
              label={t('monitoring.cron.mode')}
              color={cronWorker?.enabled ? 'accent' : 'default'}
              text={cronWorker?.enabled ? t('monitoring.cron.modeProduction') : t('monitoring.cron.modeAllEnvs')}
            />
            <WorkerStateRow
              icon={Activity}
              label={t('monitoring.cron.process')}
              color={cronWorker?.running ? 'success' : 'danger'}
              text={cronWorker?.running ? t('monitoring.cron.running') : t('monitoring.cron.stopped')}
            />
            <WorkerStateRow
              icon={CheckCircle2}
              label={t('monitoring.cron.initialization')}
              color={cronWorker?.ready ? 'success' : 'warning'}
              text={cronWorker?.ready ? t('monitoring.cron.ready') : t('monitoring.cron.notReady')}
            />
          </div>
          {cronWorker?.note && <p className="pb-3 pt-2 text-xs text-muted">{cronWorker.note}</p>}
        </MonitoringCard>
      </div>

      <MonitoringCard
        title={t('monitoring.cron.scheduledTasks')}
        icon={Clock}
        tooltip={t('monitoring.tooltips.tareasProgramadas')}
        bodyClassName="p-0"
        action={cronRows.length > 0 ? (
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" color="success">
              {t('monitoring.cron.okCount', { count: successCount })}
            </Chip>
            {errorCount > 0 && (
              <Chip size="sm" variant="soft" color="danger">
                {t('monitoring.cron.errorCount', { count: errorCount })}
              </Chip>
            )}
          </div>
        ) : undefined}
      >
        {cronRows.length > 0 ? (
          <Table>
            <Table.ScrollContainer>
              <Table.Content
                aria-label={t('monitoring.cron.scheduledTasks')}
                className="min-w-[580px]"
                sortDescriptor={sortDescriptor}
                onSortChange={(d) => setSortDescriptor({ column: String(d.column), direction: d.direction })}
              >
                <Table.Header>
                  <Table.Column id="descripcion" isRowHeader allowsSorting>{t('monitoring.cron.colTask')}</Table.Column>
                  <Table.Column id="ultimaEjecucion" allowsSorting>{t('monitoring.cron.colLastRun')}</Table.Column>
                  <Table.Column id="origen" allowsSorting>
                    <TableColumnHeader label={t('monitoring.cron.colOrigin')} tooltip={t('monitoring.tooltips.cronOrigen')} />
                  </Table.Column>
                  <Table.Column id="resultado" allowsSorting className="text-center">
                    <TableColumnHeader label={t('monitoring.cron.colResult')} tooltip={t('monitoring.tooltips.cronResultado')} />
                  </Table.Column>
                </Table.Header>
                <Table.Body>
                  {cronRows.map((item) => {
                    const Icon = RESULTADO_ICON[item.resultado] || Clock;
                    return (
                      <Table.Row key={item.id} id={String(item.id)}>
                        <Table.Cell>
                          <p className="font-medium text-foreground">{item.descripcion}</p>
                          {item.descripcion !== item.key && (
                            <p className="font-mono text-[11px] text-muted">{item.key}</p>
                          )}
                        </Table.Cell>
                        <Table.Cell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted">
                          {item.ultimaEjecucionLabel}
                        </Table.Cell>
                        <Table.Cell>
                          {item.origen === 'manual' ? (
                            <Chip size="sm" variant="soft" color="default" className="gap-1">
                              <Hand className="inline h-3 w-3" /> {t('monitoring.cron.originManual')}
                            </Chip>
                          ) : item.origen === 'automatica' ? (
                            <Chip size="sm" variant="soft" color="accent" className="gap-1">
                              <Bot className="inline h-3 w-3" /> {t('monitoring.cron.originAutomatic')}
                            </Chip>
                          ) : '—'}
                        </Table.Cell>
                        <Table.Cell className="text-center">
                          <Chip size="sm" color={getResultadoColor(item.resultado)} variant="soft" className="gap-1">
                            <Icon className="inline h-3 w-3" />
                            {t(`monitoring.cron.results.${item.resultado}`, item.resultado)}
                          </Chip>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        ) : (
          <div className="p-8 text-center text-sm text-muted">{t('monitoring.cron.noTasks')}</div>
        )}
      </MonitoringCard>

      {build && Object.keys(build).length > 0 && (
        <MonitoringCard
          title={t('monitoring.cron.buildTitle')}
          icon={Package}
          iconBgClass="bg-default"
          iconTextClass="text-muted"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatBlock label={t('monitoring.cron.buildVersion')} value={build?.version} />
            <StatBlock label={t('monitoring.cron.buildEnv')} value={build?.environment} />
            <StatBlock label={t('monitoring.cron.buildBranch')} value={build?.gitBranch || '—'} />
            <StatBlock
              label="Git SHA"
              value={build?.gitSha || '—'}
              tooltip={build?.gitShaFull}
              className="font-mono"
            />
          </div>
        </MonitoringCard>
      )}
    </div>
  );
};

export default VistaCronSocket;
