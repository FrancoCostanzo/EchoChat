import { app, nativeTheme, session } from 'electron';
import { getTheme } from './config';
import { handleAppProtocol, registerAppScheme } from './protocol';
import { applySessionPermissions } from './security';
import { applyScreenShareHandler } from './screenShare';
import { consumeLaunchDeepLink, initDeepLinks } from './deepLink';
import { createMainWindow, isRecreatingWindow, markQuitting, showMainWindow } from './window';
import { destroyTray } from './tray';
import { initPowerMonitor, destroyPowerMonitor } from './power';
import { setApplicationMenu } from './menu';
import { initAutoUpdater } from './updater';
import { registerServerIpc } from './ipc/server.ipc';
import { registerNotificationIpc } from './ipc/notification.ipc';
import { registerAppIpc } from './ipc/app.ipc';
import { registerUpdateIpc } from './ipc/update.ipc';
import { registerSsoIpc } from './ipc/sso.ipc';
import { registerAuthIpc } from './ipc/auth.ipc';

// Tiene que correr antes de `whenReady`: los esquemas privilegiados se declaran
// en el arranque del proceso, no después.
registerAppScheme();

if (process.platform === 'win32') {
  app.setAppUserModelId('com.echochat.desktop');
}

// Si ya hay otra instancia, esta termina: el lock le reenvía a la viva el deep
// link con el que se la invocó (ver deepLink.ts).
if (!initDeepLinks()) {
  app.quit();
} else {
  void app.whenReady().then(() => {
    nativeTheme.themeSource = getTheme().mode;
    handleAppProtocol();
    applySessionPermissions(session.defaultSession);
    applyScreenShareHandler(session.defaultSession);
    setApplicationMenu(null);

    registerServerIpc();
    registerNotificationIpc();
    registerAppIpc();
    registerUpdateIpc();
    registerSsoIpc();
    registerAuthIpc();

    createMainWindow();
    initPowerMonitor();
    consumeLaunchDeepLink();
    initAutoUpdater();

    // En macOS es esperable que la app siga viva sin ventanas y que al hacer
    // click en el dock se vuelva a mostrar.
    app.on('activate', () => showMainWindow());
  });
}

app.on('before-quit', () => {
  markQuitting();
  destroyPowerMonitor();
  destroyTray();
});

app.on('window-all-closed', () => {
  // Con tray, cerrar la ventana sólo la oculta y la app sigue recibiendo
  // mensajes; salir de verdad es una acción explícita del menú de bandeja.
  if (process.platform === 'darwin') return;
  if (isRecreatingWindow()) return;
  app.quit();
});
