import { useMemo, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { Button } from '@heroui/react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  HardDrive,
  Plug,
  ScrollText,
  Settings,
  Shield,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import MonitoreoDashboard from '@/components/monitoring/MonitoreoDashboard';
import { useAdminAccess, type TFunc } from '@/components/admin/AdminPrimitives';
import UsersTab from '@/components/admin/UsersTab';
import IntegrationsTab from '@/components/admin/IntegrationsTab';
import SettingsTab from '@/components/admin/SettingsTab';
import AuditTab from '@/components/admin/AuditTab';
import StorageTab from '@/components/admin/StorageTab';

const ENTRY_EASE = [0.34, 1.2, 0.64, 1] as const;

function MonitoringTab() {
  return <MonitoreoDashboard />;
}

const SECTION_COMPONENTS: Record<string, (props: { t: TFunc }) => ReactNode> = {
  users: UsersTab,
  integrations: IntegrationsTab,
  settings: SettingsTab,
  audit: AuditTab,
  storage: StorageTab,
  monitoring: MonitoringTab,
};

/** Card-oriented pages stay readable inside max-w-5xl; dense tables/dashboards get wider space. */
const COMPACT_WIDTH_SECTIONS = new Set(['integrations', 'settings']);

const MOBILE_ADMIN_NAV: { id: string; icon: LucideIcon }[] = [
  { id: 'users', icon: Users },
  { id: 'integrations', icon: Plug },
  { id: 'settings', icon: Settings },
  { id: 'audit', icon: ScrollText },
  { id: 'storage', icon: HardDrive },
  { id: 'monitoring', icon: Activity },
];

export default function AdminPage() {
  const { section } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const access = useAdminAccess();
  const prefersReducedMotion = useReducedMotion();

  const allowedSections = useMemo(() => {
    const list: string[] = [];
    if (access.canUsers) list.push('users');
    if (access.canIntegrations) list.push('integrations');
    if (access.canSettings) list.push('settings');
    if (access.canAudit) list.push('audit');
    if (access.canStorage) list.push('storage');
    if (access.canMonitoring) list.push('monitoring');
    return list;
  }, [access]);

  if (!access.canAccess) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <AlertCircle size={40} className="text-muted" />
        <p className="text-sm text-muted">{t('admin.noAccess')}</p>
        <Button variant="secondary" onPress={() => navigate('/chat')}>{t('admin.backToChat')}</Button>
      </div>
    );
  }

  if (!section || !allowedSections.includes(section)) {
    return <Navigate to={`/admin/${allowedSections[0]}`} replace />;
  }

  const mobileNav = MOBILE_ADMIN_NAV.filter((n) => allowedSections.includes(n.id));
  const SectionComp = SECTION_COMPONENTS[section];
  const widthClass = COMPACT_WIDTH_SECTIONS.has(section) ? 'max-w-5xl' : 'max-w-[1440px]';

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Mobile / tablet header (<1024px) */}
      <div className="echo-chat-bg relative z-10 flex shrink-0 items-center gap-2.5 border-b border-separator px-3 py-2.5 lg:hidden">
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label={t('admin.backToChat')}
          onPress={() => navigate('/chat')}
        >
          <ArrowLeft size={16} />
        </Button>
        <Shield size={16} className="echo-accent-fg shrink-0" />
        <div className="min-w-0">
          <h2 className="echo-display truncate text-base font-semibold leading-tight text-foreground">
            {t('admin.title')} · {t(`admin.sections.${section}`)}
          </h2>
        </div>
      </div>

      {/* Mobile / tablet tab nav with accessible touch height */}
      <div className="echo-chat-bg relative z-10 flex shrink-0 gap-1.5 overflow-x-auto border-b border-separator px-3 py-2 lg:hidden">
        {mobileNav.map(({ id, icon: Icon }) => (
          <Button
            key={id}
            variant="ghost"
            onPress={() => navigate(`/admin/${id}`)}
            className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium ${
              section === id ? 'bg-accent-soft echo-accent-fg' : 'text-muted hover:bg-default'
            }`}
          >
            <Icon size={14} />
            {t(`admin.sections.${id}`)}
          </Button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <AnimatePresence mode="wait">
          <motion.div
            key={section}
            initial={prefersReducedMotion ? false : { opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, x: -10 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: ENTRY_EASE }}
            className={`mx-auto w-full ${widthClass} px-4 pb-24 pt-4 md:px-6 md:pt-6 lg:pb-8`}
          >
            {/* Section header (visible on all viewports, compact on mobile) */}
            <div className="mb-5">
              <h1 className="echo-display text-xl font-semibold text-foreground lg:text-2xl">
                {t(`admin.sections.${section}`)}
              </h1>
              <p className="mt-0.5 text-xs text-muted lg:text-sm">
                {t(`admin.descriptions.${section}`)}
              </p>
            </div>

            {SectionComp && <SectionComp t={t} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
