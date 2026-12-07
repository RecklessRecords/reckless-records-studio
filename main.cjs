const { app, BrowserWindow, ipcMain, shell, safeStorage, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const http = require("http");
const { autoUpdater } = require("electron-updater");
const { Menu } = require("electron");

// Keep the Windows app chrome clean; the default File/Edit/View menu is not part of the studio UI.
Menu.setApplicationMenu(null);

let win;
let websiteWin;
let localServer;
const LAUT_API = "https://api.radioadmin.laut.fm";
const lautTokenPath = () => path.join(app.getPath("userData"), "laut-radioadmin-token.bin");
function readLautToken() {
  const file = lautTokenPath();
  if (!fs.existsSync(file)) return "";
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Windows-Speicherverschlüsselung ist nicht verfügbar.");
  return safeStorage.decryptString(fs.readFileSync(file));
}
function writeLautToken(token) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Windows-Speicherverschlüsselung ist nicht verfügbar.");
  fs.writeFileSync(lautTokenPath(), safeStorage.encryptString(String(token || "").trim()));
}
async function lautRequest(method, route, body) {
  const token = readLautToken();
  if (!token) throw new Error("Bitte zuerst den laut.fm Radioadmin-Token in den Einstellungen speichern.");
  if (!/^\/[a-zA-Z0-9_{}\-/]+$/.test(route)) throw new Error("Ungültiger API-Pfad.");
  const response = await fetch(LAUT_API + route, {
    method,
    headers: { Authorization: `Bearer ${token}`, Origin: "LautfmMCP", Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) throw new Error(data?.messages || data?.message || data?.error || `Radioadmin API Fehler ${response.status}`);
  return data;
}
function safeId(value) { const n = Number(value); if (!Number.isInteger(n) || n < 1) throw new Error("Ungültige ID."); return n; }
function stationRoute(stationId, suffix = "") { return `/stations/${safeId(stationId)}${suffix}`; }
function registerLautHandlers() {
  ipcMain.handle("laut:token-status", () => ({ configured: !!readLautToken(), encryptionAvailable: safeStorage.isEncryptionAvailable() }));
  ipcMain.handle("laut:save-token", (_e, token) => { if (typeof token !== "string" || token.trim().length < 20) throw new Error("Token scheint zu kurz zu sein."); writeLautToken(token); return { ok: true }; });
  ipcMain.handle("laut:clear-token", () => { try { fs.unlinkSync(lautTokenPath()); } catch {} return { ok: true }; });
  ipcMain.handle("laut:stations", () => lautRequest("GET", "/stations"));
  ipcMain.handle("laut:users", (_e, id) => lautRequest("GET", stationRoute(id, "/users")));
  ipcMain.handle("laut:invite-user", (_e, { stationId, email, role }) => {
    if (!["owner", "editor", "dj"].includes(role)) throw new Error("Ungültige DJ-Rolle.");
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Bitte eine gültige E-Mail-Adresse eingeben.");
    return lautRequest("POST", stationRoute(stationId, "/users"), { email: email.trim(), role });
  });
  ipcMain.handle("laut:update-user-role", (_e, { stationId, userId, role }) => {
    if (!["owner", "editor", "dj"].includes(role)) throw new Error("Ungültige DJ-Rolle.");
    return lautRequest("PATCH", stationRoute(stationId, `/users/${safeId(userId)}`), { role });
  });
  ipcMain.handle("laut:remove-user", (_e, { stationId, userId }) => lautRequest("DELETE", stationRoute(stationId, `/users/${safeId(userId)}`)));
  ipcMain.handle("laut:playlists", (_e, id) => lautRequest("GET", stationRoute(id, "/playlists")));
  ipcMain.handle("laut:playlist", (_e, { stationId, playlistId }) => lautRequest("GET", stationRoute(stationId, `/playlists/${safeId(playlistId)}`)));
  ipcMain.handle("laut:create-playlist", (_e, { stationId, title, description, color, shuffled }) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("Bitte einen vollständigen Hex-Farbwert verwenden.");
    if (!String(title || "").trim()) throw new Error("Playlist-Titel fehlt.");
    return lautRequest("POST", stationRoute(stationId, "/playlists"), { title: String(title).trim(), description: String(description || ""), color, shuffled: !!shuffled });
  });
  ipcMain.handle("laut:update-playlist", (_e, { stationId, playlistId, title, description, color, shuffled }) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("Ungültiger Hex-Farbwert.");
    return lautRequest("PATCH", stationRoute(stationId, `/playlists/${safeId(playlistId)}`), { title: String(title || "").trim(), description: String(description || ""), color, shuffled: !!shuffled });
  });
  ipcMain.handle("laut:delete-playlist", (_e, { stationId, playlistId }) => lautRequest("DELETE", stationRoute(stationId, `/playlists/${safeId(playlistId)}`)));
  ipcMain.handle("laut:add-track", (_e, { stationId, playlistId, trackId }) => lautRequest("POST", stationRoute(stationId, `/playlists/${safeId(playlistId)}`), { track_id: safeId(trackId) }));
  ipcMain.handle("laut:remove-track", (_e, { stationId, playlistId, trackId }) => lautRequest("DELETE", stationRoute(stationId, `/playlists/${safeId(playlistId)}/entries/${safeId(trackId)}`)));
  ipcMain.handle("laut:schedule", (_e, id) => lautRequest("GET", stationRoute(id, "/schedule")));
  ipcMain.handle("laut:update-schedule", (_e, { stationId, schedule }) => lautRequest("PATCH", stationRoute(stationId, "/schedule"), schedule));
}
function writeStartupLog(message) {
  try {
    const file = path.join(app.getPath("userData"), "startup.log");
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${String(message)}\\n`, "utf8");
  } catch {}
}
function sendUpdate(event, data = {}) {
  if (win && !win.isDestroyed()) win.webContents.send("updater:event", { event, ...data });
}
function startLocalServer() {
  const root = path.join(__dirname, "dist");
  const mime = {
    ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8",
    ".css":"text/css; charset=utf-8", ".json":"application/json; charset=utf-8",
    ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg",
    ".woff":"font/woff", ".woff2":"font/woff2", ".ico":"image/x-icon", ".webp":"image/webp"
  };
  return new Promise((resolve, reject) => {
    localServer = http.createServer((req, res) => {
      let pathname;
      try { pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname); }
      catch { res.writeHead(400); return res.end("Bad request"); }
      if (pathname === "/") pathname = "/index.html";
      let file = path.resolve(root, "." + pathname);
      if (!file.startsWith(root + path.sep) && file !== path.join(root, "index.html")) {
        res.writeHead(403); return res.end("Forbidden");
      }
      fs.readFile(file, (err, data) => {
        // OAuth providers return to the app URL and may append a client-side route
        // such as /auth/callback. Serve the SPA entry point for extensionless routes.
        // Real asset requests (for example .js/.css/.png) must still return 404.
        if (err && !path.extname(pathname)) {
          file = path.join(root, "index.html");
          return fs.readFile(file, (indexErr, indexData) => {
            if (indexErr) { res.writeHead(404); return res.end("Application entry point not found"); }
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options":"nosniff" });
            res.end(indexData);
          });
        }
        if (err) { res.writeHead(404); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "X-Content-Type-Options":"nosniff" });
        res.end(data);
      });
    });
    localServer.once("error", reject);
    localServer.listen(41739, "127.0.0.1", () => resolve(localServer.address().port));
  });
}
async function createWindow() {
  const port = await startLocalServer();
  win = new BrowserWindow({
    width: 1500, height: 960, minWidth: 1120, minHeight: 720,
    backgroundColor: "#09090c",
    icon: nativeImage.createFromDataURL("data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22256%22%20height%3D%22256%22%20viewBox%3D%220%200%20256%20256%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22g%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%221%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23ffb15a%22%2F%3E%3Cstop%20offset%3D%22.5%22%20stop-color%3D%22%23ff681b%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%238f240d%22%2F%3E%3C%2FlinearGradient%3E%3CradialGradient%20id%3D%22b%22%3E%3Cstop%20stop-color%3D%22%23342019%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2308080b%22%2F%3E%3C%2FradialGradient%3E%3C%2Fdefs%3E%3Crect%20x%3D%225%22%20y%3D%225%22%20width%3D%22246%22%20height%3D%22246%22%20rx%3D%2248%22%20fill%3D%22url(%23b)%22%20stroke%3D%22url(%23g)%22%20stroke-width%3D%228%22%2F%3E%3Ccircle%20cx%3D%22128%22%20cy%3D%22128%22%20r%3D%2283%22%20fill%3D%22none%22%20stroke%3D%22url(%23g)%22%20stroke-width%3D%2213%22%2F%3E%3Ccircle%20cx%3D%22128%22%20cy%3D%22128%22%20r%3D%2260%22%20fill%3D%22none%22%20stroke%3D%22%23ff8a37%22%20stroke-width%3D%225%22%2F%3E%3Ccircle%20cx%3D%22128%22%20cy%3D%22128%22%20r%3D%2213%22%20fill%3D%22%23ff8a37%22%2F%3E%3Cpath%20d%3D%22M75%2096a60%2060%200%200%201%20106-19M66%20119a83%2083%200%200%201%20145-51%22%20fill%3D%22none%22%20stroke%3D%22%23ff9a42%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M128%20128l48-25%22%20stroke%3D%22%23ff8a37%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%2F%3E%3Ctext%20x%3D%22128%22%20y%3D%22220%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2Csans-serif%22%20font-weight%3D%22900%22%20font-size%3D%2231%22%20fill%3D%22%23fff%22%3ERR%3C%2Ftext%3E%3C%2Fsvg%3E"),
    title: "Reckless Records Studio",
    show: false,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    if (level >= 2) writeStartupLog(`Renderer console error (${level}) ${sourceId}:${line} ${message}`);
  });
  win.webContents.on("render-process-gone", (_event, details) => writeStartupLog(`Renderer process gone: ${JSON.stringify(details)}`));
  win.webContents.on("did-fail-load", (_event, code, description, url) => writeStartupLog(`Page load failed ${code} ${description} ${url}`));
  win.webContents.on("preload-error", (_event, preloadPath, error) => writeStartupLog(`Preload error ${preloadPath}: ${error?.stack || error}`));
  win.webContents.on("before-input-event", (_event, input) => {
    if (input.control && input.shift && input.key.toLowerCase() === "i") win.webContents.toggleDevTools();
  });
  win.loadURL(`http://127.0.0.1:${port}/`).catch(error => writeStartupLog(`loadURL: ${error.stack || error}`));
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => { win = null; });
}

function openWebsiteWindow() {
  if (websiteWin && !websiteWin.isDestroyed()) {
    websiteWin.focus();
    return { ok: true, reused: true };
  }
  websiteWin = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1050, minHeight: 700,
    parent: win || undefined,
    backgroundColor: "#09090c",
    title: "Reckless Records · Website & Admin",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  websiteWin.on("closed", () => { websiteWin = null; });
  websiteWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  websiteWin.loadURL("https://recklessrecords.base44.app/Home");
  return { ok: true, reused: false };
}

function configureUpdater() {
  // GitHub Releases is embedded by electron-builder in app-update.yml.
  // Never store a GitHub token in the installed application.
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.on("checking-for-update", () => sendUpdate("checking"));
  autoUpdater.on("update-cancelled", info => sendUpdate("cancelled", { version: info?.version }));
  autoUpdater.on("update-available", info => sendUpdate("available", { version: info.version }));
  autoUpdater.on("update-not-available", info => sendUpdate("not-available", { version: info.version }));
  autoUpdater.on("download-progress", p => sendUpdate("progress", { percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", info => sendUpdate("downloaded", { version: info.version }));
  autoUpdater.on("error", err => sendUpdate("error", { message: err.message }));
  ipcMain.handle("updater:check", async () => {
    if (!app.isPackaged) return { ok: false, message: "Updates sind im Entwicklungsmodus deaktiviert. Bitte installierte Version verwenden." };
    try {
      const result = await autoUpdater.checkForUpdates();
      return { ok: true, updateInfo: result?.updateInfo ? { version: result.updateInfo.version } : null };
    }
    catch (e) { return { ok: false, message: e.message }; }
  });
  ipcMain.handle("updater:install", () => {
    if (app.isPackaged) autoUpdater.quitAndInstall();
    return { ok: app.isPackaged };
  });
}
app.whenReady().then(async () => {
  ipcMain.handle("app:get-version", () => app.getVersion());
  try {
    configureUpdater();
    registerLautHandlers();
    await createWindow();
    writeStartupLog("Reckless Records Studio window created successfully.");
  } catch (error) {
    writeStartupLog(`Startup failed: ${error.stack || error}`);
    const dialog = require("electron").dialog;
    dialog.showErrorBox("Reckless Records Studio – Startfehler", `${error.message || error}\n\nProtokoll: ${path.join(app.getPath("userData"), "startup.log")}`);
    app.quit();
  }
  if (app.isPackaged) {
    // Delay the first check until the renderer has opened and can show status.
    setTimeout(() => autoUpdater.checkForUpdates().catch(error => {
      writeStartupLog(`Automatic update check failed: ${error.stack || error}`);
      sendUpdate("error", { message: error.message || "Update-Prüfung fehlgeschlagen" });
    }), 7000);
  }
  app.on("activate", async () => { if (BrowserWindow.getAllWindows().length === 0) await createWindow(); });
});
app.on("before-quit", () => { if (localServer) localServer.close(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
