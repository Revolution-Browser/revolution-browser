# Revolution Browser

Een moderne, betrouwbare desktopbrowser op basis van Chromium (via Electron), met
een rustige combinatie van Firefox- en Opera-vormgeving: zijbalk, zwevende
tabbladen, bladwijzerbalk, licht/donker-thema en een overzichtelijke startpagina.

## Starten

```bash
npm.cmd install
npm.cmd start
```

(`start` bundelt eerst de UI-preload naar `dist/preload.js`.)

## Extensies

Open het puzzelstuk-icoon naast de adresbalk (of menu → *Extensies*) om de
Chrome Web Store te openen. Klik daar op **Toevoegen aan Chrome**; de extensie
verschijnt als knop naast de adresbalk en wordt automatisch bijgewerkt.
Ondersteund: o.a. `chrome.tabs`, `windows`, `action` (popups), `storage`,
`cookies`, `contextMenus`, `webNavigation`, `notifications`. Niet alle
Chrome-API's bestaan in Electron, dus niet elke extensie werkt volledig.

## Automatisch updaten

De gebouwde app controleert 10 s na het starten en daarna elke 4 uur op een
nieuwe versie (GitHub Releases), downloadt die en vraagt om te herstarten.
Een nieuwe versie bevat ook de nieuwste Electron/Chromium — **updates van
Chromium komen dus alleen binnen als jij een nieuwe release publiceert.**

1. Zet in `package.json` bij `build.publish` je eigen `owner` en `repo`.
2. Push de code naar GitHub.
3. Verhoog `version`, dan `git tag v0.5.1 && git push --tags`: de workflow in
   `.github/workflows/release.yml` bouwt en publiceert alles.
   Handmatig kan ook: `GH_TOKEN=... npm run release`.

Voorwaarden: macOS-updates werken alleen met een ondertekende (en
genotariseerde) app; Windows werkt zonder ondertekening maar geeft
SmartScreen-waarschuwingen; Linux werkt met AppImage (niet met .deb).
Dependabot (`.github/dependabot.yml`) meldt nieuwe Electron-versies.

## Licentie

Voor extensie-ondersteuning gebruikt de app `electron-chrome-extensions`
(GPL-3.0), daarom is het project nu GPL-3.0.

## Sneltoetsen

| Toets                  | Actie                  |
|------------------------|------------------------|
| Ctrl/Cmd + T           | Nieuw tabblad          |
| Ctrl/Cmd + W           | Tabblad sluiten        |
| Ctrl/Cmd + L           | Adresbalk              |
| Ctrl/Cmd + D           | Bladwijzer toevoegen   |
| Ctrl + Tab / Shift+Tab | Volgend / vorig tabblad|
| Alt + ← / →            | Terug / vooruit        |
| Ctrl/Cmd + R of F5     | Herladen               |
| Ctrl/Cmd + + / - / 0   | Zoom                   |
| Ctrl/Cmd + Shift + I   | Ontwikkelaarstools     |
