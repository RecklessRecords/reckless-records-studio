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
  const [routePath, routeQuery] = String(route).split("?");
  if (!/^\/[a-zA-Z0-9_{},\-/]+$/.test(routePath) || (routeQuery && !/^[a-zA-Z0-9_=%&.\-]+$/.test(routeQuery))) throw new Error("Ungültiger API-Pfad.");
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
  ipcMain.handle("laut:search-tracks", (_e, { stationId, query }) => {
    const q=String(query||"").trim(); if(!q) throw new Error("Suchbegriff fehlt.");
    return lautRequest("GET",stationRoute(stationId,"/tracks")+"?title="+encodeURIComponent(q));
  });
  ipcMain.handle("laut:update-track", (_e,{stationId,trackId,title,artist,album,genre})=>{
    const body={}; for(const [k,v] of Object.entries({title,artist,album,genre})) if(typeof v==="string"&&v.trim()) body[k]=v.trim();
    if(!Object.keys(body).length) throw new Error("Keine Änderungen angegeben.");
    return lautRequest("PATCH",stationRoute(stationId,`/tracks/${safeId(trackId)}`),body);
  });
  ipcMain.handle("laut:move-track",async(_e,{stationId,fromPlaylistId,toPlaylistId,trackId})=>{
    const from=safeId(fromPlaylistId),to=safeId(toPlaylistId),track=safeId(trackId);
    if(from===to) throw new Error("Quell- und Ziel-Playlist sind identisch.");
    await lautRequest("POST",stationRoute(stationId,`/playlists/${to}`),{track_id:track});
    try{await lautRequest("DELETE",stationRoute(stationId,`/playlists/${from}/entries/${track}`));}
    catch(e){throw new Error("Track wurde hinzugefügt, aber nicht aus der Quelle entfernt: "+e.message);}
    return {ok:true};
  });
  ipcMain.handle("laut:reorder-tracks",async(_e,{stationId,playlistId,trackIds})=>{
    const sid=safeId(stationId),pid=safeId(playlistId);
    if(!Array.isArray(trackIds)||trackIds.length>500||trackIds.some(x=>!Number.isInteger(Number(x))||Number(x)<1)) throw new Error("Ungültige Reihenfolge.");
    const ids=trackIds.map(Number); if(new Set(ids).size!==ids.length) throw new Error("Doppelte Tracks können nicht sortiert werden.");
    const route=stationRoute(sid,`/playlists/${pid}`),current=await lautRequest("GET",route);
    const old=(current.entries||[]).map(x=>Number(x.track_id));
    if(old.length!==ids.length||old.some(x=>!ids.includes(x))) throw new Error("Playlist hat sich geändert. Bitte neu laden.");
    for(const id of old) await lautRequest("DELETE",stationRoute(sid,`/playlists/${pid}/entries/${id}`));
    let done=0; try{for(const id of ids){await lautRequest("POST",route,{track_id:id});done++;}}
    catch(e){throw new Error(`Reihenfolge nur teilweise gespeichert (${done}/${ids.length}). Bitte Playlist prüfen: ${e.message}`);}
    return {ok:true,count:done};
  });
  ipcMain.handle("laut:upload-track",async(_e,{stationId,bytes,fileName,mimeType,title,artist})=>{
    const sid=safeId(stationId); if(!bytes||!/\\.mp3$/i.test(fileName||"")) throw new Error("Bitte eine MP3-Datei auswählen.");
    const buffer=Buffer.from(bytes); if(buffer.length>100*1024*1024) throw new Error("Datei ist größer als 100 MB.");
    const form=new FormData(); form.append("file",new Blob([buffer],{type:mimeType||"audio/mpeg"}),fileName);
    if(title) form.append("title",String(title)); if(artist) form.append("artist",String(artist));
    const response=await fetch(LAUT_API+stationRoute(sid,"/tracks"),{method:"POST",headers:{Authorization:`Bearer ${readLautToken()}`,Origin:"LautfmMCP",Accept:"application/json"},body:form});
    const raw=await response.text(); let data=null; try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
    if(!response.ok) throw new Error(data?.messages||data?.message||data?.error||`Upload-API Fehler ${response.status}`);
    return data;
  });
  ipcMain.handle("laut:tracks-by-ids", (_e, { stationId, trackIds }) => {
    if (!Array.isArray(trackIds) || !trackIds.length || trackIds.length > 100) throw new Error("Bitte 1 bis 100 Track-IDs übergeben.");
    const ids = trackIds.map(safeId);
    return lautRequest("GET", stationRoute(stationId, "/tracks/" + ids.join(",")));
  });
  ipcMain.handle("laut:listener-stats", (_e, id) => lautRequest("GET", stationRoute(id, "/stats")));
  ipcMain.handle("laut:track-stats", (_e, { stationId, period }) => {
    let suffix = "/tracks/stats";
    if (period) {
      if (period !== "24h" && !/^\d{4}-\d{2}-\d{2}$/.test(String(period))) throw new Error("Ungültiger Statistikzeitraum.");
      suffix += "/" + period;
    }
    return lautRequest("GET", stationRoute(stationId, suffix));
  });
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
    icon: nativeImage.createFromPath(path.join(__dirname, "build", "icon.ico")),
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
  win.once("ready-to-show", () => { if (!win.isMaximized()) win.maximize(); win.show(); });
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
    show: false,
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
  websiteWin.once("ready-to-show", () => { if (websiteWin && !websiteWin.isDestroyed()) { websiteWin.maximize(); websiteWin.show(); } });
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
