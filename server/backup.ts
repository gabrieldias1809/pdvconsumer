import fs from "node:fs";
import path from "node:path";
import type { BackupFileInfo } from "../shared/types";

const SQLITE_MAGIC = "SQLite format 3\0";

export function isValidSqliteBuffer(bytes: Buffer): boolean {
  if (bytes.length < 100) return false;
  return bytes.subarray(0, 16).toString("latin1") === SQLITE_MAGIC;
}

export function resolveBackupDir(dbPath: string, configuredDir?: string): string {
  const trimmed = configuredDir?.trim();
  if (trimmed) return trimmed;
  if (dbPath === ":memory:") {
    return path.join(process.cwd(), "data", "backups");
  }
  return path.join(path.dirname(dbPath), "backups");
}

function timestampSlug(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${y}-${m}-${d}_${hh}-${mm}-${ss}`;
}

export function listBackupsInDir(dir: string): BackupFileInfo[] {
  if (!dir || !fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: BackupFileInfo[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".db")) continue;
    const fullPath = path.join(dir, entry.name);
    try {
      const stat = fs.statSync(fullPath);
      results.push({
        filename: entry.name,
        fullPath,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      });
    } catch {
      // Ignore transient files
    }
  }

  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createBackupFile(options: {
  bytes: Buffer;
  backupDir: string;
  prefix?: string;
  retention?: number;
}): BackupFileInfo {
  if (!isValidSqliteBuffer(options.bytes)) {
    throw new Error("Os dados exportados não formam um banco SQLite válido.");
  }

  fs.mkdirSync(options.backupDir, { recursive: true });
  const prefix = options.prefix || "balcao-facil";
  const filename = `${prefix}-${timestampSlug()}.db`;
  const fullPath = path.join(options.backupDir, filename);
  const tmpPath = `${fullPath}.tmp`;

  fs.writeFileSync(tmpPath, options.bytes);
  try {
    fs.renameSync(tmpPath, fullPath);
  } catch {
    fs.copyFileSync(tmpPath, fullPath);
    fs.unlinkSync(tmpPath);
  }

  const retention = Math.max(1, Math.min(options.retention ?? 30, 365));
  const managed = listBackupsInDir(options.backupDir).filter(
    (b) => b.filename.startsWith("balcao-facil-") && !b.filename.includes("pre-restore"),
  );
  for (const old of managed.slice(retention)) {
    try {
      fs.unlinkSync(old.fullPath);
    } catch {
      // Best-effort cleanup
    }
  }

  const stat = fs.statSync(fullPath);
  return {
    filename,
    fullPath,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  };
}

export function hasBackupForToday(dir: string): boolean {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const todayPrefix = `balcao-facil-${y}-${m}-${d}`;
  return listBackupsInDir(dir).some((b) => b.filename.startsWith(todayPrefix));
}
