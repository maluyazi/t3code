const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("appPlatform", {
  platform: "desktop",
  apiUrl: process.env.APP_API_URL || "",
  storage: {
    get: (key) => ipcRenderer.invoke("storage:get", key),
    set: (key, value) => ipcRenderer.invoke("storage:set", key, value),
    delete: (key) => ipcRenderer.invoke("storage:delete", key),
  },
});
