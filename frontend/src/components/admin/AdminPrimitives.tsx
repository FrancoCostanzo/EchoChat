import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  Label,
  ListBox,
  Select,
  TextField,
  InputGroup,
  Tooltip,
  toast,
} from '@heroui/react';
import {
  AlertCircle,
  Check,
  Copy,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import type { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';

export type TFunc = ReturnType<typeof useTranslation>['t'];
export type ChipColor = 'default' | 'accent' | 'success' | 'warning' | 'danger';
export type StatTone = 'default' | 'accent' | 'success' | 'warning' | 'danger';

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function useAdminAccess() {
  const user = useAuthStore((s) => s.user);
  return useMemo(() => {
    const roles = user?.roles || [];
    const perms = user?.permissions || [];
    const isSuper = roles.includes('super_admin');
    return {
      canUsers: isSuper || perms.includes('admin.users'),
      canIntegrations: isSuper || perms.includes('admin.users'),
      canSettings: isSuper || perms.includes('admin.settings'),
      canAudit: isSuper || perms.includes('admin.view_audit'),
      canStorage: isSuper || perms.includes('admin.storage'),
      canMonitoring: isSuper || perms.some((p) => p.startsWith('admin.')),
      canAccess: isSuper || perms.some((p) => p.startsWith('admin.')),
    };
  }, [user]);
}

export function formatBytes(bytes: number | string | null | undefined): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Reusable HeroUI v3 Select with `secondary` variant so it remains crisp on dark & light panels. */
export function AdminSelect({
  value,
  onChange,
  ariaLabel,
  label,
  items,
  className = '',
  fullWidth = false,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  label?: string;
  items: { id: string; label: string }[];
  className?: string;
  fullWidth?: boolean;
}) {
  return (
    <Select
      aria-label={ariaLabel || label}
      value={value}
      onChange={(v) => {
        if (v != null) onChange(String(v));
      }}
      className={[fullWidth ? 'w-full' : 'min-w-[160px]', className].filter(Boolean).join(' ')}
      fullWidth={fullWidth}
      variant="secondary"
      placeholder={ariaLabel || label}
    >
      {label ? <Label>{label}</Label> : null}
      <Select.Trigger className={fullWidth ? 'w-full' : undefined}>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {items.map(({ id, label: itemLabel }) => (
            <ListBox.Item key={id} id={id} textValue={itemLabel}>
              {itemLabel}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

export function AdminTextField({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <TextField fullWidth className={className}>
      <Label>{label}</Label>
      <InputGroup fullWidth variant="secondary">
        {children}
      </InputGroup>
    </TextField>
  );
}

/** Spatial Canvas card with horizontal header (avoids HeroUI v3 Card.Header vertical stacking). */
export function AdminCard({
  icon: Icon,
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={[
        'echo-panel-solid echo-border flex min-w-0 flex-col gap-4 rounded-2xl border p-5',
        className,
      ].join(' ')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft echo-accent-fg">
              <Icon size={18} />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

const STAT_TONE_CLASSES: Record<StatTone, { icon: string; value: string; border: string }> = {
  default: {
    icon: 'bg-default text-muted',
    value: 'text-foreground',
    border: 'echo-border',
  },
  accent: {
    icon: 'bg-accent-soft echo-accent-fg',
    value: 'text-foreground',
    border: 'echo-border',
  },
  success: {
    icon: 'bg-success-soft text-success',
    value: 'text-success',
    border: 'border-success/25',
  },
  warning: {
    icon: 'bg-warning-soft text-warning',
    value: 'text-warning',
    border: 'border-warning/30',
  },
  danger: {
    icon: 'bg-danger-soft text-danger',
    value: 'text-danger',
    border: 'border-danger/30',
  },
};

export function AdminStatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  onClick?: () => void;
}) {
  const styles = STAT_TONE_CLASSES[tone];
  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className={`mt-1 text-2xl font-bold tabular-nums tracking-tight ${styles.value}`}>
          {value}
        </p>
        {sublabel && <p className="mt-0.5 truncate text-[11px] text-muted">{sublabel}</p>}
      </div>
      {Icon && (
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${styles.icon}`}>
          <Icon size={17} />
        </div>
      )}
    </div>
  );

  const baseClass = `echo-panel-solid rounded-2xl border p-4 text-left transition-colors ${styles.border}`;
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} cursor-pointer hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
      >
        {content}
      </button>
    );
  }
  return <div className={baseClass}>{content}</div>;
}

export function AdminRefreshButton({
  onPress,
  loading = false,
  label,
  size = 'sm',
}: {
  onPress: () => void;
  loading?: boolean;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <Button
      size={size}
      variant="secondary"
      onPress={onPress}
      isDisabled={loading}
      aria-label={label}
      className="shrink-0"
    >
      <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

export function AdminErrorBanner({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <AlertCircle size={16} className="shrink-0" />
        <p className="min-w-0 break-words">{message}</p>
      </div>
      {onRetry && retryLabel && (
        <Button size="sm" variant="secondary" onPress={onRetry} className="shrink-0">
          <RefreshCw size={13} />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

export function AdminEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="echo-panel-solid echo-border flex flex-col items-center justify-center gap-2.5 rounded-2xl border px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-default text-muted">
        <Icon size={20} />
      </div>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && <p className="max-w-md text-xs text-muted">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function CopyButton({
  value,
  label,
  copiedLabel,
  size = 'sm',
}: {
  value: string;
  label: string;
  copiedLabel: string;
  size?: 'sm' | 'md';
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(copiedLabel);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <Tooltip delay={0}>
      <Button
        isIconOnly
        size={size}
        variant="ghost"
        aria-label={label}
        onPress={handleCopy}
        className="h-7 w-7 min-w-0 shrink-0"
      >
        {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
      </Button>
      <Tooltip.Content>
        <p>{copied ? copiedLabel : label}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}

export function CodeSnippet({
  value,
  copyLabel,
  copiedLabel,
  className = '',
}: {
  value: string;
  copyLabel: string;
  copiedLabel: string;
  className?: string;
}) {
  return (
    <div
      className={[
        'flex min-w-0 items-center justify-between gap-2 rounded-xl border border-separator bg-default/60 px-3 py-2',
        className,
      ].join(' ')}
    >
      <code className="min-w-0 flex-1 break-all font-mono text-xs text-foreground">{value}</code>
      <CopyButton value={value} label={copyLabel} copiedLabel={copiedLabel} />
    </div>
  );
}
