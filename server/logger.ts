import fs from "node:fs";
import path from "node:path";

export class FileLogger {
  private readonly logDir: string | null;

  constructor(dbPath: string) {
    if (dbPath === ":memory:") {
      this.logDir = null;
      return;
    }
    this.logDir = path.join(path.dirname(dbPath), "logs");
    try {
      fs.mkdirSync(this.logDir, { recursive: true });
    } catch {
      this.logDir = null;
    }
  }

  private write(level: "INFO" | "WARN" | "ERROR", message: string, detail?: unknown) {
    if (!this.logDir) return;
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const file = path.join(this.logDir, `pdv-${y}-${m}-${d}.log`);
    const extra =
      detail !== undefined
        ? ` | ${detail instanceof Error ? detail.stack ?? detail.message : JSON.stringify(detail)}`
        : "";
    const line = `[${now.toISOString()}] [${level}] ${message}${extra}\n`;
    try {
      fs.appendFileSync(file, line, "utf-8");
    } catch {
      // Never crash the POS because of log write errors
    }
  }

  info(message: string, detail?: unknown) {
    this.write("INFO", message, detail);
  }

  warn(message: string, detail?: unknown) {
    this.write("WARN", message, detail);
  }

  error(message: string, detail?: unknown) {
    this.write("ERROR", message, detail);
  }
}
