'use strict';
// Bron voor de preload van de UI. Wordt met esbuild gebundeld naar dist/preload.js
// (nodig omdat een sandbox-preload alleen 'electron' mag require'en).
const { contextBridge, ipcRenderer } = require('electron');
const { injectBrowserAction } = require('electron-chrome-extensions/browser-action');

// Registreert het <browser-action-list>-element (extensie-knoppen + popups)
injectBrowserAction();

contextBridge.exposeInMainWorld('browser', {
  ready: () => ipcRenderer.send('ui:ready'),
  newTab: () => ipcRenderer.send('tab:new'),
  closeTab: (id) => ipcRenderer.send('tab:close', id),
  switchTab: (id) => ipcRenderer.send('tab:switch', id),
  go: (input) => ipcRenderer.send('nav:go', String(input)),
  back: () => ipcRenderer.send('nav:back'),
  forward: () => ipcRenderer.send('nav:forward'),
  reloadOrStop: () => ipcRenderer.send('nav:reload-or-stop'),
  toggleBookmark: () => ipcRenderer.send('bookmark:toggle'),
  removeBookmark: (url) => ipcRenderer.send('bookmark:remove', String(url)),
  toggleTheme: () => ipcRenderer.send('theme:toggle'),
  toggleBookmarksBar: () => ipcRenderer.send('bookmarksbar:toggle'),
  openExtensionStore: () => ipcRenderer.send('extensions:store'),
  onState: (cb) => ipcRenderer.on('state', (_event, state) => cb(state)),
  onFocusAddress: (cb) => ipcRenderer.on('focus-address', () => cb()),
});
