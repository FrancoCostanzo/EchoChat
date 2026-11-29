import { Suspense, lazy, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { Spinner } from '@heroui/react';
import { I18nProvider } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import App from './App';
import { AnimatedLogoMark } from './components/AppLogo';
import { needsServerSetup } from './lib/runtimeConfig';
import { useThemeStore } from './stores/themeStore';

// Sólo se carga en Electron y sólo la primera vez: en la web `needsServerSetup()`
// es siempre false y este chunk nunca se pide.
const ServerSetupPage = lazy(() => import('./pages/ServerSetupPage'));

function BootLoader() {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4">
      <div className="echo-glow-md flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl">
        <AnimatedLogoMark loop className="h-12" />
      </div>
      <Spinner size="lg" />
    </div>
  );
}

/**
 * Elige qué shell montar. Sin servidor configurado (primer arranque de la app
 * de escritorio) no hay API contra la que autenticarse, así que no se monta
 * `App`: nada de auth, sockets ni fetch de conversaciones.
 */
export default function Root() {
  const { i18n } = useTranslation();
  const initTheme = useThemeStore((s) => s.init);

  useEffect(() => initTheme(), [initTheme]);

  return (
    <I18nProvider locale={i18n.language}>
      <MotionConfig reducedMotion="user">
        {needsServerSetup() ? (
          <Suspense fallback={<BootLoader />}>
            <ServerSetupPage />
          </Suspense>
        ) : (
          <App />
        )}
      </MotionConfig>
    </I18nProvider>
  );
}
