const { app, BrowserWindow, ipcMain, safeStorage, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");

if (process.env.APP_USER_DATA_DIR)
  app.setPath("userData", process.env.APP_USER_DATA_DIR);

const storageFile = () =>
  path.join(app.getPath("userData"), "secure-storage.json");

async function readSecrets() {
  try {
    const encrypted = JSON.parse(await fs.readFile(storageFile(), "utf8"));
    return Object.fromEntries(
      Object.entries(encrypted).map(([key, value]) => [
        key,
        safeStorage.decryptString(Buffer.from(value, "base64")),
      ]),
    );
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

async function writeSecrets(secrets) {
  const encrypted = Object.fromEntries(
    Object.entries(secrets).map(([key, value]) => [
      key,
      safeStorage.encryptString(value).toString("base64"),
    ]),
  );
  await fs.mkdir(path.dirname(storageFile()), { recursive: true });
  await fs.writeFile(storageFile(), JSON.stringify(encrypted), { mode: 0o600 });
}

function registerStorage() {
  ipcMain.handle(
    "storage:get",
    async (_event, key) => (await readSecrets())[key],
  );
  ipcMain.handle("storage:set", async (_event, key, value) => {
    const secrets = await readSecrets();
    secrets[key] = value;
    await writeSecrets(secrets);
  });
  ipcMain.handle("storage:delete", async (_event, key) => {
    const secrets = await readSecrets();
    delete secrets[key];
    await writeSecrets(secrets);
  });
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 800,
    minHeight: 600,
    show: false,
    backgroundColor: "#f7f8f5",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  if (process.env.WEB_URL) {
    await window.loadURL(process.env.WEB_URL);
  } else {
    const bundled = path.join(process.resourcesPath ?? "", "web", "index.html");
    const development = path.join(__dirname, "../web/dist/index.html");
    await window.loadFile(app.isPackaged ? bundled : development);
  }
}

app
  .whenReady()
  .then(async () => {
    registerStorage();
    await createWindow();
    if (app.isPackaged && process.env.UPDATE_FEED_URL) {
      const { autoUpdater } = await import("electron-updater");
      autoUpdater.setFeedURL({
        provider: "generic",
        url: process.env.UPDATE_FEED_URL,
      });
      void autoUpdater.checkForUpdatesAndNotify();
    }
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow();
    });
  })
  .catch((error) => {
    console.error(error);
    app.quit();
  });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
