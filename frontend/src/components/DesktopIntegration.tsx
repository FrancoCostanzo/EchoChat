import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from '@heroui/react';
import { useAuthStore } from '@/stores/authStore';
import { useChatStore } from '@/stores/chatStore';
import { useNotificationStore } from '@/stores/notificationStore';
import { usersApi } from '@/lib/endpoints';
import ScreenPicker from '@/components/ScreenPicker';
import {
  onDesktopTrayPresenceSelect,
  onOpenConversation,
  onSsoResult,
  onUpdateReady,
  restartToUpdate,
  setDesktopBadge,
  setDesktopMenuLabels,
  setDesktopTrayLabels,
  setDesktopTrayPresence,
  watchWindowFocus,
} from '@/lib/desktop';

/**
 * Ata la app al escritorio: bandeja, contador de no leídos, foco de la ventana
 * y click en las notificaciones nativas.
 *
 * No renderiza nada y en la web todas sus llamadas son no-op, así que se monta
 * incondicionalmente en vez de envolverlo en un `isElectron()`.
 */
export default function DesktopIntegration() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const loginWithToken = useAuthStore((s) => s.loginWithToken);
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);

  const totalUnread = useChatStore((s) =>
    s.conversations.reduce((total, c) => total + (c.unread_count || 0), 0),
  );
  const badgeEnabled = useNotificationStore((s) => s.settings?.badge_enabled ?? true);

  // El main no tiene i18n: las etiquetas del tray y del menú se le mandan
  // desde acá, y se vuelven a mandar cuando el usuario cambia de idioma.
  useEffect(() => {
    setDesktopTrayLabels({
      open: t('desktop.tray.open'),
      muteNotifications: t('desktop.tray.mute'),
      autoLaunch: t('desktop.tray.autoLaunch'),
      changeServer: t('desktop.tray.changeServer'),
      quit: t('desktop.tray.quit'),
      tooltip: t('desktop.tray.tooltip'),
      status: t('settings.status'),
      statusOptions: {
        online: t('settings.presenceOptions.online'),
        away: t('settings.presenceOptions.away'),
        busy: t('settings.presenceOptions.busy'),
        dnd: t('settings.presenceOptions.dnd'),
        offline: t('settings.presenceOptions.offline'),
      },
    });

    setDesktopMenuLabels({
      edit: t('desktop.menu.edit'),
      undo: t('desktop.menu.undo'),
      redo: t('desktop.menu.redo'),
      cut: t('desktop.menu.cut'),
      copy: t('desktop.menu.copy'),
      paste: t('desktop.menu.paste'),
      selectAll: t('desktop.menu.selectAll'),
      hide: t('desktop.menu.hide'),
      hideOthers: t('desktop.menu.hideOthers'),
      unhide: t('desktop.menu.unhide'),
      quit: t('desktop.menu.quit'),
      window: t('desktop.menu.window'),
      minimize: t('desktop.menu.minimize'),
      close: t('desktop.menu.close'),
    });
  }, [t, i18n.language]);

  useEffect(() => watchWindowFocus(), []);

  // Sincroniza el estado de presencia actual con el submenú de bandeja.
  useEffect(() => {
    const active = user?.preferred_presence || user?.presence || 'online';
    setDesktopTrayPresence(active);
  }, [user?.preferred_presence, user?.presence]);

  // Permite cambiar el estado directamente desde el ícono de bandeja del SO.
  useEffect(
    () =>
      onDesktopTrayPresenceSelect((presence) => {
        if (!useAuthStore.getState().user) return;
        usersApi
          .updatePresence(presence)
          .then(({ data }) => {
            updateUser({
              presence: data.presence,
              preferred_presence: data.preferred_presence,
              presence_message: data.presence_message,
              away_until: data.away_until,
              auto_reply_enabled: data.auto_reply_enabled,
            });
          })
          .catch(() => {
            toast.danger(t('common.error'));
          });
      }),
    [updateUser, t],
  );

  useEffect(
    () => onOpenConversation((conversationId) => navigate(`/chat/${conversationId}`)),
    [navigate],
  );

  useEffect(() => {
    const count = badgeEnabled ? totalUnread : 0;
    setDesktopBadge(count, t('desktop.unreadBadge', { count }));
  }, [totalUnread, badgeEnabled, t]);

  // La actualización ya se descargó sola; sólo falta reiniciar. El aviso no
  // caduca (`timeout: 0`) pero tampoco fuerza nada: reiniciar en medio de una
  // conversación sería peor que esperar.
  useEffect(
    () => onUpdateReady((version) => {
      toast.info(t('desktop.update.ready'), {
        description: t('desktop.update.version', { version }),
        timeout: 0,
        actionProps: {
          children: t('desktop.update.restart'),
          onPress: () => restartToUpdate(),
        },
      });
    }),
    [t],
  );

  // El SSO se abrió en el navegador del sistema y el token vuelve por el deep
  // link `echochat://` (ver desktop/src/main/deepLink.ts).
  useEffect(
    () => onSsoResult((result) => {
      if (!result.token) {
        void navigate('/login?sso_error=1', { replace: true });
        return;
      }
      loginWithToken(result.token)
        .then(() => navigate('/chat', { replace: true }))
        .catch(() => navigate('/login?sso_error=1', { replace: true }));
    }),
    [loginWithToken, navigate],
  );

  return <ScreenPicker />;
}
