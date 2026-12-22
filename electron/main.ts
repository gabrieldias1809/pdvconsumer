import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import path from "node:path";
import { startLocalServer, type LocalServerHandle } from "../server/httpServer";

let mainWindow: BrowserWindow | null = null;
let serverHandle: LocalServerHandle | null = null;

ipcMain.handle("dialog:pickBackupDir", async () => {
  const result = await dialog.showOpenDialog({
    title: "Escolher pasta para backups automáticos (ex.: Google Drive ou OneDrive)",
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle("shell:openFolder", async (_event, folderPath: string) => {
  if (typeof folderPath === "string" && folderPath.trim()) {
    await shell.openPath(folderPath);
  }
});

async function createMainWindow(): Promise<void> {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  const port = Number(process.env.PDV_PORT || 3456);

  if (!devServerUrl) {
    const dbPath = path.join(app.getPath("userData"), "balcao-facil.db");
    const staticDir = path.join(__dirname, "..", "dist");
    serverHandle = await startLocalServer({ dbPath, port, staticDir });
  }

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    title: "BalcãoFácil PDV — Venda Rápida & Gestão de Bebidas",
    backgroundColor: "#0f172a",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
  } else {
    const actualPort = serverHandle?.port ?? port;
    await mainWindow.loadURL(`http://127.0.0.1:${actualPort}`);
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  void createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on("window-all-closed", async () => {
  if (serverHandle) {
    await serverHandle.close();
    serverHandle = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});
