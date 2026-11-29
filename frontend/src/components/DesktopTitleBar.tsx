import { isElectron, getServerUrl } from '@/lib/runtimeConfig';

function hostFromUrl(raw: string): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return null;
  }
}

/**
 * Barra superior arrastrable para la app de escritorio (Electron).
 *
 * En la web no renderiza nada. En Electron convive con `titleBarOverlay`
 * (Windows/Linux, botones a la derecha) y `hiddenInset` (macOS, semáforo a la
 * izquierda), manteniendo el Lienzo Espacial continuo hasta el borde superior.
 */
export default function DesktopTitleBar() {
  if (!isElectron()) return null;

  const isMac = window.electronAPI?.platform === 'darwin';
  const serverHost = hostFromUrl(getServerUrl());

  return (
    <header
      className={[
        'echo-drag relative z-30 flex h-[34px] shrink-0 items-center justify-between text-ink-200',
        isMac ? 'pl-20 pr-4' : 'pl-3.5 pr-36',
      ].join(' ')}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="echo-display text-[12px] font-semibold tracking-tight text-ink-100">
          EchoChat
        </span>
        {serverHost && (
          <span className="truncate rounded-md bg-ink-800/70 px-1.5 py-0.5 text-[10px] font-medium text-ink-200 ring-1 ring-inset ring-[var(--panel-border)]">
            {serverHost}
          </span>
        )}
      </div>
    </header>
  );
}
