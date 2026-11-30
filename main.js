'use strict';
const { app, BrowserWindow, WebContentsView, Menu, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const updater = require('./updater');
const { setupExtensions } = require('./extensions');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

for (const [flag, value] of Object.entries(config.chromiumFlags || {})) {
  if (value === true) app.commandLine.appendSwitch(flag);
  else if (value) app.commandLine.appendSwitch(flag, String(value));
}

// ---------------------------------------------------------------------------
// Constanten en opslag (bladwijzers + thema)
// ---------------------------------------------------------------------------
const SIDEBAR_WIDTH = 46;
const TAB_STRIP_HEIGHT = 40;
const TOOLBAR_HEIGHT = 44;
const BOOKMARK_BAR_HEIGHT = 32;
const NEWTAB_URL = pathToFileURL(path.join(__dirname, 'ui', 'newtab.html')).toString();

let win = null;
let uiView = null;
let ses = null;
let extensions = null;
let activeId = null;
let nextId = 1;
let blockedCount = 0;
const tabs = new Map();
let tabOrder = [];

const DEFAULT_BOOKMARKS = [
  { title: 'Brave Search', url: 'https://search.brave.com' },
  { title: 'Wikipedia', url: 'https://nl.wikipedia.org' },
  { title: 'GitHub', url: 'https://github.com' },
  { title: 'YouTube', url: 'https://www.youtube.com' },
  { title: 'NOS Nieuws', url: 'https://nos.nl' },
];

let storePath = null;
let userData = {
  theme: 'dark',
  showBookmarksBar: true,
  bookmarks: DEFAULT_BOOKMARKS,
};

function loadUserData() {
  storePath = path.join(app.getPath('userData'), 'revolution-data.json');
  try {
    if (fs.existsSync(storePath)) {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (parsed.theme === 'light' || parsed.theme === 'dark') {
        userData.theme = parsed.theme;
      }
      if (typeof parsed.showBookmarksBar === 'boolean') {
        userData.showBookmarksBar = parsed.showBookmarksBar;
      }
      if (Array.isArray(parsed.bookmarks)) {
        userData.bookmarks = parsed.bookmarks;
      }
    }
  } catch {
    // Standaardwaarden gebruiken
  }
}

function saveUserData() {
  if (!storePath) return;
  try {
    fs.writeFileSync(storePath, JSON.stringify(userData, null, 2), 'utf8');
  } catch {
    // Negeer schrijffout
  }
}

function getTopChromeHeight() {
  return TAB_STRIP_HEIGHT + TOOLBAR_HEIGHT + (userData.showBookmarksBar ? BOOKMARK_BAR_HEIGHT : 0);
}

// ---------------------------------------------------------------------------
// Blocklist
// ---------------------------------------------------------------------------
const blockedDomains = new Set(
  fs
    .readFileSync(path.join(__dirname, 'blocklist.txt'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l && !l.startsWith('#'))
);

function isBlocked(hostname) {
  const parts = hostname.toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (blockedDomains.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

function isLocalHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    /^127\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
    hostname === '[::1]'
  );
}

// ---------------------------------------------------------------------------
// Sessie met privacy-defaults
// ---------------------------------------------------------------------------
function setupSession() {
  ses = session.fromPartition('persist:browser');

  if (config.stripElectronFromUserAgent) {
    const ua = app
      .userAgentFallback.replace(/\sElectron\/\S+/, '')
      .replace(new RegExp(`\\s${app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/\\S+`), '');
    ses.setUserAgent(ua);
  }

  ses.setSpellCheckerEnabled(false);

  const allowed = new Set(config.allowedPermissions || []);
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

  ses.webRequest.onBeforeRequest((details, callback) => {
    let url;
    try {
      url = new URL(details.url);
    } catch {
      return callback({});
    }

    if (config.blockTrackers && (url.protocol === 'http:' || url.protocol === 'https:') && isBlocked(url.hostname)) {
      blockedCount++;
      pushState();
      return callback({ cancel: true });
    }

    if (config.httpsUpgrade && url.protocol === 'http:' && !isLocalHost(url.hostname)) {
      url.protocol = 'https:';
      return callback({ redirectURL: url.toString() });
    }

    callback({});
  });

  if (config.sendDoNotTrack) {
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = details.requestHeaders;
      headers['DNT'] = '1';
      headers['Sec-GPC'] = '1';
      callback({ requestHeaders: headers });
    });
  }
}

// ---------------------------------------------------------------------------
// Invoer omzetten naar een URL
// ---------------------------------------------------------------------------
function toUrl(input) {
  const text = String(input || '').trim();
  if (!text) return getNewTabUrl();
  if (text.startsWith(NEWTAB_URL)) return text;

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    return /^https?:\/\//i.test(text) ? text : config.searchUrl.replace('%s', encodeURIComponent(text));
  }

  const looksLikeHost = /^(localhost|(\d{1,3}\.){3}\d{1,3}|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#].*)?$/i.test(text);
  if (looksLikeHost && !/\s/.test(text)) {
    const host = text.split(/[/?#:]/)[0];
    return (isLocalHost(host) ? 'http://' : 'https://') + text;
  }

  return config.searchUrl.replace('%s', encodeURIComponent(text));
}

function getNewTabUrl() {
  const data = encodeURIComponent(JSON.stringify({
    theme: userData.theme,
    bookmarks: userData.bookmarks,
  }));
  return `${NEWTAB_URL}?data=${data}`;
}

function isNewTabPage(url) {
  return !url || url.startsWith(NEWTAB_URL);
}

// ---------------------------------------------------------------------------
// Layout: uiView vult het hele venster (zijbalk links + topbalken),
// en de actieve webpagina wordt netjes in het middenkader geplaatst.
// ---------------------------------------------------------------------------
function activeTab() {
  return tabs.get(activeId) || null;
}

function layout() {
  if (!win || win.isDestroyed() || !uiView) return;
  const { width, height } = win.getContentBounds();
  const topH = getTopChromeHeight();

  uiView.setBounds({ x: 0, y: 0, width, height });

  const contentX = SIDEBAR_WIDTH;
  const contentY = topH;
  const contentW = Math.max(0, width - SIDEBAR_WIDTH);
  const contentH = Math.max(0, height - topH);

  for (const tab of tabs.values()) {
    tab.view.setBounds({
      x: contentX,
      y: contentY,
      width: contentW,
      height: contentH,
    });
  }
}

function syncNewTabsTheme() {
  for (const tab of tabs.values()) {
    const wc = tab.view.webContents;
    if (isNewTabPage(wc.getURL())) {
      wc.executeJavaScript(`window.applyThemeAndData && window.applyThemeAndData(${JSON.stringify({
        theme: userData.theme,
        bookmarks: userData.bookmarks,
      })})`).catch(() => {});
    }
  }
}

function pushState() {
  if (!uiView || uiView.webContents.isDestroyed()) return;
  const tab = activeTab();
  const history = tab && tab.view.webContents.navigationHistory;
  const activeUrl = tab ? tab.view.webContents.getURL() : '';
  const cleanActiveUrl = isNewTabPage(activeUrl) ? '' : activeUrl;
  const isBookmarked = Boolean(cleanActiveUrl && userData.bookmarks.some((b) => b.url === cleanActiveUrl));

  uiView.webContents.send('state', {
    activeId,
    blockedCount,
    theme: userData.theme,
    showBookmarksBar: userData.showBookmarksBar,
    bookmarks: userData.bookmarks,
    isBookmarked,
    canGoBack: !!(history && history.canGoBack()),
    canGoForward: !!(history && history.canGoForward()),
    tabs: tabOrder.map((id) => {
      const t = tabs.get(id);
      const wc = t.view.webContents;
      const url = wc.getURL();
      const newTab = isNewTabPage(url);
      return {
        id,
        title: newTab ? 'Nieuw tabblad' : wc.getTitle() || url,
        url: newTab ? '' : url,
        loading: wc.isLoading(),
        favicon: t.favicon || null,
      };
    }),
  });
}

function toggleBookmark() {
  const tab = activeTab();
  if (!tab) return;
  const wc = tab.view.webContents;
  const url = wc.getURL();
  if (isNewTabPage(url)) return;

  const idx = userData.bookmarks.findIndex((b) => b.url === url);
  if (idx >= 0) {
    userData.bookmarks.splice(idx, 1);
  } else {
    let title = (wc.getTitle() || '').trim();
    if (!title) {
      try {
        title = new URL(url).hostname;
      } catch {
        title = url;
      }
    }
    userData.bookmarks.push({ title, url });
  }
  saveUserData();
  pushState();
  syncNewTabsTheme();
}

function removeBookmark(url) {
  userData.bookmarks = userData.bookmarks.filter((b) => b.url !== url);
  saveUserData();
  pushState();
  syncNewTabsTheme();
}

function toggleBookmarksBar() {
  userData.showBookmarksBar = !userData.showBookmarksBar;
  saveUserData();
  layout();
  pushState();
}

function toggleTheme() {
  userData.theme = userData.theme === 'dark' ? 'light' : 'dark';
  saveUserData();
  if (win && !win.isDestroyed()) {
    const isLight = userData.theme === 'light';
    win.setBackgroundColor(isLight ? '#f3f4f6' : '#18181b');
    win.setTitleBarOverlay({
      color: isLight ? '#e5e7eb' : '#141417',
      symbolColor: isLight ? '#27272a' : '#d4d4d8',
      height: TAB_STRIP_HEIGHT,
    });
  }
  pushState();
  syncNewTabsTheme();
}

function createTab(input, { activate = true } = {}) {
  const id = nextId++;
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  const wc = view.webContents;
  const tab = { id, view, favicon: null };

  if (config.webrtcPolicy) wc.setWebRTCIPHandlingPolicy(config.webrtcPolicy);

  wc.setWindowOpenHandler(({ url }) => {
    createTab(url);
    return { action: 'deny' };
  });

  wc.on('page-favicon-updated', (_e, favicons) => {
    tab.favicon = favicons[0] || null;
    pushState();
  });
  for (const evt of ['page-title-updated', 'did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page']) {
    wc.on(evt, pushState);
  }
  wc.on('did-start-navigation', (_e, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) tab.favicon = null;
  });

  tabs.set(id, tab);
  tabOrder.push(id);
  if (extensions) extensions.addTab(wc, win);
  win.contentView.addChildView(view);
  view.setVisible(false);
  layout();

  const target = toUrl(input);
  wc.loadURL(target);
  if (activate) switchTab(id);
  if (isNewTabPage(target) && activate) focusAddressBar();
  return tab;
}

function switchTab(id) {
  if (!tabs.has(id)) return;
  const previous = activeTab();
  if (previous) previous.view.setVisible(false);
  activeId = id;
  const tab = activeTab();
  tab.view.setVisible(true);
  layout();
  tab.view.webContents.focus();
  if (extensions) extensions.selectTab(tab.view.webContents);
  pushState();
}

function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const index = tabOrder.indexOf(id);

  tabOrder = tabOrder.filter((t) => t !== id);
  tabs.delete(id);
  win.contentView.removeChildView(tab.view);
  tab.view.webContents.close();

  if (tabOrder.length === 0) {
    win.close();
    return;
  }
  if (activeId === id) {
    switchTab(tabOrder[Math.min(index, tabOrder.length - 1)]);
  } else {
    pushState();
  }
}

function findTabByWebContents(wc) {
  for (const tab of tabs.values()) if (tab.view.webContents === wc) return tab;
  return null;
}

// Door extensies (chrome.tabs.*) aan te sturen
const tabApi = {
  createTab: (url, opts) => createTab(url, opts),
  getWindow: () => win,
  selectByWebContents: (wc) => { const t = findTabByWebContents(wc); if (t) switchTab(t.id); },
  closeByWebContents: (wc) => { const t = findTabByWebContents(wc); if (t) closeTab(t.id); },
};

const WEBSTORE_URL = 'https://chromewebstore.google.com/';

function cycleTab(direction) {
  if (tabOrder.length < 2) return;
  const i = tabOrder.indexOf(activeId);
  switchTab(tabOrder[(i + direction + tabOrder.length) % tabOrder.length]);
}

function focusAddressBar() {
  uiView.webContents.focus();
  uiView.webContents.send('focus-address');
}

// ---------------------------------------------------------------------------
// Venster en menu
// ---------------------------------------------------------------------------
function buildMenu() {
  const act = (fn) => () => fn();
  const template = [
    {
      label: 'Revolution Browser',
      submenu: [
        { label: 'Nieuw tabblad', accelerator: 'CmdOrCtrl+T', click: act(() => createTab('')) },
        { label: 'Tabblad sluiten', accelerator: 'CmdOrCtrl+W', click: act(() => activeId && closeTab(activeId)) },
        { label: 'Adresbalk', accelerator: 'CmdOrCtrl+L', click: act(focusAddressBar) },
        { label: 'Bladwijzer toevoegen/verwijderen', accelerator: 'CmdOrCtrl+D', click: act(toggleBookmark) },
        { label: 'Bladwijzerbalk tonen/verbergen', accelerator: 'CmdOrCtrl+Shift+B', click: act(toggleBookmarksBar) },
        { label: 'Volgend tabblad', accelerator: 'Ctrl+Tab', click: act(() => cycleTab(1)) },
        { label: 'Vorig tabblad', accelerator: 'Ctrl+Shift+Tab', click: act(() => cycleTab(-1)) },
        { label: 'Extensies (Chrome Web Store)', click: act(() => createTab(WEBSTORE_URL)) },
        { label: 'Controleren op updates', click: act(() => updater.checkNow()) },
        { type: 'separator' },
        { role: 'quit', label: 'Afsluiten' },
      ],
    },
    {
      label: 'Navigatie',
      submenu: [
        { label: 'Terug', accelerator: 'Alt+Left', click: act(() => activeTab()?.view.webContents.navigationHistory.goBack()) },
        { label: 'Vooruit', accelerator: 'Alt+Right', click: act(() => activeTab()?.view.webContents.navigationHistory.goForward()) },
        { label: 'Herladen', accelerator: 'CmdOrCtrl+R', click: act(() => activeTab()?.view.webContents.reload()) },
        { label: 'Herladen (F5)', accelerator: 'F5', click: act(() => activeTab()?.view.webContents.reload()), visible: false },
      ],
    },
    {
      label: 'Weergave',
      submenu: [
        { label: 'Inzoomen', accelerator: 'CmdOrCtrl+Plus', click: act(() => zoom(0.5)) },
        { label: 'Uitzoomen', accelerator: 'CmdOrCtrl+-', click: act(() => zoom(-0.5)) },
        { label: 'Zoom resetten', accelerator: 'CmdOrCtrl+0', click: act(() => activeTab()?.view.webContents.setZoomLevel(0)) },
        { role: 'togglefullscreen', label: 'Volledig scherm' },
        { type: 'separator' },
        { label: 'Ontwikkelaarstools', accelerator: 'CmdOrCtrl+Shift+I', click: act(() => activeTab()?.view.webContents.toggleDevTools()) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function zoom(delta) {
  const wc = activeTab()?.view.webContents;
  if (wc) wc.setZoomLevel(wc.getZoomLevel() + delta);
}

function createWindow() {
  const isLight = userData.theme === 'light';
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 560,
    minHeight: 400,
    title: 'Revolution Browser',
    backgroundColor: isLight ? '#f3f4f6' : '#18181b',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: isLight ? '#e5e7eb' : '#141417',
      symbolColor: isLight ? '#27272a' : '#d4d4d8',
      height: TAB_STRIP_HEIGHT,
    },
    autoHideMenuBar: true,
  });
  win.setMenuBarVisibility(false);

  uiView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'dist', 'preload.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.contentView.addChildView(uiView);
  uiView.webContents.loadFile(path.join(__dirname, 'ui', 'index.html'));

  uiView.webContents.on('will-navigate', (e) => e.preventDefault());
  uiView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.on('resize', layout);
  win.on('closed', () => {
    win = null;
    uiView = null;
    tabs.clear();
    tabOrder = [];
    activeId = null;
  });
  layout();
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
function fromUi(event) {
  return uiView && !uiView.webContents.isDestroyed() && event.sender === uiView.webContents;
}

function setupIpc() {
  ipcMain.on('ui:ready', (e) => {
    if (!fromUi(e)) return;
    if (tabs.size === 0) createTab('');
    else pushState();
  });
  ipcMain.on('tab:new', (e) => fromUi(e) && createTab(''));
  ipcMain.on('tab:close', (e, id) => fromUi(e) && Number.isInteger(id) && closeTab(id));
  ipcMain.on('tab:switch', (e, id) => fromUi(e) && Number.isInteger(id) && switchTab(id));
  ipcMain.on('nav:go', (e, input) => {
    if (!fromUi(e) || typeof input !== 'string') return;
    const tab = activeTab();
    if (!tab) return;
    tab.view.webContents.loadURL(toUrl(input));
    tab.view.webContents.focus();
  });
  ipcMain.on('nav:back', (e) => fromUi(e) && activeTab()?.view.webContents.navigationHistory.goBack());
  ipcMain.on('nav:forward', (e) => fromUi(e) && activeTab()?.view.webContents.navigationHistory.goForward());
  ipcMain.on('nav:reload-or-stop', (e) => {
    if (!fromUi(e)) return;
    const wc = activeTab()?.view.webContents;
    if (!wc) return;
    if (wc.isLoading()) wc.stop();
    else wc.reload();
  });
  ipcMain.on('bookmark:toggle', (e) => fromUi(e) && toggleBookmark());
  ipcMain.on('bookmark:remove', (e, url) => fromUi(e) && typeof url === 'string' && removeBookmark(url));
  ipcMain.on('bookmarksbar:toggle', (e) => fromUi(e) && toggleBookmarksBar());
  ipcMain.on('theme:toggle', (e) => fromUi(e) && toggleTheme());
  ipcMain.on('extensions:store', (e) => fromUi(e) && createTab(WEBSTORE_URL));
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

app.whenReady().then(async () => {
  loadUserData();
  setupSession();
  try {
    extensions = await setupExtensions(ses, tabApi);
  } catch (err) {
    console.error('[extensions] kon niet starten:', err);
  }
  setupIpc();
  buildMenu();
  createWindow();
  updater.setupAutoUpdate();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
