'use strict';
const { app, dialog, BrowserWindow } = require('electron');

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // elke 4 uur
let started = false;
let manualCheck = false;

function setupAutoUpdate() {
  // Alleen in een gebouwde app: in `npm start` bestaat geen app-update.yml.
  if (!app.isPackaged || started) return;
  started = true;

  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // ook als je "Later" kiest
  autoUpdater.crossOriginHeaders = () => [];

  autoUpdater.on('error', (err) => {
    console.error('[updater]', err && err.message);
    if (manualCheck) {
      manualCheck = false;
      dialog.showMessageBox({ type: 'error', message: 'Updaten mislukt', detail: String(err && err.message) });
    }
  });

  autoUpdater.on('update-not-available', () => {
    if (!manualCheck) return;
    manualCheck = false;
    dialog.showMessageBox({ type: 'info', message: 'Je hebt de nieuwste versie.', detail: `Versie ${app.getVersion()}` });
  });

  autoUpdater.on('update-downloaded', async (info) => {
    manualCheck = false;
    const win = BrowserWindow.getAllWindows()[0];
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Nu herstarten', 'Later'],
      defaultId: 0,
      cancelId: 1,
      message: `Versie ${info.version} is gedownload`,
      detail: 'Herstart om de beveiligingsupdate te installeren. Kies je "Later", dan wordt hij bij het afsluiten geïnstalleerd.',
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });

  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 10 * 1000);
  setInterval(check, CHECK_INTERVAL_MS);

  module.exports.checkNow = () => {
    manualCheck = true;
    autoUpdater.checkForUpdates().catch(() => {});
  };
}

module.exports = {
  setupAutoUpdate,
  checkNow: () => dialog.showMessageBox({ type: 'info', message: 'Updates werken alleen in de geïnstalleerde versie.' }),
};
