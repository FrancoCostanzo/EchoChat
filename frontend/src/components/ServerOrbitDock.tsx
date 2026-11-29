import type { ComponentType } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Tooltip, toast } from '@heroui/react';
import {
  MessageSquare,
  Users,
  Bell,
  Settings,
  LogOut,
  Plus,
  Compass,
  Bookmark,
  Megaphone,
  Shield,
  Phone,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';
import { useChatStore } from '@/stores/chatStore';
import { useConfirm } from '@/components/ConfirmProvider';
import CanvasPanel from '@/components/CanvasPanel';
import { SPRING_BOUNCY } from '@/lib/motion';

/* ─────────────────────────────────────────────────────────
   ServerOrbitDock — floating nav dock (macOS-style). Active
   orb morphs circle → squircle with shared layoutId spring.
   Spec: docs/SPATIAL_CANVAS.md
   ───────────────────────────────────────────────────────── */

interface DockOrbProps {
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  label: string;
  onClick: () => void;
  active?: boolean;
  variant?: 'default' | 'danger' | 'brand';
  badge?: number;
  tooltipPlacement?: 'top' | 'right' | 'bottom' | 'left';
  layoutGroup: string;
}

function DockOrb({ icon: Icon, label, onClick, active, variant = 'default', badge = 0, tooltipPlacement = 'right', layoutGroup }: DockOrbProps) {
  const isDanger = variant === 'danger';
  const isBrand = variant === 'brand';

  const inactiveClass = isBrand
    ? 'bg-ink-800/90 echo-accent-fg group-hover:bg-accent group-hover:text-accent-foreground'
    : isDanger
      ? 'bg-ink-800/90 text-echo-dnd group-hover:bg-echo-dnd/80 group-hover:text-white'
      : 'bg-ink-800/90 text-ink-100 group-hover:bg-ink-600 group-hover:text-foreground';

  return (
    <Tooltip delay={300}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className="group relative flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl bg-transparent p-0"
      >
        {active ? (
          <motion.span
            layoutId={`orbit-active-${layoutGroup}`}
            transition={SPRING_BOUNCY}
            className="echo-grad-brand echo-glow-md pointer-events-none absolute inset-0 rounded-[24%]"
          />
        ) : (
          <span
            className={[
              'pointer-events-none absolute inset-0 transition-[border-radius,background-color,color,transform] duration-200 ease-[var(--ease-spring)]',
              // Usar 50% (misma unidad % que 28%) en lugar de rounded-full (calc(infinity * 1px) en Tailwind v4),
              // que con el overshoot de --ease-spring pasaba a valores negativos (0px = cuadrado) antes de redondear.
              'rounded-[50%] group-hover:rounded-[28%] group-active:scale-90',
              inactiveClass,
            ].join(' ')}
          />
        )}

        <span
          className={[
            'pointer-events-none relative z-10 flex items-center justify-center transition-transform duration-150 group-active:scale-90',
            active
              ? 'echo-on-accent'
              : isDanger
                ? 'text-echo-dnd group-hover:text-white'
                : isBrand
                  ? 'echo-accent-fg group-hover:text-accent-foreground'
                  : 'text-ink-100 group-hover:text-foreground',
          ].join(' ')}
        >
          <Icon size={20} strokeWidth={2.25} className="size-5 shrink-0" />
        </span>

        {badge > 0 && (
          <span className="pointer-events-none absolute -right-0.5 -top-0.5 z-20 flex h-5 min-w-5 items-center justify-center rounded-full bg-echo-dnd px-1 text-[10px] font-bold text-white ring-2 ring-ink-850">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
      <Tooltip.Content placement={tooltipPlacement}>
        <p className="text-xs font-semibold">{label}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}

interface ServerOrbitDockProps {
  orientation?: 'vertical' | 'bottom';
  glowColor?: string;
}

export default function ServerOrbitDock({
  orientation = 'vertical',
  glowColor,
}: ServerOrbitDockProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useAuthStore((s) => s.logout);
  const user = useAuthStore((s) => s.user);
  const confirm = useConfirm();
  const conversations = useChatStore((s) => s.conversations);

  const canAdmin = (user?.roles || []).includes('super_admin')
    || (user?.permissions || []).some((p) => p.startsWith('admin.'));

  const pathname = location.pathname;
  const isContacts = pathname.startsWith('/contacts');
  const isCalls = pathname.startsWith('/calls');
  const isChannels = pathname.startsWith('/channels');
  const isBroadcasts = pathname.startsWith('/broadcasts');
  const isSaved = pathname.startsWith('/saved');
  const isNotifications = pathname.startsWith('/notifications');
  const isSettings = pathname.startsWith('/settings');
  const isAdmin = pathname.startsWith('/admin');
  const isNew = pathname === '/chat/new';
  const isConversationOpen = pathname.startsWith('/chat/') && pathname !== '/chat/new';
  const brandActive = pathname === '/chat' || isConversationOpen;

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  const handleLogout = async () => {
    const ok = await confirm({
      status: 'warning',
      title: t('logout.confirmTitle'),
      message: t('logout.confirmMessage'),
      confirmLabel: t('sidebar.logout'),
    });
    if (!ok) return;
    await logout();
    toast.success(t('logout.success'));
    navigate('/login');
  };

  const isHorizontal = orientation === 'bottom';
  const tooltipPlacement = isHorizontal ? 'top' : 'right';

  const panelClass = isHorizontal
    ? 'flex max-w-[calc(100vw-1rem)] select-none flex-row items-center justify-start gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:justify-center'
    : 'flex max-h-full w-[76px] shrink-0 select-none flex-col items-center gap-2 px-2 py-3';

  const dockGlowStyle = brandActive && glowColor && !isHorizontal
    ? { boxShadow: `0 8px 32px ${glowColor}` }
    : undefined;

  const separator = (
    <div
      className={
        isHorizontal
          ? 'mx-0.5 h-7 w-px shrink-0 bg-ink-400/40'
          : 'my-0.5 h-px w-8 shrink-0 bg-ink-400/40'
      }
      aria-hidden
    />
  );

  return (
    <CanvasPanel
      as="nav"
      glass
      radius="xl"
      clip={false}
      accentGlow={brandActive && !isHorizontal}
      aria-label="Primary"
      className={panelClass}
      style={dockGlowStyle}
    >
      <DockOrb
        icon={MessageSquare}
        label={t('sidebar.chats')}
        onClick={() => navigate('/chat')}
        active={brandActive}
        variant="brand"
        badge={totalUnread}
        tooltipPlacement={tooltipPlacement}
        layoutGroup={orientation}
      />

      {separator}

      <div className={isHorizontal ? 'flex flex-row items-center gap-1' : 'flex flex-col items-center gap-2'}>
        <DockOrb
          icon={Plus}
          label={t('sidebar.newChat')}
          onClick={() => navigate('/chat/new')}
          active={isNew}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        <DockOrb
          icon={Users}
          label={t('sidebar.contacts')}
          onClick={() => navigate('/contacts')}
          active={isContacts}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        <DockOrb
          icon={Phone}
          label={t('sidebar.calls')}
          onClick={() => navigate('/calls')}
          active={isCalls}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        <DockOrb
          icon={Compass}
          label={t('sidebar.explore')}
          onClick={() => navigate('/channels')}
          active={isChannels}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        <DockOrb
          icon={Megaphone}
          label={t('sidebar.broadcasts')}
          onClick={() => navigate('/broadcasts')}
          active={isBroadcasts}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        <DockOrb
          icon={Bookmark}
          label={t('sidebar.saved')}
          onClick={() => navigate('/saved')}
          active={isSaved}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
      </div>

      {separator}

      <div className={isHorizontal ? 'flex flex-row items-center gap-1' : 'flex flex-col items-center gap-2'}>
        <DockOrb
          icon={Bell}
          label={t('sidebar.notifications')}
          onClick={() => navigate('/notifications')}
          active={isNotifications}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        {canAdmin && (
          <DockOrb
            icon={Shield}
            label={t('sidebar.admin')}
            onClick={() => navigate('/admin')}
            active={isAdmin}
            tooltipPlacement={tooltipPlacement}
            layoutGroup={orientation}
          />
        )}

        <DockOrb
          icon={Settings}
          label={t('sidebar.settings')}
          onClick={() => navigate('/settings')}
          active={isSettings}
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
        <DockOrb
          icon={LogOut}
          label={t('sidebar.logout')}
          onClick={handleLogout}
          variant="danger"
          tooltipPlacement={tooltipPlacement}
          layoutGroup={orientation}
        />
      </div>
    </CanvasPanel>
  );
}
