import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle, Clock, Database, List, Network, Zap } from 'lucide-react';
import { Chip, Table } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { StatusCard, MetricItem, LabelWithTooltip, MonitoringCard } from './monitoreo.ui';
import { sortItems, type SortDescriptor } from './monitoreo.helpers';
import type { DashboardData } from '@/types/monitoring';

interface ConnectionRow {
  id: number;
  session_id: number;
  program_name: string;
  host_name: string;
  status: string;
  database_name: string;
}

const VistaBaseDatos = ({ dashboard }: { dashboard?: DashboardData | null }) => {
  const { t, i18n } = useTranslation();
  const db = dashboard?.components?.database;
  const dbDetails = dashboard?.databaseDetails;
  const qps = dashboard?.performance?.queriesPerSecond ?? 0;
  const pool = dbDetails?.poolStatus || db?.pool;
  const waitStats = dbDetails?.waitStats;
  const cumulativeWaitStats = waitStats?.cumulativeSinceServerStart;

  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
    column: 'session_id',
    direction: 'ascending',
  });

  const connectionRows = useMemo(() => {
    const rows: ConnectionRow[] = (dbDetails?.connectionCount?.connection_details || []).map((conn, id) => ({
      id,
      session_id: conn.session_id ?? 0,
      program_name: conn.program_name?.trim() || '',
      host_name: conn.host_name?.trim() || '',
      status: conn.status?.trim() || '',
      database_name: conn.database_name?.trim() || '',
    }));
    return sortItems(
      rows,
      sortDescriptor,
      (item, col) => item[col as keyof ConnectionRow],
      i18n.language,
    );
  }, [dbDetails?.connectionCount?.connection_details, sortDescriptor, i18n.language]);

  const hasProgramData = connectionRows.some((r) => Boolean(r.program_name));

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <StatusCard title={t('monitoring.database.title')} status={db?.status} icon={Database}>
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <div className="space-y-3.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t('monitoring.database.poolStatus')}
            </h4>
            <MetricItem
              label={t('monitoring.database.totalConnections')}
              value={pool?.totalConnections}
              unit={
                pool?.maxConnections ? (
                  <span className="whitespace-nowrap">/ {pool.maxConnections} {t('monitoring.database.maxUnit')}</span>
                ) : undefined
              }
              progress={pool?.maxConnections ? (pool.totalConnections / pool.maxConnections) * 100 : null}
              icon={Network}
              tooltip={t('monitoring.tooltips.conexionesTotales')}
            />
            <MetricItem
              label={t('monitoring.database.busyConnections')}
              value={pool?.busyConnections}
              icon={AlertCircle}
              tooltip={t('monitoring.tooltips.conexionesOcupadas')}
            />
            <MetricItem
              label={t('monitoring.database.idleConnections')}
              value={pool?.idleConnections}
              icon={CheckCircle}
              tooltip={t('monitoring.tooltips.conexionesLibres')}
            />
            <MetricItem
              label={t('monitoring.database.pendingRequests')}
              value={pool?.pendingRequests ?? 0}
              icon={Clock}
              tooltip={t('monitoring.tooltips.peticionesEspera')}
            />
          </div>

          <div className="space-y-3.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t('monitoring.database.performance')}
            </h4>
            <MetricItem
              label={t('monitoring.database.responseTime')}
              value={db?.connection?.responseTime != null ? db.connection.responseTime.toFixed(2) : '—'}
              unit="ms"
              icon={Clock}
              tooltip={t('monitoring.tooltips.tiempoRespuestaDb')}
            />
            <MetricItem
              label={t('monitoring.database.dbSize')}
              value={dbDetails?.databaseSize?.size_mb}
              unit="MB"
              icon={Database}
              tooltip={t('monitoring.tooltips.tamanoBd')}
            />
            <MetricItem
              label={t('monitoring.database.qps')}
              value={qps.toFixed(2)}
              icon={Zap}
              tooltip={t('monitoring.tooltips.consultasSeg')}
            />
          </div>
        </div>

        {cumulativeWaitStats && cumulativeWaitStats.length > 0 && (
          <>
            <hr className="border-separator" />
            <div className="space-y-2.5">
              <LabelWithTooltip
                label={t('monitoring.database.waitStatsTop5')}
                tooltip={t('monitoring.tooltips.waitStatsAcum')}
                className="text-[11px] font-semibold uppercase tracking-wider text-muted"
              />
              {waitStats?.note && <p className="text-xs text-muted">{waitStats.note}</p>}
              <div className="divide-y divide-separator rounded-xl border border-separator bg-default/35">
                {cumulativeWaitStats.slice(0, 5).map((stat, idx) => {
                  const ms = Math.max(0, parseInt(stat.wait_time_ms, 10) || 0);
                  return (
                    <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{stat.wait_type}</p>
                        <p className="text-muted">
                          {t('monitoring.database.tasksCount', { count: stat.waiting_tasks_count })}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
                        {ms.toLocaleString()} ms
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {Array.isArray(dbDetails?.currentWaits) && dbDetails.currentWaits.length > 0 && (
          <>
            <hr className="border-separator" />
            <div className="space-y-2.5">
              <LabelWithTooltip
                label={t('monitoring.database.currentWaits')}
                tooltip={t('monitoring.tooltips.waitsActuales')}
                className="text-[11px] font-semibold uppercase tracking-wider text-muted"
              />
              <div className="max-h-48 divide-y divide-separator overflow-y-auto rounded-xl border border-separator bg-default/35">
                {dbDetails.currentWaits.map((w, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs">
                    <span className="truncate font-mono text-foreground">{w.session_id} · {w.wait_type}</span>
                    <span className="shrink-0 font-mono tabular-nums text-muted">{Math.max(0, w.wait_time)} ms</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </StatusCard>

      <MonitoringCard
        title={t('monitoring.database.activeConnections')}
        icon={List}
        bodyClassName="p-0"
        action={(
          <Chip size="sm" variant="soft" color="accent">
            {t('monitoring.database.activeCount', { count: dbDetails?.connectionCount?.active_connections || 0 })}
          </Chip>
        )}
      >
        {connectionRows.length > 0 ? (
          <Table>
            <Table.ScrollContainer className="max-h-[520px] overflow-auto">
              <Table.Content
                aria-label={t('monitoring.database.activeConnections')}
                className="min-w-[460px]"
                sortDescriptor={sortDescriptor}
                onSortChange={(d) => setSortDescriptor({ column: String(d.column), direction: d.direction })}
              >
                <Table.Header className="sticky top-0 z-10">
                  <Table.Column id="session_id" isRowHeader allowsSorting>ID</Table.Column>
                  {hasProgramData && (
                    <Table.Column id="program_name" allowsSorting>{t('monitoring.database.colProgram')}</Table.Column>
                  )}
                  <Table.Column id="host_name" allowsSorting>{t('monitoring.database.colHost')}</Table.Column>
                  <Table.Column id="status" allowsSorting>{t('monitoring.database.colStatus')}</Table.Column>
                  <Table.Column id="database_name" allowsSorting>{t('monitoring.database.colDb')}</Table.Column>
                </Table.Header>
                <Table.Body>
                  {connectionRows.map((item) => (
                    <Table.Row key={item.id} id={String(item.id)}>
                      <Table.Cell><span className="font-mono text-xs tabular-nums">{item.session_id}</span></Table.Cell>
                      {hasProgramData && (
                        <Table.Cell>
                          <span className="block max-w-[150px] truncate text-xs text-muted" title={item.program_name}>
                            {item.program_name || '—'}
                          </span>
                        </Table.Cell>
                      )}
                      <Table.Cell className="text-xs text-muted">{item.host_name || '—'}</Table.Cell>
                      <Table.Cell>
                        <Chip size="sm" color={item.status === 'active' ? 'success' : 'default'} variant="soft">
                          {item.status || '—'}
                        </Chip>
                      </Table.Cell>
                      <Table.Cell className="font-mono text-xs text-foreground">{item.database_name || '—'}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        ) : (
          <div className="p-8 text-center text-sm text-muted">
            {t('monitoring.database.noConnections')}
          </div>
        )}
      </MonitoringCard>
    </div>
  );
};

export default VistaBaseDatos;
