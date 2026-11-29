import { powerMonitor } from 'electron';
import { getMainWindow } from './window';

/**
 * Integra la presencia con el sistema operativo mediante `powerMonitor`:
 * - Mientras la PC tenga actividad (< 60s idle), avisa `active` al renderer
 *   aunque la ventana esté minimizada en la bandeja (evita falsos "Ausente").
 * - Al bloquear pantalla, suspender o superar 5 min de inactividad del SO,
 *   avisa `idle` para pasar a auto-away de inmediato.
 */

const POLL_INTERVAL_MS = 30_000;
const ACTIVE_THRESHOLD_SECONDS = 60;
const IDLE_THRESHOLD_SECONDS = 300;

let pollTimer: NodeJS.Timeout | null = null;
let lastNotifiedIdle = false;
let initialized = false;

function sendActivity(state: 'active' | 'idle'): void {
  const win = getMainWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send('presence:system-activity', state);
}

const onIdleEvent = () => {
  lastNotifiedIdle = true;
  sendActivity('idle');
};

const onActiveEvent = () => {
  lastNotifiedIdle = false;
  sendActivity('active');
};

export function initPowerMonitor(): void {
  if (initialized) return;
  initialized = true;

  powerMonitor.on('lock-screen', onIdleEvent);
  powerMonitor.on('suspend', onIdleEvent);
  powerMonitor.on('unlock-screen', onActiveEvent);
  powerMonitor.on('resume', onActiveEvent);

  pollTimer = setInterval(() => {
    const idleSeconds = powerMonitor.getSystemIdleTime();
    if (idleSeconds < ACTIVE_THRESHOLD_SECONDS) {
      lastNotifiedIdle = false;
      sendActivity('active');
    } else if (idleSeconds >= IDLE_THRESHOLD_SECONDS && !lastNotifiedIdle) {
      lastNotifiedIdle = true;
      sendActivity('idle');
    }
  }, POLL_INTERVAL_MS);
}

export function destroyPowerMonitor(): void {
  if (!initialized) return;
  initialized = false;

  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  powerMonitor.removeListener('lock-screen', onIdleEvent);
  powerMonitor.removeListener('suspend', onIdleEvent);
  powerMonitor.removeListener('unlock-screen', onActiveEvent);
  powerMonitor.removeListener('resume', onActiveEvent);
}
