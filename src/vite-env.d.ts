/// <reference types="vite/client" />

interface BalcaoDesktopBridge {
  isElectron: boolean;
  platform: string;
  pickBackupDir?: () => Promise<string | null>;
  openFolder?: (folderPath: string) => Promise<void>;
}

declare global {
  interface Window {
    balcaoDesktop?: BalcaoDesktopBridge;
  }
}

export {};
