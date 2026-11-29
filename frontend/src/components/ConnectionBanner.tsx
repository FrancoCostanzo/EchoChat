import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '@heroui/react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getConnectionState,
  reconnectSocket,
  subscribeConnectionState,
  type SocketConnectionState,
} from '@/lib/socket';
import { SPRING_SOFT } from '@/lib/motion';

/**
 * Píldora flotante Lienzo Espacial cuando se pierde conexión con el servidor
 * (tanto en web como en Desktop). Evita el "silencio" ante caídas de red o VPN.
 */
export default function ConnectionBanner() {
  const { t } = useTranslation();
  const [state, setState] = useState<SocketConnectionState>(() => getConnectionState());

  useEffect(() => subscribeConnectionState(setState), []);

  const visible = state === 'reconnecting' || state === 'disconnected';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.96 }}
          transition={SPRING_SOFT}
          className="pointer-events-none fixed inset-x-0 top-10 z-50 flex justify-center px-4"
        >
          <div className="echo-glass-strong pointer-events-auto flex items-center gap-2.5 rounded-full border border-warning/35 px-3.5 py-1.5 text-xs font-medium text-foreground">
            <WifiOff size={14} className="shrink-0 text-warning" />
            <span>
              {state === 'reconnecting' ? t('connection.reconnecting') : t('connection.offline')}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onPress={reconnectSocket}
              className="h-6 min-w-0 gap-1 rounded-full px-2 text-xs font-semibold text-foreground hover:bg-ink-750"
            >
              <RefreshCw size={12} />
              {t('connection.retry')}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
