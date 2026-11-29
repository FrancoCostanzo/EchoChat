import monitoreoServices from '@/services/monitoring/monitoring.service';

export const formatMicroseconds = (value: number | null | undefined): string => {
  if (typeof value !== 'number') return 'N/A';
  if (value > 1000000) return `${(value / 1000000).toFixed(2)} s`;
  if (value > 1000) return `${(value / 1000).toFixed(2)} ms`;
  return `${value.toFixed(2)} μs`;
};

/** HeroUI v3 semantic soft tokens (work in both light and dark modes). */
export const STATUS_BG_CLASSES: Record<string, string> = {
  success: 'bg-success-soft',
  warning: 'bg-warning-soft',
  danger: 'bg-danger-soft',
  accent: 'bg-accent-soft',
  default: 'bg-default',
};

export const STATUS_TEXT_CLASSES: Record<string, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  accent: 'echo-accent-fg',
  default: 'text-muted',
};

export const getStatusColor = (status: string | null | undefined) =>
  monitoreoServices.getStatusColor(status);

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);

export interface ParsedHttpRoute {
  method: string | null;
  path: string;
}

export const parseHttpRoute = (routeLabel: string | null | undefined): ParsedHttpRoute => {
  if (!routeLabel || routeLabel === '—') return { method: null, path: '—' };
  const match = String(routeLabel).match(/^(\w+)\s+(.+)$/);
  if (match && HTTP_METHODS.has(match[1].toUpperCase())) {
    return { method: match[1].toUpperCase(), path: match[2] };
  }
  return { method: null, path: routeLabel };
};

/** Valid HeroUI v3 Chip colors. */
export const getHttpMethodColor = (
  method: string | null | undefined,
): 'accent' | 'default' | 'success' | 'warning' | 'danger' => {
  switch (method?.toUpperCase()) {
    case 'GET': return 'accent';
    case 'POST': return 'success';
    case 'PUT': return 'warning';
    case 'PATCH': return 'default';
    case 'DELETE': return 'danger';
    case 'OPTIONS':
    case 'HEAD':
      return 'default';
    default:
      return 'default';
  }
};

export interface SortDescriptor {
  column: string;
  direction: 'ascending' | 'descending';
}

export const sortItems = <T,>(
  items: T[],
  sortDescriptor: SortDescriptor | null | undefined,
  getValue: (item: T, column: string) => unknown,
  locale = 'es',
): T[] => {
  if (!sortDescriptor?.column) return items;
  const { column, direction } = sortDescriptor;
  const factor = direction === 'descending' ? -1 : 1;

  return [...items].sort((a, b) => {
    const av = getValue(a, column);
    const bv = getValue(b, column);
    if (typeof av === 'number' && typeof bv === 'number') {
      return (av - bv) * factor;
    }
    const as = typeof av === 'string' || typeof av === 'number' ? String(av) : '';
    const bs = typeof bv === 'string' || typeof bv === 'number' ? String(bv) : '';
    return as.localeCompare(bs, locale, { numeric: true }) * factor;
  });
};
