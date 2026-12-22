import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("balcaoDesktop", {
  isElectron: true,
  platform: process.platform,
  pickBackupDir: (): Promise<string | null> =>
    ipcRenderer.invoke("dialog:pickBackupDir"),
  openFolder: (folderPath: string): Promise<void> =>
    ipcRenderer.invoke("shell:openFolder", folderPath),
});
