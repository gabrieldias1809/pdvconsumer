import express from "express";
import cors from "cors";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { PdvDatabase, type ProtectedAction } from "./database";
import { FileLogger } from "./logger";
import type {
  CashMovementType,
  CreateSaleInput,
  ProductInput,
  RealtimeSyncEvent,
  StockAdjustmentInput,
  SystemInfo,
  UpdateSettingsInput,
} from "../shared/types";

export interface LocalServerHandle {
  server: http.Server;
  db: PdvDatabase;
  port: number;
  lanUrls: string[];
  close: () => Promise<void>;
}

export function getLanUrls(port: number): string[] {
  const urls: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === "IPv4" && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

export function createApp(
  db: PdvDatabase,
  options: {
    port: number;
    staticDir?: string;
    version?: string;
    logger?: FileLogger;
  },
): { app: express.Express; closeSse: () => void } {
  const app = express();
  const logger = options.logger ?? new FileLogger(db.dbPath);

  app.use(cors());
  app.use(express.json({ limit: "32mb" }));

  // ---- SSE Realtime Broadcast Hub ----
  const sseClients = new Set<express.Response>();

  const broadcast = (topic: RealtimeSyncEvent["topic"]) => {
    const payload: RealtimeSyncEvent = {
      type: "sync",
      topic,
      ts: new Date().toISOString(),
    };
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  const heartbeat = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(": ping\n\n");
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25000);
  heartbeat.unref?.();

  const closeSse = () => {
    clearInterval(heartbeat);
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
  };

  const handleError = (res: express.Response, error: unknown) => {
    const message =
      error instanceof Error ? error.message : "Erro interno inesperado.";
    logger.error("API error", error);
    res.status(400).json({ error: message });
  };

  const readPinHeader = (req: express.Request): string => {
    const raw = req.header("x-manager-pin");
    return typeof raw === "string" ? raw.trim() : "";
  };

  const enforcePin = (
    req: express.Request,
    res: express.Response,
    action: ProtectedAction | "always_if_set",
  ): boolean => {
    const required =
      action === "always_if_set"
        ? db.getSettings().has_manager_pin
        : db.isPinRequiredFor(action);
    if (!required) return true;

    const pin = readPinHeader(req);
    if (!pin) {
      res.status(403).json({
        error: "PIN de gerente obrigatório para esta operação.",
        code: "MANAGER_PIN_REQUIRED",
      });
      return false;
    }
    if (!db.verifyManagerPin(pin)) {
      res.status(403).json({
        error: "PIN de gerente incorreto.",
        code: "MANAGER_PIN_INVALID",
      });
      return false;
    }
    return true;
  };

  // ---- Health, System & Realtime Events ----

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get("/api/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: "connected", ts: new Date().toISOString() })}\n\n`);

    sseClients.add(res);
    req.on("close", () => {
      sseClients.delete(res);
    });
  });

  app.get("/api/system", (_req, res) => {
    const info: SystemInfo = {
      appName: "BalcãoFácil PDV",
      version: options.version ?? "1.1.0",
      port: options.port,
      lanUrls: getLanUrls(options.port),
      dbPath: db.dbPath,
      connectedClients: sseClients.size,
    };
    res.json(info);
  });

  // ---- Settings & Security ----

  app.get("/api/settings", (_req, res) => {
    res.json(db.getSettings());
  });

  app.put("/api/settings", (req, res) => {
    if (!enforcePin(req, res, "always_if_set")) return;
    try {
      const updated = db.updateSettings((req.body ?? {}) as UpdateSettingsInput);
      logger.info("Settings updated");
      broadcast("settings");
      res.json(updated);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/security/verify-pin", (req, res) => {
    const pin = typeof req.body?.pin === "string" ? req.body.pin : "";
    const valid = db.verifyManagerPin(pin);
    res.json({ valid });
  });

  // ---- Backups & Restore ----

  app.get("/api/backups", (_req, res) => {
    try {
      res.json(db.listBackups());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/backups/now", (_req, res) => {
    try {
      const info = db.createBackup("balcao-facil");
      logger.info("Manual backup created", info.filename);
      broadcast("backup");
      res.status(201).json(info);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/backups/download", (_req, res) => {
    try {
      const bytes = db.exportBytes();
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="balcao-facil-backup-${stamp}.db"`,
      );
      res.send(bytes);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/backups/restore", (req, res) => {
    if (!enforcePin(req, res, "always_if_set")) return;
    try {
      let bytes: Buffer | null = null;
      const filename =
        typeof req.body?.filename === "string" ? req.body.filename.trim() : "";
      const base64 =
        typeof req.body?.base64 === "string" ? req.body.base64.trim() : "";

      if (filename) {
        const backups = db.listBackups();
        const found = backups.find((b) => b.filename === filename);
        if (!found) {
          res.status(404).json({ error: "Arquivo de backup não encontrado na pasta." });
          return;
        }
        bytes = fs.readFileSync(found.fullPath);
      } else if (base64) {
        bytes = Buffer.from(base64, "base64");
      } else {
        res.status(400).json({ error: "Selecione um backup para restaurar." });
        return;
      }

      const result = db.restoreFromBytes(bytes);
      logger.info("Backup restored", {
        source: filename || "upload",
        safetyBackup: result.safetyBackup?.filename,
      });
      broadcast("backup");
      res.json({ ok: true, safetyBackup: result.safetyBackup });
    } catch (error) {
      handleError(res, error);
    }
  });

  // ---- Categories ----
  app.get("/api/categories", (_req, res) => {
    res.json(db.listCategories());
  });

  app.post("/api/categories", (req, res) => {
    if (!enforcePin(req, res, "product_edit")) return;
    try {
      const cat = db.createCategory(req.body ?? {});
      broadcast("product");
      res.status(201).json(cat);
    } catch (error) {
      handleError(res, error);
    }
  });

  // ---- Products ----
  app.get("/api/products", (req, res) => {
    try {
      const includeInactive = req.query.includeInactive === "true";
      const categoryId = req.query.categoryId
        ? Number(req.query.categoryId)
        : undefined;
      const search =
        typeof req.query.search === "string" ? req.query.search : undefined;
      res.json(db.listProducts({ includeInactive, categoryId, search }));
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/products/barcode/:code", (req, res) => {
    const product = db.getProductByBarcode(req.params.code);
    if (!product) {
      res.status(404).json({ error: "Produto não encontrado para este código." });
      return;
    }
    res.json(product);
  });

  app.post("/api/products", (req, res) => {
    if (!enforcePin(req, res, "product_edit")) return;
    try {
      const product = db.createProduct(req.body as ProductInput);
      broadcast("product");
      res.status(201).json(product);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.put("/api/products/:id", (req, res) => {
    const body = (req.body ?? {}) as Partial<ProductInput>;
    const keys = Object.keys(body);
    const isOnlyFavoriteToggle = keys.length === 1 && keys[0] === "is_favorite";
    if (!isOnlyFavoriteToggle && !enforcePin(req, res, "product_edit")) return;

    try {
      const product = db.updateProduct(Number(req.params.id), body);
      broadcast("product");
      res.json(product);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.delete("/api/products/:id", (req, res) => {
    if (!enforcePin(req, res, "product_edit")) return;
    try {
      const result = db.deleteProduct(Number(req.params.id));
      broadcast("product");
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // ---- Stock ----
  app.get("/api/stock/movements", (req, res) => {
    try {
      const productId = req.query.productId
        ? Number(req.query.productId)
        : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 80;
      res.json(db.listStockMovements({ productId, limit }));
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/stock/adjust", (req, res) => {
    if (!enforcePin(req, res, "stock_adjust")) return;
    try {
      const result = db.adjustStock(req.body as StockAdjustmentInput);
      broadcast("stock");
      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // ---- Sales ----
  app.get("/api/sales", (req, res) => {
    try {
      const from = typeof req.query.from === "string" ? req.query.from : undefined;
      const to = typeof req.query.to === "string" ? req.query.to : undefined;
      const status =
        typeof req.query.status === "string" ? req.query.status : undefined;
      const paymentMethod =
        typeof req.query.paymentMethod === "string"
          ? req.query.paymentMethod
          : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      res.json(db.listSales({ from, to, status, paymentMethod, limit }));
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/sales", (req, res) => {
    try {
      const sale = db.createSale(req.body as CreateSaleInput);
      broadcast("sale");
      res.status(201).json(sale);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/sales/:id/cancel", (req, res) => {
    if (!enforcePin(req, res, "cancel_sale")) return;
    try {
      const sale = db.cancelSale(Number(req.params.id));
      broadcast("sale");
      res.json(sale);
    } catch (error) {
      handleError(res, error);
    }
  });

  // ---- Cash Register ----
  app.get("/api/cash/summary", (_req, res) => {
    try {
      res.json(db.getCashSummary());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/cash/open", (req, res) => {
    try {
      const session = db.openCashSession(req.body ?? {});
      broadcast("cash");
      res.status(201).json(session);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/cash/movements", (req, res) => {
    try {
      const body = req.body as {
        type: CashMovementType;
        amount_cents: number;
        reason?: string;
      };
      const movement = db.addCashMovement(body);
      broadcast("cash");
      res.status(201).json(movement);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/cash/close", (req, res) => {
    if (!enforcePin(req, res, "cash_close")) return;
    try {
      const result = db.closeCashSession(req.body ?? {});
      if (result.backup) {
        logger.info("Automatic backup created on cash close", result.backup.filename);
      }
      broadcast("cash");
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // ---- Reports ----
  app.get("/api/reports/summary", (req, res) => {
    try {
      const from = typeof req.query.from === "string" ? req.query.from : undefined;
      const to = typeof req.query.to === "string" ? req.query.to : undefined;
      res.json(db.getReportSummary(from, to));
    } catch (error) {
      handleError(res, error);
    }
  });

  // Serve built frontend for Electron prod & LAN devices
  if (options.staticDir && fs.existsSync(options.staticDir)) {
    app.use(express.static(options.staticDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(options.staticDir!, "index.html"));
    });
  }

  return { app, closeSse };
}

export async function startLocalServer(options: {
  dbPath: string;
  port?: number;
  staticDir?: string;
  host?: string;
}): Promise<LocalServerHandle> {
  const port = options.port ?? Number(process.env.PDV_PORT || 3456);
  const host = options.host ?? "0.0.0.0";
  const logger = new FileLogger(options.dbPath);
  const db = await PdvDatabase.open(options.dbPath);

  try {
    const daily = db.ensureDailyBackupIfDue();
    if (daily) {
      logger.info("Daily automatic backup created", daily.filename);
    }
  } catch (error) {
    logger.warn("Daily automatic backup failed", error);
  }

  const { app, closeSse } = createApp(db, {
    port,
    staticDir: options.staticDir,
    logger,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort =
    address && typeof address === "object" ? address.port : port;
  logger.info("Server started", { port: actualPort, dbPath: options.dbPath });

  return {
    server,
    db,
    port: actualPort,
    lanUrls: getLanUrls(actualPort),
    close: async () => {
      closeSse();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      logger.info("Server stopped");
    },
  };
}
