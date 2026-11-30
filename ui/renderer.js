'use strict';

const tabsEl = document.getElementById('tabs');
const addressEl = document.getElementById('address');
const clearAddressBtn = document.getElementById('clear-address');
const bookmarkBtn = document.getElementById('bookmark-btn');
const bookmarksBarEl = document.getElementById('bookmarks-bar');
const bookmarksListEl = document.getElementById('bookmarks-list');
const securityIconEl = document.getElementById('security-icon');
const blockedCountEl = document.getElementById('blocked-count');
const themeToggleBtn = document.getElementById('theme-toggle');
const themeIconEl = document.getElementById('theme-icon');
const backBtn = document.getElementById('back');
const forwardBtn = document.getElementById('forward');
const reloadBtn = document.getElementById('reload');
const newTabBtn = document.getElementById('new-tab');
const sidebarBrandBtn = document.getElementById('sidebar-brand');
const sideHomeBtn = document.getElementById('side-home');
const sideBookmarksBtn = document.getElementById('side-bookmarks');
const sideNewTabBtn = document.getElementById('side-newtab');

const RELOAD_SVG = `
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
    <path d="M13 8a5 5 0 1 1-1.3-3.35M13 3.5v2.5h-2.5"/>
  </svg>`;

const STOP_SVG = `
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>
  </svg>`;

const SUN_SVG = `
  <circle cx="9" cy="9" r="3.4"/>
  <path d="M9 2.2v1.5M9 14.3v1.5M2.2 9h1.5M14.3 9h1.5M4.2 4.2l1.1 1.1M12.7 12.7l1.1 1.1M13.8 4.2l-1.1 1.1M5.3 12.7l-1.1 1.1"/>`;

const MOON_SVG = `
  <path d="M14.5 10.8A5.8 5.8 0 0 1 7.2 3.5a5.8 5.8 0 1 0 7.3 7.3z"/>`;

function applyTheme(theme) {
  const isLight = theme === 'light';
  document.body.classList.toggle('light', isLight);
  themeIconEl.innerHTML = isLight ? MOON_SVG : SUN_SVG;
  themeToggleBtn.title = isLight ? 'Schakel naar donker thema' : 'Schakel naar licht thema';
}

function renderBookmarks(bookmarks) {
  bookmarksListEl.replaceChildren();
  if (!bookmarks || bookmarks.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'bookmarks-empty';
    empty.textContent = 'Geen bladwijzers — klik op ★ in de adresbalk om een pagina op te slaan';
    bookmarksListEl.appendChild(empty);
    return;
  }

  for (const bm of bookmarks) {
    const btn = document.createElement('button');
    btn.className = 'bookmark-item';
    btn.title = `${bm.title}\n${bm.url}\n(Rechtermuisklik om te verwijderen)`;

    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.4');
    icon.classList.add('bookmark-icon');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3.5 2.5h9a1 1 0 0 1 1 1v10L8 10.8 2.5 13.5v-10a1 1 0 0 1 1-1z');
    icon.appendChild(path);

    const label = document.createElement('span');
    label.className = 'bookmark-title';
    label.textContent = bm.title;

    btn.addEventListener('click', () => window.browser.go(bm.url));
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      window.browser.removeBookmark(bm.url);
    });

    btn.append(icon, label);
    bookmarksListEl.appendChild(btn);
  }
}

function updateAddressDecorations(url) {
  clearAddressBtn.hidden = !addressEl.value;
  securityIconEl.classList.remove('secure', 'insecure');
  if (!url) {
    securityIconEl.title = 'Startpagina';
  } else if (url.startsWith('http://')) {
    securityIconEl.classList.add('insecure');
    securityIconEl.title = 'Niet-versleutelde HTTP-verbinding';
  } else {
    securityIconEl.classList.add('secure');
    securityIconEl.title = 'Beveiligde HTTPS-verbinding';
  }
}

function renderTabs(state) {
  tabsEl.replaceChildren();

  for (const tab of state.tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (tab.id === state.activeId ? ' active' : '');
    el.setAttribute('role', 'tab');
    el.title = tab.title;

    let icon;
    if (tab.loading) {
      icon = document.createElement('span');
      icon.className = 'favicon loading';
    } else if (tab.favicon && /^(https?:|data:image\/)/i.test(tab.favicon)) {
      icon = document.createElement('img');
      icon.className = 'favicon';
      icon.src = tab.favicon;
      icon.alt = '';
      icon.addEventListener('error', () => {
        icon.className = 'favicon placeholder';
        icon.removeAttribute('src');
      });
    } else {
      icon = document.createElement('span');
      icon.className = 'favicon placeholder';
    }

    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = tab.title;

    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = '×';
    close.title = 'Tabblad sluiten';
    close.setAttribute('aria-label', 'Tabblad sluiten');
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      window.browser.closeTab(tab.id);
    });

    el.addEventListener('click', () => window.browser.switchTab(tab.id));
    el.addEventListener('auxclick', (e) => {
      if (e.button === 1) window.browser.closeTab(tab.id);
    });

    el.append(icon, title, close);
    tabsEl.appendChild(el);
  }
}

window.browser.onState((state) => {
  if (state.theme) applyTheme(state.theme);
  renderTabs(state);
  renderBookmarks(state.bookmarks);

  const showBar = state.showBookmarksBar !== false;
  bookmarksBarEl.classList.toggle('hidden', !showBar);
  sideBookmarksBtn.classList.toggle('active', showBar);

  backBtn.disabled = !state.canGoBack;
  forwardBtn.disabled = !state.canGoForward;

  if (typeof state.blockedCount === 'number') {
    blockedCountEl.textContent = state.blockedCount;
  }

  const active = state.tabs.find((t) => t.id === state.activeId);
  const activeUrl = active ? active.url : '';
  sideHomeBtn.classList.toggle('active', !activeUrl);

  bookmarkBtn.disabled = !activeUrl;
  bookmarkBtn.classList.toggle('bookmarked', Boolean(state.isBookmarked));
  bookmarkBtn.title = state.isBookmarked ? 'Bladwijzer verwijderen (Ctrl+D)' : 'Bladwijzer toevoegen (Ctrl+D)';

  const isLoading = Boolean(active && active.loading);
  reloadBtn.innerHTML = isLoading ? STOP_SVG : RELOAD_SVG;
  reloadBtn.title = isLoading ? 'Stoppen' : 'Herladen (Ctrl+R)';

  if (document.activeElement !== addressEl) {
    addressEl.value = activeUrl;
  }
  updateAddressDecorations(activeUrl);
});

window.browser.onFocusAddress(() => {
  addressEl.focus();
  addressEl.select();
});

addressEl.addEventListener('input', () => {
  clearAddressBtn.hidden = !addressEl.value;
});

clearAddressBtn.addEventListener('click', () => {
  addressEl.value = '';
  clearAddressBtn.hidden = true;
  addressEl.focus();
});

addressEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    window.browser.go(addressEl.value);
    addressEl.blur();
  } else if (e.key === 'Escape') {
    addressEl.blur();
  }
});
addressEl.addEventListener('focus', () => addressEl.select());

backBtn.addEventListener('click', () => window.browser.back());
forwardBtn.addEventListener('click', () => window.browser.forward());
reloadBtn.addEventListener('click', () => window.browser.reloadOrStop());
newTabBtn.addEventListener('click', () => window.browser.newTab());
sidebarBrandBtn.addEventListener('click', () => window.browser.go(''));
sideHomeBtn.addEventListener('click', () => window.browser.go(''));
sideBookmarksBtn.addEventListener('click', () => window.browser.toggleBookmarksBar());
sideNewTabBtn.addEventListener('click', () => window.browser.newTab());
bookmarkBtn.addEventListener('click', () => window.browser.toggleBookmark());
themeToggleBtn.addEventListener('click', () => window.browser.toggleTheme());

window.browser.ready();

document.getElementById('extensions-btn').addEventListener('click', () => window.browser.openExtensionStore());
