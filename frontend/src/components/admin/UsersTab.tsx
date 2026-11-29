import { useState, useEffect, useCallback, useRef, type ChangeEvent } from 'react';
import {
  Button,
  Checkbox,
  Chip,
  InputGroup,
  Label,
  Modal,
  Spinner,
  Switch,
  Table,
  TextField,
  Tooltip,
  toast,
} from '@heroui/react';
import {
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { adminApi, authApi } from '@/lib/endpoints';
import { useConfirm } from '@/components/ConfirmProvider';
import UserAvatar from '@/components/UserAvatar';
import AvatarCropModal from '@/components/AvatarCropModal';
import PasswordStrength from '@/components/PasswordStrength';
import type {
  AdminCreateUserRequest,
  AdminUserResponse,
  RoleResponse,
} from '@/types/admin';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminRefreshButton,
  AdminSelect,
  AdminTextField,
  useAdminAccess,
  useDebouncedValue,
  type ChipColor,
  type TFunc,
} from './AdminPrimitives';

type UserStatus = 'active' | 'inactive' | 'suspended';
const USER_STATUSES: UserStatus[] = ['active', 'inactive', 'suspended'];
const USERS_PAGE_SIZE = 25;

const STATUS_CHIP_COLOR: Record<string, ChipColor> = {
  active: 'success',
  inactive: 'default',
  suspended: 'danger',
};

const PROVIDER_CHIP: Record<string, { color: ChipColor; key: string }> = {
  local: { color: 'default', key: 'local' },
  ldap: { color: 'accent', key: 'ldap' },
  oidc: { color: 'success', key: 'oidc' },
  saml: { color: 'success', key: 'saml' },
  scim: { color: 'warning', key: 'scim' },
};

interface UserFormState {
  username?: string;
  password?: string;
  send_invite?: boolean;
  display_name?: string;
  email?: string;
  department?: string;
  job_title?: string;
  status?: UserStatus;
  role_names?: string[];
}

export default function UsersTab({ t }: { t: TFunc }) {
  const confirm = useConfirm();
  const access = useAdminAccess();
  const [users, setUsers] = useState<AdminUserResponse[]>([]);
  const [roles, setRoles] = useState<RoleResponse[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const debouncedSearch = useDebouncedValue(search, 300);
  const debouncedDept = useDebouncedValue(deptFilter, 300);

  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<AdminUserResponse | null>(null);
  const [form, setForm] = useState<UserFormState>({});
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Self-registration toggle (only when admin has admin.settings)
  const [registrationAllowed, setRegistrationAllowed] = useState(true);
  const [registrationLoaded, setRegistrationLoaded] = useState(false);
  const [togglingReg, setTogglingReg] = useState(false);

  // Reset password modal (local users)
  const [resetUser, setResetUser] = useState<AdminUserResponse | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const hasFilters = Boolean(search.trim() || deptFilter.trim() || statusFilter !== 'all');

  const clearFilters = () => {
    setSearch('');
    setDeptFilter('');
    setStatusFilter('all');
  };

  // Load static roles list once
  useEffect(() => {
    let alive = true;
    adminApi.listRoles()
      .then((res) => { if (alive) setRoles(res.data); })
      .catch(() => { /* handled gracefully in modal */ });
    return () => { alive = false; };
  }, []);

  // Load allow_registration setting once if user can manage settings
  useEffect(() => {
    if (!access.canSettings) return;
    let alive = true;
    adminApi.getSettings()
      .then((settingsRes) => {
        if (!alive) return;
        const reg = (settingsRes.data || []).find((s) => s.key === 'allow_registration');
        if (reg) setRegistrationAllowed(reg.value !== false && reg.value !== 'false');
        setRegistrationLoaded(true);
      })
      .catch(() => { /* hide card if forbidden/unavailable */ });
    return () => { alive = false; };
  }, [access.canSettings]);

  const buildParams = useCallback((offset: number) => {
    const params: Record<string, string | number> = { limit: USERS_PAGE_SIZE, offset };
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
    if (statusFilter && statusFilter !== 'all') params.status = statusFilter;
    if (debouncedDept.trim()) params.department = debouncedDept.trim();
    return params;
  }, [debouncedSearch, statusFilter, debouncedDept]);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const usersRes = await adminApi.listUsers(buildParams(0));
      setUsers(usersRes.data);
      setHasMore(usersRes.data.length === USERS_PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [buildParams, t]);

  useEffect(() => {
    void load(!initialLoading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildParams]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const res = await adminApi.listUsers(buildParams(users.length));
      setUsers((prev) => [...prev, ...res.data]);
      setHasMore(res.data.length === USERS_PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.common.loadError'));
    } finally {
      setLoadingMore(false);
    }
  }, [buildParams, users.length, t]);

  const handleToggleRegistration = async (next: boolean) => {
    setTogglingReg(true);
    setRegistrationAllowed(next);
    try {
      await adminApi.updateSetting('allow_registration', next);
      toast.success(t('admin.settings.saved'));
    } catch (err) {
      setRegistrationAllowed(!next);
      toast.danger(err instanceof Error ? err.message : t('admin.settings.saveError'));
    } finally {
      setTogglingReg(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetUser) return;
    if (resetPw.length < 8) {
      setResetError(t('admin.users.passwordMinError'));
      return;
    }
    setResetting(true);
    setResetError(null);
    try {
      await adminApi.resetUserPassword(resetUser.id, resetPw);
      toast.success(t('admin.users.passwordReset', { name: resetUser.display_name }));
      setResetUser(null);
      setResetPw('');
      setShowResetPw(false);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : t('admin.common.saveError'));
    } finally {
      setResetting(false);
    }
  };

  const openCreate = () => {
    setModalError(null);
    setForm({
      username: '',
      display_name: '',
      email: '',
      password: '',
      send_invite: false,
      department: '',
      job_title: '',
      role_names: ['user'],
    });
    setCreateOpen(true);
  };

  const openEdit = (user: AdminUserResponse) => {
    setModalError(null);
    setEditUser(user);
    setForm({
      display_name: user.display_name,
      email: user.email || '',
      department: user.department || '',
      job_title: user.job_title || '',
      status: (user.status as UserStatus) || 'active',
      role_names: user.roles || ['user'],
    });
  };

  const toggleRole = (name: string) => {
    setForm((prev) => {
      const current = new Set(prev.role_names || []);
      if (current.has(name)) current.delete(name);
      else current.add(name);
      return { ...prev, role_names: [...current] };
    });
  };

  const handleCreate = async () => {
    setModalError(null);
    if (!form.username?.trim() || !form.display_name?.trim()) {
      setModalError(t('admin.users.requiredFieldsError'));
      return;
    }
    if (form.send_invite && !form.email?.trim()) {
      setModalError(t('admin.users.inviteEmailRequired'));
      return;
    }
    if (!form.send_invite && (form.password || '').length < 8) {
      setModalError(t('admin.users.passwordMinError'));
      return;
    }

    setBusy(true);
    try {
      const { password, ...rest } = form;
      await adminApi.createUser((form.send_invite ? rest : { ...rest, password }) as AdminCreateUserRequest);
      toast.success(t('admin.users.created', { name: form.display_name }));
      setCreateOpen(false);
      await load(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('admin.common.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async () => {
    if (!editUser) return;
    setModalError(null);
    if (!form.display_name?.trim()) {
      setModalError(t('admin.users.requiredFieldsError'));
      return;
    }

    setBusy(true);
    try {
      await adminApi.updateUser(editUser.id, form);
      toast.success(t('admin.users.updated', { name: form.display_name }));
      setEditUser(null);
      await load(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('admin.common.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (user: AdminUserResponse) => {
    const ok = await confirm({
      status: 'danger',
      title: t('admin.users.confirmDeleteTitle'),
      message: t('admin.users.confirmDelete', { name: user.display_name }),
      confirmLabel: t('common.delete'),
    });
    if (!ok) return;
    try {
      await adminApi.deleteUser(user.id);
      toast.success(t('admin.users.deleted', { name: user.display_name }));
      await load(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('admin.common.saveError');
      toast.danger(message);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Aligned filter & action bar */}
      <div className="echo-panel-solid echo-border flex flex-col gap-3 rounded-2xl border p-4">
        <div className="flex flex-wrap items-end gap-3">
          <TextField className="min-w-[210px] flex-1">
            <Label>{t('admin.users.searchLabel')}</Label>
            <InputGroup fullWidth variant="secondary">
              <InputGroup.Prefix>
                <Search size={14} className="text-muted" />
              </InputGroup.Prefix>
              <InputGroup.Input
                placeholder={t('admin.users.search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <InputGroup.Suffix>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t('admin.common.clearFilters')}
                    className="h-6 w-6 min-w-0"
                    onPress={() => setSearch('')}
                  >
                    <X size={13} />
                  </Button>
                </InputGroup.Suffix>
              )}
            </InputGroup>
          </TextField>

          <AdminTextField label={t('admin.users.filterDept')} className="w-full sm:w-[190px]">
            <InputGroup.Input
              placeholder={t('admin.users.filterDeptPlaceholder')}
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            />
            {deptFilter && (
              <InputGroup.Suffix>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={t('admin.common.clearFilters')}
                  className="h-6 w-6 min-w-0"
                  onPress={() => setDeptFilter('')}
                >
                  <X size={13} />
                </Button>
              </InputGroup.Suffix>
            )}
          </AdminTextField>

          <AdminSelect
            ariaLabel={t('admin.users.allStatuses')}
            label={t('admin.users.statusLabel')}
            value={statusFilter}
            onChange={setStatusFilter}
            className="w-full sm:w-[165px]"
            items={[
              { id: 'all', label: t('admin.users.allStatuses') },
              ...USER_STATUSES.map((s) => ({ id: s, label: t(`admin.users.status.${s}`) })),
            ]}
          />

          <div className="flex items-center gap-2 sm:ml-auto">
            {hasFilters && (
              <Button size="sm" variant="ghost" onPress={clearFilters}>
                <X size={14} />
                {t('admin.common.clearFilters')}
              </Button>
            )}
            <AdminRefreshButton
              onPress={() => load(true)}
              loading={refreshing}
              label={t('admin.common.refresh')}
              size="md"
            />
            <Button className="shrink-0 gap-1.5" onPress={openCreate}>
              <Plus size={16} />
              {t('admin.users.create')}
            </Button>
          </div>
        </div>

        {/* Inline subtle count + self-registration row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-3">
          <p className="text-xs tabular-nums text-muted">
            {t('admin.users.showingCount', { count: users.length })}
            {hasMore ? '+' : ''}
          </p>

          {access.canSettings && registrationLoaded && (
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-xs font-medium text-foreground">{t('admin.users.allowRegistration')}</p>
                <p className="hidden text-[11px] text-muted md:block">{t('admin.users.allowRegistrationHint')}</p>
              </div>
              <Switch
                size="sm"
                aria-label={t('admin.users.allowRegistration')}
                isSelected={registrationAllowed}
                isDisabled={togglingReg}
                onChange={handleToggleRegistration}
              >
                <Switch.Control><Switch.Thumb /></Switch.Control>
              </Switch>
            </div>
          )}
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
      ) : users.length === 0 ? (
        <AdminEmptyState
          icon={Users}
          title={t('admin.users.emptyTitle')}
          description={hasFilters ? t('admin.users.emptyFilteredDesc') : t('admin.users.emptyDesc')}
          action={hasFilters ? (
            <Button size="sm" variant="secondary" onPress={clearFilters}>
              {t('admin.common.clearFilters')}
            </Button>
          ) : (
            <Button size="sm" onPress={openCreate}>
              <Plus size={14} />
              {t('admin.users.create')}
            </Button>
          )}
        />
      ) : (
        <div className={`transition-opacity ${refreshing ? 'opacity-60' : 'opacity-100'}`}>
          <Table>
            <Table.ScrollContainer className="max-h-[62vh] overflow-auto">
              <Table.Content aria-label={t('admin.sections.users')} className="min-w-[780px]">
                <Table.Header className="sticky top-0 z-10">
                  <Table.Column isRowHeader>{t('admin.users.colUser')}</Table.Column>
                  <Table.Column>{t('admin.users.colProvider')}</Table.Column>
                  <Table.Column>{t('admin.users.colRoles')}</Table.Column>
                  <Table.Column>{t('admin.users.colStatus')}</Table.Column>
                  <Table.Column>{t('admin.users.colDept')}</Table.Column>
                  <Table.Column className="text-end">{t('admin.users.colActions')}</Table.Column>
                </Table.Header>
                <Table.Body>
                  {users.map((u) => {
                    const provider = PROVIDER_CHIP[u.auth_provider] || PROVIDER_CHIP.local;
                    const isLocal = u.auth_provider === 'local' || !u.auth_provider;
                    return (
                      <Table.Row key={u.id} id={u.id}>
                        <Table.Cell>
                          <div className="flex items-center gap-2.5">
                            <UserAvatar user={u} size="xs" />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{u.display_name}</p>
                              <p className="truncate text-xs text-muted">{u.email || `@${u.username}`}</p>
                            </div>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft" color={provider.color}>
                            {t(`admin.users.${provider.key}`, provider.key.toUpperCase())}
                          </Chip>
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex flex-wrap gap-1">
                            {(u.roles || []).map((r) => (
                              <Chip key={r} size="sm" variant="soft">{r}</Chip>
                            ))}
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft" color={STATUS_CHIP_COLOR[u.status || ''] || 'default'}>
                            {t(`admin.users.status.${u.status}`, u.status || '')}
                          </Chip>
                        </Table.Cell>
                        <Table.Cell className="text-muted">{u.department || '—'}</Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center justify-end gap-1">
                            <Tooltip delay={0}>
                              <Button
                                size="sm"
                                variant="ghost"
                                isIconOnly
                                aria-label={t('admin.users.edit')}
                                onPress={() => openEdit(u)}
                              >
                                <Pencil size={14} />
                              </Button>
                              <Tooltip.Content><p>{t('admin.users.edit')}</p></Tooltip.Content>
                            </Tooltip>

                            {isLocal && (
                              <Tooltip delay={0}>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  isIconOnly
                                  aria-label={t('admin.users.resetPassword')}
                                  onPress={() => {
                                    setResetUser(u);
                                    setResetPw('');
                                    setShowResetPw(false);
                                    setResetError(null);
                                  }}
                                >
                                  <KeyRound size={14} />
                                </Button>
                                <Tooltip.Content><p>{t('admin.users.resetPassword')}</p></Tooltip.Content>
                              </Tooltip>
                            )}

                            <Tooltip delay={0}>
                              <Button
                                size="sm"
                                variant="ghost"
                                isIconOnly
                                className="text-danger hover:bg-danger-soft"
                                aria-label={t('admin.users.delete')}
                                onPress={() => handleDelete(u)}
                              >
                                <Trash2 size={14} />
                              </Button>
                              <Tooltip.Content><p>{t('admin.users.delete')}</p></Tooltip.Content>
                            </Tooltip>
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        </div>
      )}

      {!initialLoading && hasMore && (
        <div className="flex justify-center">
          <Button variant="secondary" isPending={loadingMore} onPress={loadMore}>
            {t('admin.users.loadMore')}
          </Button>
        </div>
      )}

      <UserFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('admin.users.createTitle')}
        form={form}
        setForm={setForm}
        roles={roles}
        toggleRole={toggleRole}
        onSave={handleCreate}
        busy={busy}
        modalError={modalError}
        isCreate
        t={t}
      />

      <UserFormModal
        open={!!editUser}
        onClose={() => setEditUser(null)}
        title={t('admin.users.editTitle')}
        form={form}
        setForm={setForm}
        roles={roles}
        toggleRole={toggleRole}
        onSave={handleUpdate}
        busy={busy}
        modalError={modalError}
        editUser={editUser}
        onAvatarUpdated={(updated) => {
          setEditUser(updated);
          setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        }}
        t={t}
      />

      {/* Reset password modal */}
      <Modal isOpen={!!resetUser} onOpenChange={(o) => { if (!o) setResetUser(null); }}>
        <Modal.Backdrop variant="blur">
          <Modal.Container placement="center" size="sm">
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Icon className="bg-accent-soft echo-accent-fg">
                  <KeyRound size={18} />
                </Modal.Icon>
                <Modal.Heading>{t('admin.users.resetPasswordTitle')}</Modal.Heading>
                <Modal.CloseTrigger className="z-10" />
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <p className="text-sm text-muted">
                  {t('admin.users.resetPasswordFor', { name: resetUser?.display_name || '' })}
                </p>
                {resetError && <AdminErrorBanner message={resetError} />}
                <AdminTextField label={t('admin.users.newPassword')}>
                  <InputGroup.Input
                    type={showResetPw ? 'text' : 'password'}
                    value={resetPw}
                    onChange={(e) => { setResetPw(e.target.value); setResetError(null); }}
                    autoComplete="new-password"
                    autoFocus
                  />
                  <InputGroup.Suffix>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label={showResetPw ? t('admin.users.hidePassword') : t('admin.users.showPassword')}
                      className="h-6 w-6 min-w-0"
                      onPress={() => setShowResetPw((v) => !v)}
                    >
                      {showResetPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </Button>
                  </InputGroup.Suffix>
                </AdminTextField>
                <PasswordStrength password={resetPw} />
                {resetPw.length > 0 && resetPw.length < 8 && (
                  <p className="text-xs text-muted">{t('admin.users.passwordMinError')}</p>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="ghost" onPress={() => setResetUser(null)}>{t('common.cancel')}</Button>
                <Button isPending={resetting} isDisabled={resetPw.length < 8} onPress={handleResetPassword}>
                  {t('admin.users.resetPassword')}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}

function UserFormModal({
  open,
  onClose,
  title,
  form,
  setForm,
  roles,
  toggleRole,
  onSave,
  busy,
  modalError,
  isCreate,
  editUser,
  onAvatarUpdated,
  t,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  form: UserFormState;
  setForm: (form: UserFormState) => void;
  roles: RoleResponse[];
  toggleRole: (name: string) => void;
  onSave: () => void;
  busy: boolean;
  modalError: string | null;
  isCreate?: boolean;
  editUser?: AdminUserResponse | null;
  onAvatarUpdated?: (updated: AdminUserResponse) => void;
  t: TFunc;
}) {
  const confirm = useConfirm();
  const update = (key: keyof UserFormState) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value });

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const cropObjectUrlRef = useRef<string | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [disabling2fa, setDisabling2fa] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [cropFileName, setCropFileName] = useState('avatar.jpg');
  const [inviteAvailable, setInviteAvailable] = useState(false);
  const [resendingInvite, setResendingInvite] = useState(false);
  const [showCreatePw, setShowCreatePw] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    authApi.passwordResetStatus()
      .then(({ data }) => { if (alive) setInviteAvailable(data.available); })
      .catch(() => {});
    return () => { alive = false; };
  }, [open]);

  useEffect(() => {
    if (open && editUser) {
      setAvatarPreview(editUser.avatar_url || null);
      setTotpEnabled(!!editUser.totp_enabled);
    }
    if (!open) {
      setAvatarPreview(null);
      setTotpEnabled(false);
      setShowCreatePw(false);
      setCropOpen(false);
      setCropImageSrc(null);
      if (cropObjectUrlRef.current) {
        URL.revokeObjectURL(cropObjectUrlRef.current);
        cropObjectUrlRef.current = null;
      }
    }
  }, [open, editUser]);

  useEffect(() => () => {
    if (cropObjectUrlRef.current) URL.revokeObjectURL(cropObjectUrlRef.current);
  }, []);

  const closeCropModal = () => {
    setCropOpen(false);
    setCropImageSrc(null);
    if (cropObjectUrlRef.current) {
      URL.revokeObjectURL(cropObjectUrlRef.current);
      cropObjectUrlRef.current = null;
    }
  };

  const handleResendInvite = async () => {
    if (!editUser) return;
    setResendingInvite(true);
    try {
      await adminApi.resendInvite(editUser.id);
      toast.success(t('admin.users.inviteSent', { email: editUser.email }));
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : t('admin.users.inviteError'));
    } finally {
      setResendingInvite(false);
    }
  };

  const handleAvatarPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editUser?.id) return;
    if (cropObjectUrlRef.current) URL.revokeObjectURL(cropObjectUrlRef.current);
    const objectUrl = URL.createObjectURL(file);
    cropObjectUrlRef.current = objectUrl;
    setCropFileName(file.name || 'avatar.jpg');
    setCropImageSrc(objectUrl);
    setCropOpen(true);
  };

  const handleAvatarCropConfirm = async (file: File) => {
    if (!editUser?.id) return;
    setAvatarLoading(true);
    try {
      const { data } = await adminApi.uploadUserAvatar(editUser.id, file);
      setAvatarPreview(data.avatar_url || null);
      onAvatarUpdated?.(data);
      toast.success(t('admin.users.avatarUpdated'));
      closeCropModal();
    } catch (err) {
      toast.danger((err instanceof Error && err.message) || t('admin.users.avatarError'));
    } finally {
      setAvatarLoading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!editUser?.id || !avatarPreview) return;
    setAvatarLoading(true);
    try {
      const { data } = await adminApi.removeUserAvatar(editUser.id);
      setAvatarPreview(null);
      onAvatarUpdated?.({ ...data, avatar_url: undefined });
      toast.success(t('admin.users.avatarRemoved'));
    } catch (err) {
      toast.danger((err instanceof Error && err.message) || t('admin.users.avatarError'));
    } finally {
      setAvatarLoading(false);
    }
  };

  const handleDisable2fa = async () => {
    if (!editUser?.id || !totpEnabled) return;
    const ok = await confirm({
      status: 'danger',
      title: t('admin.users.disable2faTitle'),
      message: t('admin.users.disable2faConfirm', {
        name: editUser.display_name || editUser.username,
      }),
      confirmLabel: t('admin.users.disable2fa'),
    });
    if (!ok) return;

    setDisabling2fa(true);
    try {
      const { data } = await adminApi.disableUser2fa(editUser.id);
      setTotpEnabled(false);
      onAvatarUpdated?.({ ...data, totp_enabled: false });
      toast.success(t('admin.users.disable2faSuccess', {
        name: editUser.display_name || editUser.username,
      }));
    } catch (err) {
      toast.danger((err instanceof Error && err.message) || t('admin.users.disable2faError'));
    } finally {
      setDisabling2fa(false);
    }
  };

  const hasUploadedAvatar = Boolean(avatarPreview && avatarPreview.trim());
  const avatarUser = editUser
    ? {
        ...editUser,
        display_name: form.display_name || editUser.display_name,
        avatar_url: avatarPreview,
      }
    : null;

  return (
    <>
      <Modal isOpen={open} onOpenChange={(o) => { if (!o) onClose(); }}>
        <Modal.Backdrop variant="blur">
          <Modal.Container placement="center" size="lg" scroll="inside">
            <Modal.Dialog className="sm:max-w-xl">
              <Modal.Header>
                <Modal.Icon className="bg-accent-soft echo-accent-fg">
                  {isCreate ? <Plus size={18} /> : <Pencil size={18} />}
                </Modal.Icon>
                <Modal.Heading>{title}</Modal.Heading>
                <Modal.CloseTrigger className="z-10" />
              </Modal.Header>

              <Modal.Body className="flex flex-col gap-4">
                {modalError && <AdminErrorBanner message={modalError} />}

                {/* Edit-only immediate account actions strip (clearly separated from Save-deferred fields) */}
                {!isCreate && avatarUser && editUser && (
                  <div className="flex flex-col gap-3 rounded-xl border border-separator bg-default/40 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative size-11 shrink-0 overflow-hidden rounded-full">
                          <UserAvatar user={avatarUser} size="md" />
                          <label
                            htmlFor="admin-user-avatar-input"
                            className={[
                              'absolute inset-0 z-10 flex cursor-pointer items-center justify-center rounded-full bg-black/50 transition-opacity',
                              avatarLoading ? 'opacity-100' : 'opacity-0 hover:opacity-100 focus-within:opacity-100',
                            ].join(' ')}
                            aria-label={t('admin.users.changeAvatar')}
                          >
                            {avatarLoading ? <Spinner size="sm" /> : <Camera size={14} className="text-white" />}
                          </label>
                          <input
                            id="admin-user-avatar-input"
                            ref={avatarInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="sr-only"
                            disabled={avatarLoading}
                            onChange={handleAvatarPick}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">{avatarUser.display_name}</p>
                          <p className="truncate text-xs text-muted">@{editUser.username}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          isDisabled={avatarLoading}
                          onPress={() => avatarInputRef.current?.click()}
                        >
                          <Camera size={13} />
                          {t('admin.users.changeAvatar')}
                        </Button>
                        {hasUploadedAvatar && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-danger hover:bg-danger-soft"
                            isDisabled={avatarLoading}
                            onPress={handleRemoveAvatar}
                          >
                            <Trash2 size={13} />
                            {t('admin.users.removeAvatar')}
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-separator pt-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <Chip size="sm" variant="soft" color={totpEnabled ? 'success' : 'default'}>
                          {totpEnabled ? <ShieldCheck size={12} className="mr-1 inline" /> : <ShieldOff size={12} className="mr-1 inline" />}
                          2FA · {totpEnabled ? t('admin.users.twoFactorEnabled') : t('admin.users.twoFactorDisabled')}
                        </Chip>
                        {totpEnabled && (
                          <Button
                            size="sm"
                            variant="danger-soft"
                            isPending={disabling2fa}
                            onPress={handleDisable2fa}
                          >
                            {t('admin.users.disable2fa')}
                          </Button>
                        )}
                      </div>

                      {inviteAvailable && editUser.email && (
                        <Button
                          size="sm"
                          variant="secondary"
                          isPending={resendingInvite}
                          onPress={handleResendInvite}
                        >
                          <Mail size={13} />
                          {t('admin.users.resendInvite')}
                        </Button>
                      )}
                    </div>

                    <p className="text-[11px] text-muted">{t('admin.users.instantActionsHint')}</p>
                  </div>
                )}

                {/* Create-only credentials */}
                {isCreate && (
                  <>
                    <div className={form.send_invite ? '' : 'grid gap-3 sm:grid-cols-2'}>
                      <AdminTextField label={t('admin.users.username')}>
                        <InputGroup.Input
                          value={form.username || ''}
                          onChange={update('username')}
                          autoComplete="off"
                          autoFocus
                        />
                      </AdminTextField>
                      {!form.send_invite && (
                        <AdminTextField label={t('admin.users.password')}>
                          <InputGroup.Input
                            type={showCreatePw ? 'text' : 'password'}
                            value={form.password || ''}
                            onChange={update('password')}
                            autoComplete="new-password"
                          />
                          <InputGroup.Suffix>
                            <Button
                              isIconOnly
                              size="sm"
                              variant="ghost"
                              aria-label={showCreatePw ? t('admin.users.hidePassword') : t('admin.users.showPassword')}
                              className="h-6 w-6 min-w-0"
                              onPress={() => setShowCreatePw((v) => !v)}
                            >
                              {showCreatePw ? <EyeOff size={14} /> : <Eye size={14} />}
                            </Button>
                          </InputGroup.Suffix>
                        </AdminTextField>
                      )}
                    </div>

                    {!form.send_invite && form.password && <PasswordStrength password={form.password} />}

                    {inviteAvailable && (
                      <div className="flex flex-col gap-1 rounded-xl border border-separator bg-default/40 px-3.5 py-2.5">
                        <Switch
                          size="sm"
                          isSelected={!!form.send_invite}
                          onChange={(v) => setForm({ ...form, send_invite: v })}
                        >
                          <Switch.Control><Switch.Thumb /></Switch.Control>
                          <Switch.Content>{t('admin.users.sendInvite')}</Switch.Content>
                        </Switch>
                        <p className="text-xs text-muted">{t('admin.users.sendInviteHint')}</p>
                      </div>
                    )}
                  </>
                )}

                {/* Editable profile fields in compact 2-col grid */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <AdminTextField label={t('admin.users.displayName')}>
                    <InputGroup.Input
                      value={form.display_name || ''}
                      onChange={update('display_name')}
                      autoFocus={!isCreate}
                    />
                  </AdminTextField>
                  <AdminTextField label={t('admin.users.email')}>
                    <InputGroup.Input
                      type="email"
                      value={form.email || ''}
                      onChange={update('email')}
                      autoComplete="off"
                    />
                  </AdminTextField>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <AdminTextField label={t('admin.users.department')}>
                    <InputGroup.Input
                      value={form.department || ''}
                      onChange={update('department')}
                    />
                  </AdminTextField>
                  <AdminTextField label={t('settings.jobTitle')}>
                    <InputGroup.Input
                      value={form.job_title || ''}
                      onChange={update('job_title')}
                    />
                  </AdminTextField>
                </div>

                {!isCreate && (
                  <AdminSelect
                    fullWidth
                    label={t('admin.users.statusLabel')}
                    ariaLabel={t('admin.users.statusLabel')}
                    value={form.status || 'active'}
                    onChange={(v) => setForm({ ...form, status: v as UserStatus })}
                    items={USER_STATUSES.map((s) => ({
                      id: s,
                      label: t(`admin.users.status.${s}`),
                    }))}
                  />
                )}

                {/* Roles with properly aligned HeroUI v3 Checkbox */}
                <div className="flex flex-col gap-2">
                  <Label>{t('admin.users.roles')}</Label>
                  <div className="flex flex-wrap gap-x-4 gap-y-2.5 rounded-xl border border-separator bg-default/40 p-3">
                    {roles.length === 0 ? (
                      <p className="text-xs text-muted">{t('common.loading')}</p>
                    ) : (
                      roles.map((r) => {
                        const selected = (form.role_names || []).includes(r.name);
                        return (
                          <Checkbox
                            key={r.id}
                            isSelected={selected}
                            onChange={() => toggleRole(r.name)}
                            className="items-center"
                          >
                            <Checkbox.Control className="border border-border">
                              <Checkbox.Indicator />
                            </Checkbox.Control>
                            <Checkbox.Content>
                              <Label className="cursor-pointer whitespace-nowrap text-sm font-normal text-foreground">
                                {r.display_name || r.name}
                              </Label>
                            </Checkbox.Content>
                          </Checkbox>
                        );
                      })
                    )}
                  </div>
                </div>
              </Modal.Body>

              <Modal.Footer>
                <Button variant="ghost" onPress={onClose}>{t('common.cancel')}</Button>
                <Button isPending={busy} onPress={onSave}>{t('common.save')}</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <AvatarCropModal
        isOpen={cropOpen}
        imageSrc={cropImageSrc}
        fileName={cropFileName}
        onClose={closeCropModal}
        onConfirm={handleAvatarCropConfirm}
        loading={avatarLoading}
      />
    </>
  );
}
