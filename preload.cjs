const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("studioInfo", {
  platform: process.platform,
  openWebsite: () => ipcRenderer.invoke("website:open"),
  laut: {
    tokenStatus: () => ipcRenderer.invoke("laut:token-status"),
    saveToken: token => ipcRenderer.invoke("laut:save-token", token),
    clearToken: () => ipcRenderer.invoke("laut:clear-token"),
    stations: () => ipcRenderer.invoke("laut:stations"),
    users: stationId => ipcRenderer.invoke("laut:users", stationId),
    inviteUser: data => ipcRenderer.invoke("laut:invite-user", data),
    updateUserRole: data => ipcRenderer.invoke("laut:update-user-role", data),
    removeUser: data => ipcRenderer.invoke("laut:remove-user", data),
    playlists: stationId => ipcRenderer.invoke("laut:playlists", stationId),
    playlist: data => ipcRenderer.invoke("laut:playlist", data),
    createPlaylist: data => ipcRenderer.invoke("laut:create-playlist", data),
    updatePlaylist: data => ipcRenderer.invoke("laut:update-playlist", data),
    deletePlaylist: data => ipcRenderer.invoke("laut:delete-playlist", data),
    addTrack: data => ipcRenderer.invoke("laut:add-track", data),
    removeTrack: data => ipcRenderer.invoke("laut:remove-track", data),
    searchTracks: data => ipcRenderer.invoke("laut:search-tracks", data),
    updateTrack: data => ipcRenderer.invoke("laut:update-track", data),
    moveTrack: data => ipcRenderer.invoke("laut:move-track", data),
    reorderTracks: data => ipcRenderer.invoke("laut:reorder-tracks", data),
    uploadTrack: data => ipcRenderer.invoke("laut:upload-track", data),
    schedule: stationId => ipcRenderer.invoke("laut:schedule", stationId),
    updateSchedule: data => ipcRenderer.invoke("laut:update-schedule", data)
  },
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  checkForUpdates: () => ipcRenderer.invoke("updater:check"),
  installUpdate: () => ipcRenderer.invoke("updater:install"),
  onUpdaterEvent: callback => ipcRenderer.on("updater:event", (_event, data) => callback(data))
});
