import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Input, Popover, toast } from '@heroui/react';
import {
  BellOff,
  CalendarClock,
  Check,
  Clock,
  MinusCircle,
  User as UserIcon,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import UserAvatar from '@/components/UserAvatar';
import { usersApi } from '@/lib/endpoints';
import { useAuthStore } from '@/stores/authStore';

const PRESENCE_OPTIONS = [
  { key: 'online', dotClass: 'bg-success', icon: Wifi },
  { key: 'away', dotClass: 'bg-warning', icon: Clock },
  { key: 'busy', dotClass: 'bg-danger', icon: MinusCircle },
  { key: 'dnd', dotClass: 'bg-danger', icon: BellOff },
  { key: 'offline', dotClass: 'bg-muted', icon: WifiOff },
] as const;

export default function PresenceQuickMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState(user?.presence_message || '');

  const currentPresence = user?.preferred_presence || user?.presence || 'online';

  useEffect(() => {
    if (open) {
      setStatusText(user?.presence_message || '');
    }
  }, [open, user?.presence_message]);

  const handleSelectPresence = async (next: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await usersApi.updatePresence(next);
      updateUser({
        presence: data.presence,
        preferred_presence: data.preferred_presence,
        presence_message: data.presence_message,
        away_until: data.away_until,
        auto_reply_enabled: data.auto_reply_enabled,
      });
      setOpen(false);
    } catch (err) {
      toast.danger((err instanceof Error && err.message) || t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStatusText = async (nextValue?: string) => {
    if (busy) return;
    const trimmed = (nextValue ?? statusText).trim();
    const payload = trimmed || null;
    if (payload === (user?.presence_message || null)) return;
    setBusy(true);
    try {
      const { data } = await usersApi.updateProfile({ presence_message: payload });
      updateUser({ presence_message: data.presence_message });
      setStatusText(data.presence_message || '');
    } catch (err) {
      toast.danger((err instanceof Error && err.message) || t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Popover.Trigger className="min-w-0 flex-1">
        <Button
          variant="ghost"
          className="flex h-auto w-full min-w-0 items-center justify-start gap-2 rounded-md px-1 py-1 transition-colors hover:bg-ink-800"
          aria-label={t('settings.selectStatus')}
        >
          <UserAvatar user={user} size="sm" showStatus />
          <div className="min-w-0 flex-1 text-left">
            <p className="truncate text-[13px] font-semibold leading-tight">{user?.display_name}</p>
            <p className="truncate text-[11px] text-ink-200">
              {user?.presence_message || t(`settings.presenceOptions.${user?.presence || 'online'}`)}
            </p>
          </div>
        </Button>
      </Popover.Trigger>

      <Popover.Content placement="top start" offset={10} className="w-72 p-0">
        <Popover.Dialog className="flex flex-col gap-2.5 p-3">
          {/* Header compacto con identidad */}
          <div className="flex items-center gap-2.5 border-b border-(--panel-border) pb-2.5">
            <UserAvatar user={user} size="sm" showStatus />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-tight text-foreground">
                {user?.display_name}
              </p>
              <p className="truncate text-[11px] text-ink-300">@{user?.username}</p>
            </div>
          </div>

          {/* Lista de estados 1-click */}
          <div className="flex flex-col gap-0.5">
            {PRESENCE_OPTIONS.map(({ key, dotClass, icon: Icon }) => {
              const selected = currentPresence === key;
              const hintKey =
                key === 'dnd'
                  ? 'settings.presenceHints.dnd'
                  : key === 'offline'
                    ? 'settings.presenceHints.offline'
                    : null;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSelectPresence(key)}
                  className={[
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                    selected
                      ? 'bg-accent/14 text-foreground'
                      : 'text-ink-100 hover:bg-ink-750/70',
                  ].join(' ')}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
                  <Icon size={14} className="shrink-0 text-ink-200" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-tight">
                      {t(`settings.presenceOptions.${key}`)}
                    </span>
                    {hintKey && (
                      <span className="block text-[10.5px] leading-tight text-ink-300">
                        {t(hintKey)}
                      </span>
                    )}
                  </span>
                  {selected && <Check size={14} className="shrink-0 text-accent" />}
                </button>
              );
            })}
          </div>

          {/* Mensaje de estado rápido */}
          <div className="flex flex-col gap-1.5 border-t border-(--panel-border) pt-2.5">
            <div className="flex items-center gap-1.5">
              <Input
                fullWidth
                variant="secondary"
                value={statusText}
                maxLength={200}
                disabled={busy}
                placeholder={t('settings.customStatusPlaceholder')}
                onChange={(e) => setStatusText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSaveStatusText();
                  }
                }}
              />
              {statusText && (
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  isDisabled={busy}
                  aria-label={t('common.clear')}
                  onPress={() => void handleSaveStatusText('')}
                >
                  <X size={14} />
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                isDisabled={busy || statusText.trim() === (user?.presence_message || '')}
                onPress={() => void handleSaveStatusText()}
              >
                {t('common.save')}
              </Button>
            </div>
          </div>

          {/* Accesos directos a ausencia programada y perfil */}
          <div className="flex items-center justify-between gap-1 border-t border-(--panel-border) pt-2">
            <Button
              size="sm"
              variant="ghost"
              className="flex-1 justify-start gap-1.5 px-2 text-xs text-ink-200"
              onPress={() => {
                setOpen(false);
                void navigate('/settings/presence');
              }}
            >
              <CalendarClock size={13} />
              {t('settings.scheduleAway')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="justify-start gap-1.5 px-2 text-xs text-ink-200"
              onPress={() => {
                setOpen(false);
                void navigate('/settings/profile');
              }}
            >
              <UserIcon size={13} />
              {t('settings.profileTab')}
            </Button>
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
