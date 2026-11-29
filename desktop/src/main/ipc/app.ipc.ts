import { ipcMain } from 'electron';
import { setUnreadBadge } from '../badge';
import { setTrayLabels, setTrayPresence, type TrayLabels, type TrayPresence } from '../tray';
import { setApplicationMenu, type MenuLabels } from '../menu';
import { applyWindowTheme, getMainWindow } from '../window';
import type { ResolvedTheme, ThemeMode } from '../config';

const TRAY_LABEL_KEYS: ('open' | 'muteNotifications' | 'autoLaunch' | 'changeServer' | 'quit' | 'tooltip')[] = [
  'open',
  'muteNotifications',
  'autoLaunch',
  'changeServer',
  'quit',
  'tooltip',
];

const TRAY_PRESENCES: TrayPresence[] = ['online', 'away', 'busy', 'dnd', 'offline'];

const MENU_LABEL_KEYS: (keyof MenuLabels)[] = [
  'edit',
  'undo',
  'redo',
  'cut',
  'copy',
  'paste',
  'selectAll',
  'hide',
  'hideOthers',
  'unhide',
  'quit',
  'window',
  'minimize',
  'close',
];

/** Valida lo que llega del renderer: nunca es una fuente confiable. */
function parseTrayLabels(raw: unknown): TrayLabels | null {
  if (typeof raw !== 'object' || raw === null) return null;

  const record = raw as Record<string, unknown>;
  if (!TRAY_LABEL_KEYS.every((key) => typeof record[key] === 'string' && record[key])) return null;

  const base = Object.fromEntries(
    TRAY_LABEL_KEYS.map((key) => [key, (record[key] as string).slice(0, 80)]),
  ) as unknown as TrayLabels;

  if (typeof record.status === 'string' && record.status && typeof record.statusOptions === 'object' && record.statusOptions !== null) {
    const opts = record.statusOptions as Record<string, unknown>;
    if (TRAY_PRESENCES.every((k) => typeof opts[k] === 'string' && opts[k])) {
      base.status = record.status.slice(0, 80);
      base.statusOptions = Object.fromEntries(
        TRAY_PRESENCES.map((k) => [k, (opts[k] as string).slice(0, 80)]),
      ) as Record<TrayPresence, string>;
    }
  }

  return base;
}

/** Valida lo que llega del renderer: nunca es una fuente confiable. */
function parseMenuLabels(raw: unknown): MenuLabels | null {
  if (typeof raw !== 'object' || raw === null) return null;

  const record = raw as Record<string, unknown>;
  if (!MENU_LABEL_KEYS.every((key) => typeof record[key] === 'string' && record[key])) return null;

  return Object.fromEntries(
    MENU_LABEL_KEYS.map((key) => [key, (record[key] as string).slice(0, 80)]),
  ) as unknown as MenuLabels;
}

export function registerAppIpc(): void {
  ipcMain.handle('window:is-focused', () => getMainWindow()?.isFocused() ?? false);

  ipcMain.on('window:set-theme', (_event, mode: unknown, resolved: unknown) => {
    const validMode: ThemeMode | null =
      mode === 'light' || mode === 'dark' || mode === 'system' ? mode : null;
    const validResolved: ResolvedTheme | null =
      resolved === 'light' || resolved === 'dark' ? resolved : null;
    if (validMode && validResolved) applyWindowTheme(validMode, validResolved);
  });

  ipcMain.on('badge:set', (_event, count: unknown, description: unknown) => {
    setUnreadBadge(
      getMainWindow(),
      typeof count === 'number' ? count : 0,
      typeof description === 'string' ? description : '',
    );

    // Volver a leer los mensajes apaga el parpadeo de la barra de tareas.
    if (count === 0) getMainWindow()?.flashFrame(false);
  });

  ipcMain.on('tray:set-labels', (_event, raw: unknown) => {
    const labels = parseTrayLabels(raw);
    if (!labels) {
      console.warn('[ipc] tray:set-labels recibió etiquetas inválidas, se ignoran');
      return;
    }
    setTrayLabels(labels);
  });

  ipcMain.on('tray:set-presence', (_event, raw: unknown) => {
    if (typeof raw === 'string' && (TRAY_PRESENCES as string[]).includes(raw)) {
      setTrayPresence(raw as TrayPresence);
    }
  });

  ipcMain.on('menu:set-labels', (_event, raw: unknown) => {
    const labels = parseMenuLabels(raw);
    if (!labels) {
      console.warn('[ipc] menu:set-labels recibió etiquetas inválidas, se ignoran');
      return;
    }
    setApplicationMenu(labels);
  });
}
