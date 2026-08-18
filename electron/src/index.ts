import type { CapacitorElectronConfig } from '@capacitor-community/electron';
import { getCapacitorElectronConfig, setupElectronDeepLinking } from '@capacitor-community/electron';
import type { MenuItemConstructorOptions } from 'electron';
import { app, MenuItem, session } from 'electron'; // <-- MÁGICA: Adicionado o session aqui!
import electronIsDev from 'electron-is-dev';
import unhandled from 'electron-unhandled';
import { autoUpdater } from 'electron-updater';

import { ElectronCapacitorApp, setupContentSecurityPolicy, setupReloadWatcher } from './setup';

// Graceful handling of unhandled errors.
unhandled();

// Define our menu templates (these are optional)
const trayMenuTemplate: (MenuItemConstructorOptions | MenuItem)[] = [new MenuItem({ label: 'Quit App', role: 'quit' })];
const appMenuBarMenuTemplate: (MenuItemConstructorOptions | MenuItem)[] = [
  { role: process.platform === 'darwin' ? 'appMenu' : 'fileMenu' },
  { role: 'viewMenu' },
];

// Get Config options from capacitor.config
const capacitorFileConfig: CapacitorElectronConfig = getCapacitorElectronConfig();

// ==============================================================================
// 🛡️ CIRURGIA 1: DESATIVAR CORS (Permitir acesso ao Supabase e Vercel/NOB)
// ==============================================================================
const capConfig = capacitorFileConfig as any; // <-- O Crachá VIP (as any)
if (!capConfig.electron) capConfig.electron = {};
if (!capConfig.electron.mainWindow) capConfig.electron.mainWindow = {};
if (!capConfig.electron.mainWindow.windowOptions) capConfig.electron.mainWindow.windowOptions = {};
capConfig.electron.mainWindow.windowOptions.webPreferences = {
  ...(capConfig.electron.mainWindow.windowOptions.webPreferences || {}),
  webSecurity: false // <-- Desliga a trava que bloqueia o Supabase e APIs externas
};
// ==============================================================================

// Initialize our app. You can pass menu templates into the app here.
const myCapacitorApp = new ElectronCapacitorApp(capacitorFileConfig, trayMenuTemplate, appMenuBarMenuTemplate);

// If deeplinking is enabled then we will set it up here.
if (capacitorFileConfig.electron?.deepLinkingEnabled) {
  setupElectronDeepLinking(myCapacitorApp, {
    customProtocol: capacitorFileConfig.electron.deepLinkingCustomProtocol ?? 'mycapacitorapp',
  });
}

// If we are in Dev mode, use the file watcher components.
if (electronIsDev) {
  setupReloadWatcher(myCapacitorApp);
}

// Run Application
(async () => {
  // Wait for electron app to be ready.
  await app.whenReady();
  
  // ==============================================================================
  // 🛡️ CIRURGIA 2: LIBERAR O BLOQUEIO DE CONTEÚDO (CSP)
  // Substituímos a segurança padrão estrita por uma política aberta
  // ==============================================================================
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': ["default-src * 'unsafe-inline' 'unsafe-eval' data: blob:"]
      }
    });
  });
  // Comentamos a política original restrita do Capacitor:
  // setupContentSecurityPolicy(myCapacitorApp.getCustomURLScheme());
  // ==============================================================================

  // Initialize our app, build windows, and load content.
  await myCapacitorApp.init();
  
  // Check for updates if we are in a packaged app.
  // autoUpdater.checkForUpdatesAndNotify();
})();

// Handle when all of our windows are close (platforms have their own expectations).
app.on('window-all-closed', function () {
  // On OS X it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// When the dock icon is clicked.
app.on('activate', async function () {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (myCapacitorApp.getMainWindow().isDestroyed()) {
    await myCapacitorApp.init();
  }
});

// Place all ipc or other electron api calls and custom functionality under this line