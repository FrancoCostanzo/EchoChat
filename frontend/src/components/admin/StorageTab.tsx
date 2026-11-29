import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Button,
  Chip,
  Modal,
  Spinner,
  Table,
} from '@heroui/react';
import {
  AlertTriangle,
  Clock,
  Database,
  File,
  Files,
  FolderOpen,
  HardDrive,
  Layers,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/endpoints';
import { formatAdminDateTime } from '@/lib/dates';
import type { StorageObjectAdminResponse, StorageStatsResponse } from '@/types/admin';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminRefreshButton,
  AdminSelect,
  AdminStatCard,
  CodeSnippet,
  formatBytes,
  type ChipColor,
  type TFunc,
} from './AdminPrimitives';

const STORAGE_PAGE_SIZE = 30;

const STORAGE_STATUS_COLOR: Record<string, ChipColor> = {
  ready: 'success',
  processing: 'accent',
  pending: 'warning',
  failed: 'danger',
};

const PROCESSING_STATUSES = ['ready', 'processing', 'pending', 'failed'] as const;

export default function StorageTab({ t }: { t: TFunc }) {
  const [stats, setStats] = useState<StorageStatsResponse | null>(null);
  const [objects, setObjects] = useState<StorageObjectAdminResponse[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bucketFilter, setBucketFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedObject, setSelectedObject] = useState<StorageObjectAdminResponse | null>(null);

  const hasFilters = bucketFilter !== 'all' || typeFilter !== 'all' || statusFilter !== 'all';

  const clearFilters = () => {
    setBucketFilter('all');
    setTypeFilter('all');
    setStatusFilter('all');
  };

  const buildParams = useCallback((offset: number) => {
    const params: Record<string, string | number> = { limit: STORAGE_PAGE_SIZE, offset };
    if (bucketFilter !== 'all') params.bucket = bucketFilter;
    if (typeFilter !== 'all') params.object_type = typeFilter;
    if (statusFilter !== 'all') params.processing_status = statusFilter;
    return params;
  }, [bucketFilter, typeFilter, statusFilter]);

  const loadStats = useCallback(async () => {
    const res = await adminApi.getStorageStats();
    setStats(res.data);
  }, []);

  const loadObjects = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const objectsRes = await adminApi.listStorageObjects(buildParams(0));
      setObjects(objectsRes.data);
      setHasMore(objectsRes.data.length === STORAGE_PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [buildParams, t]);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const [statsRes, objectsRes] = await Promise.all([
        adminApi.getStorageStats(),
        adminApi.listStorageObjects(buildParams(0)),
      ]);
      setStats(statsRes.data);
      setObjects(objectsRes.data);
      setHasMore(objectsRes.data.length === STORAGE_PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [buildParams, t]);

  // Initial load (stats + objects)
  useEffect(() => {
    void loadAll(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload objects when filters change (skip very first mount)
  const mountedRef = useState(() => ({ ready: false }))[0];
  useEffect(() => {
    if (!mountedRef.ready) {
      mountedRef.ready = true;
      return;
    }
    void loadObjects(true);
  }, [buildParams, loadObjects, mountedRef]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await adminApi.listStorageObjects(buildParams(objects.length));
      setObjects((prev) => [...prev, ...res.data]);
      setHasMore(res.data.length === STORAGE_PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setLoadingMore(false);
    }
  };

  const summary: Partial<StorageStatsResponse['summary']> = stats?.summary || {};
  const totalBytesNum = Math.max(1, Number(summary.total_bytes) || 0);

  const bucketOptions = useMemo(() => [
    { id: 'all', label: t('admin.storage.allBuckets') },
    ...(stats?.by_bucket || []).map((b) => ({ id: b.bucket_name, label: b.bucket_name })),
  ], [stats?.by_bucket, t]);

  const typeOptions = useMemo(() => [
    { id: 'all', label: t('admin.storage.allTypes') },
    ...(stats?.by_type || []).map((item) => ({
      id: item.object_type,
      label: t(`admin.storage.types.${item.object_type}`, item.object_type),
    })),
  ], [stats?.by_type, t]);

  const statusLabel = (status: string) =>
    t(`admin.storage.statuses.${status}`, status);

  if (initialLoading) {
    return <div className="flex justify-center py-12"><Spinner size="lg" /></div>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {error && (
        <AdminErrorBanner
          message={error}
          onRetry={() => loadAll(true)}
          retryLabel={t('admin.common.retry')}
        />
      )}

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatCard
          icon={Files}
          label={t('admin.storage.totalObjects')}
          value={(summary.total_objects ?? 0).toLocaleString()}
          tone="accent"
        />
        <AdminStatCard
          icon={Database}
          label={t('admin.storage.totalSize')}
          value={formatBytes(summary.total_bytes)}
        />
        <AdminStatCard
          icon={Clock}
          label={t('admin.storage.pending')}
          value={summary.pending_processing ?? 0}
          tone={(summary.pending_processing ?? 0) > 0 ? 'warning' : 'default'}
          onClick={() => setStatusFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))}
        />
        <AdminStatCard
          icon={AlertTriangle}
          label={t('admin.storage.failed')}
          value={summary.failed_processing ?? 0}
          tone={(summary.failed_processing ?? 0) > 0 ? 'danger' : 'default'}
          onClick={() => setStatusFilter((prev) => (prev === 'failed' ? 'all' : 'failed'))}
        />
      </div>

      {/* Buckets & Types breakdown side-by-side */}
      {((stats?.by_bucket?.length ?? 0) > 0 || (stats?.by_type?.length ?? 0) > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {stats?.by_bucket && stats.by_bucket.length > 0 && (
            <AdminCard
              icon={HardDrive}
              title={t('admin.storage.byBucket')}
              subtitle={t('admin.storage.clickToFilterHint')}
            >
              <div className="flex flex-col gap-2">
                {stats.by_bucket.map((b) => {
                  const bytes = Number(b.total_bytes) || 0;
                  const pct = Math.min(100, Math.round((bytes / totalBytesNum) * 100));
                  const active = bucketFilter === b.bucket_name;
                  return (
                    <button
                      key={b.bucket_name}
                      type="button"
                      onClick={() => setBucketFilter((prev) => (prev === b.bucket_name ? 'all' : b.bucket_name))}
                      className={[
                        'flex flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors',
                        active
                          ? 'border-accent/50 bg-accent-soft/40'
                          : 'border-transparent hover:border-separator hover:bg-default/40',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-mono text-xs font-medium text-foreground">{b.bucket_name}</span>
                        <span className="shrink-0 text-xs tabular-nums text-muted">
                          {b.object_count.toLocaleString()} · {formatBytes(b.total_bytes)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-default">
                        <div
                          className="h-full rounded-full bg-accent transition-all"
                          style={{ width: `${Math.max(pct, bytes > 0 ? 2 : 0)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </AdminCard>
          )}

          {stats?.by_type && stats.by_type.length > 0 && (
            <AdminCard
              icon={Layers}
              title={t('admin.storage.byType')}
              subtitle={t('admin.storage.clickToFilterHint')}
            >
              <div className="flex flex-col gap-2">
                {stats.by_type.map((item) => {
                  const bytes = Number(item.total_bytes) || 0;
                  const pct = Math.min(100, Math.round((bytes / totalBytesNum) * 100));
                  const active = typeFilter === item.object_type;
                  return (
                    <button
                      key={item.object_type}
                      type="button"
                      onClick={() => setTypeFilter((prev) => (prev === item.object_type ? 'all' : item.object_type))}
                      className={[
                        'flex flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors',
                        active
                          ? 'border-accent/50 bg-accent-soft/40'
                          : 'border-transparent hover:border-separator hover:bg-default/40',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate text-xs font-medium text-foreground">
                          {t(`admin.storage.types.${item.object_type}`, item.object_type)}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted">
                          {item.object_count.toLocaleString()} · {formatBytes(item.total_bytes)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-default">
                        <div
                          className="h-full rounded-full bg-success transition-all"
                          style={{ width: `${Math.max(pct, bytes > 0 ? 2 : 0)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </AdminCard>
          )}
        </div>
      )}

      {/* Objects Explorer */}
      <AdminCard
        icon={FolderOpen}
        title={t('admin.storage.recentObjects')}
        subtitle={t('admin.storage.rowClickHint')}
        action={(
          <AdminRefreshButton
            onPress={() => { void loadStats(); void loadObjects(true); }}
            loading={refreshing}
            label={t('admin.common.refresh')}
          />
        )}
      >
        {/* Filter bar */}
        <div className="flex flex-wrap items-end gap-3">
          <AdminSelect
            label={t('admin.storage.colBucket')}
            ariaLabel={t('admin.storage.allBuckets')}
            value={bucketFilter}
            onChange={setBucketFilter}
            className="w-full sm:w-[200px]"
            items={bucketOptions}
          />
          <AdminSelect
            label={t('admin.storage.colType')}
            ariaLabel={t('admin.storage.allTypes')}
            value={typeFilter}
            onChange={setTypeFilter}
            className="w-full sm:w-[165px]"
            items={typeOptions}
          />
          <AdminSelect
            label={t('admin.storage.colStatus')}
            ariaLabel={t('admin.storage.allStatuses')}
            value={statusFilter}
            onChange={setStatusFilter}
            className="w-full sm:w-[165px]"
            items={[
              { id: 'all', label: t('admin.storage.allStatuses') },
              ...PROCESSING_STATUSES.map((s) => ({ id: s, label: statusLabel(s) })),
            ]}
          />
          {hasFilters && (
            <Button size="sm" variant="ghost" onPress={clearFilters}>
              <X size={14} />
              {t('admin.common.clearFilters')}
            </Button>
          )}
        </div>

        {objects.length === 0 ? (
          <AdminEmptyState
            icon={File}
            title={t('admin.storage.emptyTitle')}
            description={hasFilters ? t('admin.storage.emptyFilteredDesc') : t('admin.storage.emptyDesc')}
            action={hasFilters ? (
              <Button size="sm" variant="secondary" onPress={clearFilters}>
                {t('admin.common.clearFilters')}
              </Button>
            ) : undefined}
          />
        ) : (
          <div className={`transition-opacity ${refreshing ? 'opacity-60' : 'opacity-100'}`}>
            <Table>
              <Table.ScrollContainer className="max-h-[56vh] overflow-auto">
                <Table.Content
                  aria-label={t('admin.storage.recentObjects')}
                  className="min-w-[740px]"
                  onRowAction={(key) => {
                    const found = objects.find((o) => o.id === String(key));
                    if (found) setSelectedObject(found);
                  }}
                >
                  <Table.Header className="sticky top-0 z-10">
                    <Table.Column isRowHeader>{t('admin.storage.colFile')}</Table.Column>
                    <Table.Column>{t('admin.storage.colBucket')}</Table.Column>
                    <Table.Column>{t('admin.storage.colType')}</Table.Column>
                    <Table.Column>{t('admin.storage.colSize')}</Table.Column>
                    <Table.Column>{t('admin.storage.colUploaded')}</Table.Column>
                    <Table.Column className="text-end">{t('admin.storage.colStatus')}</Table.Column>
                  </Table.Header>
                  <Table.Body>
                    {objects.map((o) => (
                      <Table.Row
                        key={o.id}
                        id={o.id}
                        className="cursor-pointer transition-colors hover:bg-default/40"
                      >
                        <Table.Cell className="max-w-[260px]">
                          <p className="truncate font-medium text-foreground">
                            {o.original_filename || o.object_key}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {o.uploader_display_name || '—'}
                            {o.mime_type ? ` · ${o.mime_type}` : ''}
                          </p>
                        </Table.Cell>
                        <Table.Cell className="font-mono text-xs text-muted">{o.bucket_name}</Table.Cell>
                        <Table.Cell className="text-xs text-muted">
                          {t(`admin.storage.types.${o.object_type}`, o.object_type)}
                        </Table.Cell>
                        <Table.Cell className="whitespace-nowrap text-xs tabular-nums text-foreground">
                          {formatBytes(o.file_size_bytes)}
                        </Table.Cell>
                        <Table.Cell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted">
                          {formatAdminDateTime(o.uploaded_at)}
                        </Table.Cell>
                        <Table.Cell className="text-end">
                          <Chip size="sm" variant="soft" color={STORAGE_STATUS_COLOR[o.processing_status] || 'warning'}>
                            {statusLabel(o.processing_status)}
                          </Chip>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Content>
              </Table.ScrollContainer>
            </Table>

            {hasMore && (
              <div className="mt-4 flex justify-center">
                <Button size="sm" variant="secondary" isPending={loadingMore} onPress={loadMore}>
                  {t('admin.users.loadMore')}
                </Button>
              </div>
            )}
          </div>
        )}
      </AdminCard>

      {/* Object Detail Modal */}
      <Modal isOpen={!!selectedObject} onOpenChange={(o) => { if (!o) setSelectedObject(null); }}>
        <Modal.Backdrop variant="blur">
          <Modal.Container placement="center" size="md" scroll="inside">
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Icon className="bg-accent-soft echo-accent-fg">
                  <File size={18} />
                </Modal.Icon>
                <div className="min-w-0 flex-1">
                  <Modal.Heading className="truncate text-base">
                    {selectedObject?.original_filename || selectedObject?.object_key}
                  </Modal.Heading>
                  <p className="mt-0.5 text-xs text-muted">{t('admin.storage.detailTitle')}</p>
                </div>
                <Modal.CloseTrigger className="z-10" />
              </Modal.Header>

              {selectedObject && (
                <Modal.Body className="flex flex-col gap-4 text-sm">
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {t('admin.storage.objectKey')}
                    </p>
                    <CodeSnippet
                      value={selectedObject.object_key}
                      copyLabel={t('admin.common.copy')}
                      copiedLabel={t('admin.common.copied')}
                    />
                  </div>

                  <dl className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-xl border border-separator bg-default/40 p-4 sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.colBucket')}</dt>
                      <dd className="mt-0.5 font-mono text-xs text-foreground">{selectedObject.bucket_name}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.colSize')}</dt>
                      <dd className="mt-0.5 font-mono text-xs tabular-nums text-foreground">
                        {formatBytes(selectedObject.file_size_bytes)} ({selectedObject.file_size_bytes.toLocaleString()} B)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.colType')}</dt>
                      <dd className="mt-0.5 text-xs text-foreground">
                        {t(`admin.storage.types.${selectedObject.object_type}`, selectedObject.object_type)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">MIME</dt>
                      <dd className="mt-0.5 break-all font-mono text-xs text-foreground">{selectedObject.mime_type || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.colUploader')}</dt>
                      <dd className="mt-0.5 text-xs text-foreground">{selectedObject.uploader_display_name || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.colUploaded')}</dt>
                      <dd className="mt-0.5 font-mono text-xs tabular-nums text-foreground">
                        {formatAdminDateTime(selectedObject.uploaded_at)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.colStatus')}</dt>
                      <dd className="mt-1">
                        <Chip size="sm" variant="soft" color={STORAGE_STATUS_COLOR[selectedObject.processing_status] || 'warning'}>
                          {statusLabel(selectedObject.processing_status)}
                        </Chip>
                      </dd>
                    </div>
                    {selectedObject.virus_scan_status && (
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('admin.storage.virusScan')}</dt>
                        <dd className="mt-0.5 text-xs text-foreground">
                          {t(`admin.storage.virusScanStatuses.${selectedObject.virus_scan_status}`, selectedObject.virus_scan_status)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </Modal.Body>
              )}

              <Modal.Footer>
                <Button variant="secondary" onPress={() => setSelectedObject(null)}>{t('common.close')}</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}
