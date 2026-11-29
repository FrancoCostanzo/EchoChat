import {
  Activity,
  Cpu,
  HardDrive,
  MemoryStick,
  Monitor,
  Server,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatusCard, MetricItem } from './monitoreo.ui';
import { formatMicroseconds } from './monitoreo.helpers';
import monitoreoServices from '@/services/monitoring/monitoring.service';
import type { DashboardData } from '@/types/monitoring';

const VistaServidor = ({ dashboard }: { dashboard?: DashboardData | null }) => {
  const { t } = useTranslation();
  const server = dashboard?.components?.server;
  const build = dashboard?.build;
  const processCpu = server?.process?.cpu?.process;
  const heapLimitPct = server?.process?.memory?.heapLimitPercentage || 0;
  const sysMemUsedPct = server?.system?.memory?.usedPercentage || 0;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <StatusCard title={t('monitoring.server.systemTitle')} status={server?.status} icon={Server}>
        {/* CPU Model spans full width so long names don't wrap awkwardly */}
        <div className="rounded-xl border border-separator bg-default/40 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <Cpu className="h-3.5 w-3.5 shrink-0" />
            <span>{t('monitoring.server.cpuModel')}</span>
          </div>
          <p className="mt-1 break-words text-sm font-semibold text-foreground">
            {server?.system?.cpus?.model || '—'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <div className="space-y-3.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t('monitoring.server.hardware')}
            </h4>
            <MetricItem
              label={t('monitoring.server.cores')}
              value={server?.system?.cpus?.count}
              unit={t('monitoring.server.coresUnit')}
              icon={Cpu}
            />
            <MetricItem
              label={t('monitoring.server.speed')}
              value={server?.system?.cpus?.speed}
              unit="MHz"
              icon={Activity}
            />
            <MetricItem
              label={t('monitoring.server.totalMemory')}
              value={server?.system?.memory?.total}
              icon={MemoryStick}
            />
          </div>

          <div className="space-y-3.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t('monitoring.server.software')}
            </h4>
            <MetricItem label={t('monitoring.server.hostname')} value={server?.system?.hostname} icon={Monitor} />
            <MetricItem
              label={t('monitoring.server.platform')}
              value={server?.info?.platform ? `${server.info.platform} (${server.info.arch})` : '—'}
              icon={Monitor}
            />
            <MetricItem label={t('monitoring.server.nodeVersion')} value={server?.info?.nodeVersion} icon={Terminal} />
            <MetricItem label={t('monitoring.server.appVersion')} value={build?.version} icon={Server} />
            <MetricItem label="PID" value={server?.process?.pid} icon={Activity} />
          </div>
        </div>

        <hr className="border-separator" />

        <div className="space-y-3.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t('monitoring.server.systemResources')}
          </h4>
          <MetricItem
            label={t('monitoring.server.systemMemoryUsage')}
            value={server?.system?.memory?.used}
            unit={server?.system?.memory?.total ? `/ ${server.system.memory.total}` : undefined}
            progress={sysMemUsedPct}
            icon={HardDrive}
            tooltip={t('monitoring.tooltips.memoriaSistema')}
          />
          <MetricItem
            label={t('monitoring.server.loadAverage')}
            value={
              server?.system?.loadAverageSupported === false
                ? t('monitoring.server.loadAverageUnavailable')
                : server?.system?.loadAverage?.map((n) => n.toFixed(2)).join(', ')
            }
            icon={TrendingUp}
            tooltip={t('monitoring.tooltips.cargaPromedio')}
          />
        </div>
      </StatusCard>

      <StatusCard title={t('monitoring.server.processTitle')} status={server?.status} icon={Terminal}>
        <div className="space-y-3.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t('monitoring.server.processMemory')}
          </h4>
          <MetricItem
            label={t('monitoring.server.heapUsed')}
            value={server?.process?.memory?.heapUsed}
            unit={
              server?.process?.memory?.heapLimit ?? server?.process?.memory?.heapTotal
                ? `/ ${server?.process?.memory?.heapLimit ?? server?.process?.memory?.heapTotal} ${t('monitoring.server.limitUnit')}`
                : undefined
            }
            progress={heapLimitPct}
            icon={MemoryStick}
            subtext={t('monitoring.server.v8Segment', {
              used: server?.process?.memory?.heapUsed ?? '—',
              total: server?.process?.memory?.heapTotal ?? '—',
              pct: server?.process?.memory?.heapUsedPercentage ?? 0,
            })}
            tooltip={t('monitoring.tooltips.heapUsado')}
          />
          <MetricItem
            label="RSS"
            value={server?.process?.memory?.rss}
            icon={HardDrive}
            tooltip={t('monitoring.tooltips.rss')}
          />
          <MetricItem
            label={t('monitoring.server.externalMemory')}
            value={server?.process?.memory?.external}
            icon={MemoryStick}
            tooltip={t('monitoring.tooltips.memoriaExterna')}
          />
        </div>

        <hr className="border-separator" />

        <div className="space-y-3.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t('monitoring.server.processCpu')}
          </h4>
          <MetricItem
            label={t('monitoring.server.cpuUsage')}
            value={processCpu?.usage != null ? processCpu.usage.toFixed(2) : '—'}
            unit="%"
            progress={processCpu?.usage ?? null}
            icon={Activity}
            tooltip={t('monitoring.tooltips.usoCpu')}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-separator bg-default/40 px-3.5 py-2.5">
              <p className="text-xs text-muted">{t('monitoring.server.userTime')}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                {formatMicroseconds(processCpu?.user)}
              </p>
            </div>
            <div className="rounded-xl border border-separator bg-default/40 px-3.5 py-2.5">
              <p className="text-xs text-muted">{t('monitoring.server.systemTime')}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                {formatMicroseconds(processCpu?.system)}
              </p>
            </div>
          </div>
        </div>

        <hr className="border-separator" />

        <MetricItem
          label={t('monitoring.server.processUptime')}
          value={build?.processUptimeFormatted || monitoreoServices.formatUptime(build?.processUptime)}
          icon={Activity}
          tooltip={t('monitoring.tooltips.uptime')}
        />
      </StatusCard>
    </div>
  );
};

export default VistaServidor;
