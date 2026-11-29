import type { ComponentType, ReactNode } from 'react';
import { Chip, Popover } from '@heroui/react';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getStatusColor,
  parseHttpRoute,
  getHttpMethodColor,
  STATUS_BG_CLASSES,
  STATUS_TEXT_CLASSES,
} from './monitoreo.helpers';

type IconType = ComponentType<{ className?: string }>;

/** Click/keyboard/touch-accessible info popover (no nested button). */
export const InfoTooltip = ({
  content,
  placement = 'bottom',
}: {
  content?: ReactNode;
  placement?: 'top' | 'bottom' | 'left' | 'right';
}) => {
  const { t } = useTranslation();
  if (!content) return null;
  return (
    <Popover>
      <Popover.Trigger
        aria-label={t('monitoring.moreInfo')}
        className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full align-middle text-muted transition-colors hover:bg-default hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Info className="h-3.5 w-3.5" />
      </Popover.Trigger>
      <Popover.Content placement={placement} className="max-w-72 p-0">
        <Popover.Dialog className="px-3 py-2 text-xs leading-relaxed text-foreground whitespace-pre-line">
          {content}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
};

export const LabelWithTooltip = ({
  label,
  tooltip,
  className = '',
}: {
  label: ReactNode;
  tooltip?: ReactNode;
  className?: string;
}) => (
  <span className={`inline-flex items-center gap-1 ${className}`}>
    <span>{label}</span>
    {tooltip && <InfoTooltip content={tooltip} />}
  </span>
);

interface StatBlockProps {
  label: ReactNode;
  value?: ReactNode;
  unit?: ReactNode;
  tooltip?: ReactNode;
  className?: string;
}

export const StatBlock = ({ label, value, unit, tooltip, className = '' }: StatBlockProps) => (
  <div className={`echo-panel-solid echo-border flex flex-col gap-1.5 rounded-2xl border p-4 ${className}`}>
    <LabelWithTooltip
      label={label}
      tooltip={tooltip}
      className="text-[11px] font-semibold uppercase tracking-wider text-muted"
    />
    <div className="flex items-baseline gap-1.5">
      <span className="text-2xl font-bold tabular-nums text-foreground">{value ?? '—'}</span>
      {unit && <span className="text-sm font-medium text-muted">{unit}</span>}
    </div>
  </div>
);

interface MetricItemProps {
  label: ReactNode;
  value?: ReactNode;
  unit?: ReactNode;
  icon?: IconType;
  progress?: number | null;
  subtext?: ReactNode | null;
  tooltip?: ReactNode | null;
}

export const MetricItem = ({
  label,
  value,
  unit,
  icon,
  progress = null,
  subtext = null,
  tooltip = null,
}: MetricItemProps) => {
  const IconEl = icon;
  const clamped = progress !== null ? Math.max(0, Math.min(100, progress)) : null;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-muted">
          {IconEl && <IconEl className="h-4 w-4 shrink-0" />}
          <LabelWithTooltip label={label} tooltip={tooltip} className="text-sm font-medium" />
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <span className="text-sm font-semibold text-foreground">{value ?? '—'}</span>
          {unit ? <span className="text-xs text-muted">{' '}{unit}</span> : null}
        </div>
      </div>
      {clamped !== null && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-default">
          <div
            className={`h-full rounded-full transition-all ${
              clamped > 90 ? 'bg-danger' : clamped > 75 ? 'bg-warning' : 'bg-success'
            }`}
            style={{ width: `${Math.max(clamped, clamped > 0 ? 2 : 0)}%` }}
            role="progressbar"
            aria-valuenow={Math.round(clamped)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={typeof label === 'string' ? `${label}: ${Math.round(clamped)}%` : `${Math.round(clamped)}%`}
          />
        </div>
      )}
      {subtext && <span className="text-right text-xs text-muted">{subtext}</span>}
    </div>
  );
};

export const TableColumnHeader = ({ label, tooltip }: { label: ReactNode; tooltip?: ReactNode }) => (
  <span className="inline-flex items-center gap-1">
    <span>{label}</span>
    {tooltip && <InfoTooltip content={tooltip} placement="top" />}
  </span>
);

export const HttpRouteLabel = ({ route }: { route?: string | null }) => {
  const { method, path } = parseHttpRoute(route);
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2">
      {method && (
        <>
          <Chip
            size="sm"
            variant="soft"
            color={getHttpMethodColor(method)}
            className="h-5 min-w-0 shrink-0 px-1.5"
          >
            <Chip.Label className="px-0 font-mono text-[10px] font-bold">{method}</Chip.Label>
          </Chip>
          <span className="sr-only">{' '}</span>
        </>
      )}
      <span className="truncate font-mono text-xs text-foreground" title={path}>{path}</span>
    </span>
  );
};

/** Spatial Canvas monitoring section card with guaranteed horizontal header. */
export const MonitoringCard = ({
  title,
  icon: IconEl,
  iconBgClass = 'bg-accent-soft',
  iconTextClass = 'echo-accent-fg',
  tooltip,
  action,
  bodyClassName = 'p-5',
  children,
}: {
  title: ReactNode;
  icon?: IconType;
  iconBgClass?: string;
  iconTextClass?: string;
  tooltip?: ReactNode;
  action?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
}) => (
  <section className="echo-panel-solid echo-border flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-separator px-5 py-3.5">
      <div className="flex min-w-0 items-center gap-2.5">
        {IconEl && (
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconBgClass}`}>
            <IconEl className={`h-4 w-4 ${iconTextClass}`} />
          </div>
        )}
        <LabelWithTooltip label={title} tooltip={tooltip} className="text-sm font-semibold text-foreground" />
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </header>
    <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
  </section>
);

interface StatusCardProps {
  title: ReactNode;
  status?: string | null;
  icon: IconType;
  children?: ReactNode;
  tooltip?: ReactNode | null;
}

export const StatusCard = ({ title, status, icon, children, tooltip = null }: StatusCardProps) => {
  const { t } = useTranslation();
  const color = getStatusColor(status);
  const bgClass = STATUS_BG_CLASSES[color] || STATUS_BG_CLASSES.default;
  const textClass = STATUS_TEXT_CLASSES[color] || STATUS_TEXT_CLASSES.default;

  return (
    <MonitoringCard
      title={title}
      icon={icon}
      iconBgClass={bgClass}
      iconTextClass={textClass}
      tooltip={tooltip}
      bodyClassName="flex flex-col gap-4 p-5"
      action={status ? (
        <Chip color={color} variant="soft" size="sm" className="shrink-0">
          {t(`monitoring.statusLabels.${status}`, status)}
        </Chip>
      ) : undefined}
    >
      {children}
    </MonitoringCard>
  );
};
