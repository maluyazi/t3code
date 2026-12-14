const {
  app,
  BrowserWindow,
  ipcMain,
  net,
  protocol,
  safeStorage,
  shell,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");

const APP_SCHEME = "app";
const APP_ORIGIN = `${APP_SCHEME}://local`;

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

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

function registerBundledProtocol() {
  const webRoot = app.isPackaged
    ? path.join(process.resourcesPath ?? "", "web")
    : path.resolve(__dirname, "../web/dist");

  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url);
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const candidate = path.resolve(webRoot, `.${pathname}`);
    const relative = path.relative(webRoot, candidate);
    const isInsideRoot =
      relative !== "" &&
      !relative.startsWith("..") &&
      !path.isAbsolute(relative);
    const safePath = isInsideRoot
      ? candidate
      : path.join(webRoot, "index.html");
    return net.fetch(pathToFileURL(safePath).toString());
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
    await window.loadURL(`${APP_ORIGIN}/`);
  }
}

app
  .whenReady()
  .then(async () => {
    registerStorage();
    registerBundledProtocol();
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
