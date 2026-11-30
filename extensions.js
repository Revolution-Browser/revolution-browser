'use strict';
const path = require('path');
const { session } = require('electron');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { installChromeWebStore } = require('electron-chrome-web-store');

/**
 * Chrome-extensies (MV2/MV3) in de browsersessie.
 * - electron-chrome-extensions: chrome.tabs/windows/action/... + popups
 * - electron-chrome-web-store: installeren/updaten vanuit de Chrome Web Store
 * `tabApi` wordt door main.js aangeleverd zodat extensies onze tabs kunnen aansturen.
 */
async function setupExtensions(ses, tabApi) {
  const extensions = new ElectronChromeExtensions({
    license: 'GPL-3.0',
    session: ses,
    async createTab(details) {
      const tab = tabApi.createTab(details.url || '', { activate: details.active !== false });
      return [tab.view.webContents, tabApi.getWindow()];
    },
    selectTab(webContents) {
      tabApi.selectByWebContents(webContents);
    },
    removeTab(webContents) {
      tabApi.closeByWebContents(webContents);
    },
    async createWindow() {
      return tabApi.getWindow(); // één venster: extensies hergebruiken dat
    },
    removeWindow() {},
  });

  // Extensie-iconen (crx://) tonen in de UI-view (standaardsessie)
  ElectronChromeExtensions.handleCRXProtocol(session.defaultSession);

  await installChromeWebStore({
    session: ses,
    extensionsPath: path.join(require('electron').app.getPath('userData'), 'Extensions'),
    autoUpdate: true,
  });

  return extensions;
}

module.exports = { setupExtensions };
