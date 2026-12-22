import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from "sql.js";
import type {
  AppSettings,
  BackupFileInfo,
  CashMovement,
  CashMovementType,
  CashSession,
  CashSummary,
  Category,
  CreateSaleInput,
  DailyRevenuePoint,
  PaymentMethod,
  Product,
  ProductInput,
  ReportSummary,
  Sale,
  SaleItem,
  SalePayment,
  SinglePaymentMethod,
  StockAdjustmentInput,
  StockMovement,
  TopProductStat,
  UpdateSettingsInput,
} from "../shared/types";
import {
  createBackupFile,
  hasBackupForToday,
  isValidSqliteBuffer,
  listBackupsInDir,
  resolveBackupDir,
} from "./backup";
import { SEED_CATEGORIES, SEED_PRODUCTS } from "./seed";

const SINGLE_PAYMENTS: readonly SinglePaymentMethod[] = [
  "pix",
  "dinheiro",
  "debito",
  "credito",
];

function nowIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absOff = Math.abs(offsetMin);
  const oh = String(Math.floor(absOff / 60)).padStart(2, "0");
  const om = String(absOff % 60).padStart(2, "0");
  return `${y}-${m}-${day}T${hh}:${mm}:${ss}${sign}${oh}:${om}`;
}

function localDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function hashPin(pin: string, salt?: string): string {
  const s = salt ?? crypto.randomBytes(16).toString("hex");
  const digest = crypto
    .createHash("sha256")
    .update(`${s}:${pin}`)
    .digest("hex");
  return `${s}:${digest}`;
}

function verifyPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = hashPin(pin, salt).split(":")[1];
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function resolveWasmFile(): string {
  const candidates = [
    path.join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
    path.join(process.cwd(), "dist-electron", "sql-wasm.wasm"),
    path.join(__dirname, "sql-wasm.wasm"),
    path.join(__dirname, "..", "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export type ProtectedAction =
  | "cancel_sale"
  | "stock_adjust"
  | "product_edit"
  | "cash_close";

export class PdvDatabase {
  private readonly sqlModule: SqlJsStatic;
  private db: Database;
  public readonly dbPath: string;
  private readonly persistToDisk: boolean;

  private constructor(
    sqlModule: SqlJsStatic,
    db: Database,
    dbPath: string,
    persistToDisk: boolean,
  ) {
    this.sqlModule = sqlModule;
    this.db = db;
    this.dbPath = dbPath;
    this.persistToDisk = persistToDisk;
    this.initSchema();
    this.seedIfEmpty();
    this.backfillSalePayments();
  }

  static async open(dbPath: string): Promise<PdvDatabase> {
    const wasmFile = resolveWasmFile();
    const SQL = await initSqlJs({
      locateFile: () => wasmFile,
    });

    const persistToDisk = dbPath !== ":memory:";
    let db: Database;

    if (persistToDisk) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      if (fs.existsSync(dbPath)) {
        const bytes = fs.readFileSync(dbPath);
        db = new SQL.Database(bytes);
      } else {
        db = new SQL.Database();
      }
    } else {
      db = new SQL.Database();
    }

    return new PdvDatabase(SQL, db, dbPath, persistToDisk);
  }

  close(): void {
    this.save();
    this.db.close();
  }

  exportBytes(): Buffer {
    return Buffer.from(this.db.export());
  }

  private save(): void {
    if (!this.persistToDisk) return;
    const data = this.exportBytes();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, data);
    try {
      fs.renameSync(tmpPath, this.dbPath);
    } catch {
      fs.copyFileSync(tmpPath, this.dbPath);
      fs.unlinkSync(tmpPath);
    }
  }

  private run(sql: string, params: SqlValue[] = []): void {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
  }

  private all<T>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    const rows: T[] = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as unknown as T);
      }
    } finally {
      stmt.free();
    }
    return rows;
  }

  private get<T>(sql: string, params: SqlValue[] = []): T | null {
    const rows = this.all<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  private lastInsertId(): number {
    const row = this.get<{ id: number }>("SELECT last_insert_rowid() AS id");
    return Number(row?.id ?? 0);
  }

  private initSchema(): void {
    this.db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL DEFAULT '#0284c7',
        icon TEXT NOT NULL DEFAULT 'package',
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        barcode TEXT NOT NULL DEFAULT '',
        price_cents INTEGER NOT NULL,
        cost_cents INTEGER NOT NULL DEFAULT 0,
        stock_qty INTEGER NOT NULL DEFAULT 0,
        min_stock_qty INTEGER NOT NULL DEFAULT 5,
        pack_qty INTEGER,
        pack_price_cents INTEGER,
        unit TEXT NOT NULL DEFAULT 'un',
        is_favorite INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id)
      );

      CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
      CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);

      CREATE TABLE IF NOT EXISTS cash_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operator_name TEXT NOT NULL DEFAULT 'Operador',
        opening_balance_cents INTEGER NOT NULL DEFAULT 0,
        closing_balance_cents INTEGER,
        expected_balance_cents INTEGER,
        status TEXT NOT NULL DEFAULT 'open',
        opened_at TEXT NOT NULL,
        closed_at TEXT,
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS cash_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cash_session_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (cash_session_id) REFERENCES cash_sessions(id)
      );

      CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_number INTEGER NOT NULL UNIQUE,
        cash_session_id INTEGER,
        subtotal_cents INTEGER NOT NULL,
        discount_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        received_cents INTEGER NOT NULL DEFAULT 0,
        change_cents INTEGER NOT NULL DEFAULT 0,
        customer_name TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        mode TEXT NOT NULL DEFAULT 'normal',
        status TEXT NOT NULL DEFAULT 'completed',
        created_at TEXT NOT NULL,
        cancelled_at TEXT,
        FOREIGN KEY (cash_session_id) REFERENCES cash_sessions(id)
      );

      CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at);

      CREATE TABLE IF NOT EXISTS sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_price_cents INTEGER NOT NULL,
        cost_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL,
        FOREIGN KEY (sale_id) REFERENCES sales(id),
        FOREIGN KEY (product_id) REFERENCES products(id)
      );

      CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);

      CREATE TABLE IF NOT EXISTS sale_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        FOREIGN KEY (sale_id) REFERENCES sales(id)
      );

      CREATE INDEX IF NOT EXISTS idx_sale_payments_sale_id ON sale_payments(sale_id);

      CREATE TABLE IF NOT EXISTS stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        qty_delta INTEGER NOT NULL,
        stock_after INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        reference_sale_id INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (product_id) REFERENCES products(id),
        FOREIGN KEY (reference_sale_id) REFERENCES sales(id)
      );

      CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at);
    `);
  }

  private backfillSalePayments(): void {
    const missing = this.all<{
      id: number;
      payment_method: string;
      total_cents: number;
    }>(
      `SELECT s.id, s.payment_method, s.total_cents
       FROM sales s
       LEFT JOIN sale_payments sp ON sp.sale_id = s.id
       WHERE sp.id IS NULL`,
    );
    if (missing.length === 0) return;

    this.db.run("BEGIN");
    try {
      for (const row of missing) {
        const method: SinglePaymentMethod = (
          SINGLE_PAYMENTS as readonly string[]
        ).includes(row.payment_method)
          ? (row.payment_method as SinglePaymentMethod)
          : "dinheiro";
        this.run(
          "INSERT INTO sale_payments (sale_id, payment_method, amount_cents) VALUES (?, ?, ?)",
          [row.id, method, row.total_cents],
        );
      }
      this.db.run("COMMIT");
      this.save();
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  private seedIfEmpty(): void {
    const countRow = this.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM categories",
    );
    if (Number(countRow?.count ?? 0) > 0) return;

    const now = nowIso();
    const categoryIdByName = new Map<string, number>();

    this.db.run("BEGIN");
    try {
      for (const cat of SEED_CATEGORIES) {
        this.run(
          "INSERT INTO categories (name, color, icon, sort_order) VALUES (?, ?, ?, ?)",
          [cat.name, cat.color, cat.icon, cat.sort_order],
        );
        categoryIdByName.set(cat.name, this.lastInsertId());
      }

      for (const item of SEED_PRODUCTS) {
        const categoryId = categoryIdByName.get(item.category_name);
        if (!categoryId) continue;
        this.run(
          `INSERT INTO products (
            category_id, name, short_name, barcode, price_cents, cost_cents,
            stock_qty, min_stock_qty, pack_qty, pack_price_cents, unit,
            is_favorite, active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          [
            categoryId,
            item.name,
            item.short_name ?? item.name,
            item.barcode ?? "",
            item.price_cents,
            item.cost_cents ?? 0,
            item.stock_qty ?? 0,
            item.min_stock_qty ?? 5,
            item.pack_qty ?? null,
            item.pack_price_cents ?? null,
            item.unit ?? "un",
            item.is_favorite ?? 0,
            now,
            now,
          ],
        );
      }

      this.run(
        `INSERT INTO cash_sessions (
          operator_name, opening_balance_cents, status, opened_at, notes
        ) VALUES (?, ?, 'open', ?, ?)`,
        ["Caixa Principal", 20000, now, "Abertura inicial automática"],
      );

      this.db.run("COMMIT");
      this.save();
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  // ---- Settings & Manager PIN ----

  private getSettingRaw(key: string): string | null {
    const row = this.get<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = ?",
      [key],
    );
    return row ? row.value : null;
  }

  private setSettingRaw(key: string, value: string | null): void {
    if (value === null) {
      this.run("DELETE FROM app_settings WHERE key = ?", [key]);
    } else {
      this.run(
        "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, value],
      );
    }
  }

  getSettings(): AppSettings {
    const configuredDir = this.getSettingRaw("backup_dir") ?? "";
    const retentionRaw = Number.parseInt(
      this.getSettingRaw("backup_retention") ?? "30",
      10,
    );
    const pinHash = this.getSettingRaw("manager_pin_hash");

    return {
      backup_dir: resolveBackupDir(this.dbPath, configuredDir),
      backup_retention:
        Number.isFinite(retentionRaw) && retentionRaw >= 1
          ? Math.min(retentionRaw, 365)
          : 30,
      auto_backup_daily: (this.getSettingRaw("auto_backup_daily") ?? "1") === "1",
      backup_on_close_cash:
        (this.getSettingRaw("backup_on_close_cash") ?? "1") === "1",
      has_manager_pin: Boolean(pinHash),
      require_pin_cancel_sale:
        (this.getSettingRaw("require_pin_cancel_sale") ?? "1") === "1",
      require_pin_stock_adjust:
        (this.getSettingRaw("require_pin_stock_adjust") ?? "1") === "1",
      require_pin_product_edit:
        (this.getSettingRaw("require_pin_product_edit") ?? "1") === "1",
      require_pin_cash_close:
        (this.getSettingRaw("require_pin_cash_close") ?? "1") === "1",
      last_backup_at: this.getSettingRaw("last_backup_at"),
    };
  }

  updateSettings(input: UpdateSettingsInput): AppSettings {
    this.db.run("BEGIN");
    try {
      if (input.backup_dir !== undefined) {
        this.setSettingRaw("backup_dir", input.backup_dir.trim());
      }
      if (input.backup_retention !== undefined) {
        const clamped = Math.max(
          1,
          Math.min(Math.trunc(input.backup_retention) || 30, 365),
        );
        this.setSettingRaw("backup_retention", String(clamped));
      }
      if (input.auto_backup_daily !== undefined) {
        this.setSettingRaw(
          "auto_backup_daily",
          input.auto_backup_daily ? "1" : "0",
        );
      }
      if (input.backup_on_close_cash !== undefined) {
        this.setSettingRaw(
          "backup_on_close_cash",
          input.backup_on_close_cash ? "1" : "0",
        );
      }
      if (input.new_manager_pin !== undefined) {
        if (input.new_manager_pin === null || input.new_manager_pin.trim() === "") {
          this.setSettingRaw("manager_pin_hash", null);
        } else {
          const clean = input.new_manager_pin.trim();
          if (!/^\d{4,8}$/.test(clean)) {
            throw new Error("O PIN de gerente deve ter de 4 a 8 dígitos numéricos.");
          }
          this.setSettingRaw("manager_pin_hash", hashPin(clean));
        }
      }
      if (input.require_pin_cancel_sale !== undefined) {
        this.setSettingRaw(
          "require_pin_cancel_sale",
          input.require_pin_cancel_sale ? "1" : "0",
        );
      }
      if (input.require_pin_stock_adjust !== undefined) {
        this.setSettingRaw(
          "require_pin_stock_adjust",
          input.require_pin_stock_adjust ? "1" : "0",
        );
      }
      if (input.require_pin_product_edit !== undefined) {
        this.setSettingRaw(
          "require_pin_product_edit",
          input.require_pin_product_edit ? "1" : "0",
        );
      }
      if (input.require_pin_cash_close !== undefined) {
        this.setSettingRaw(
          "require_pin_cash_close",
          input.require_pin_cash_close ? "1" : "0",
        );
      }

      this.db.run("COMMIT");
      this.save();
      return this.getSettings();
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  verifyManagerPin(pin: string): boolean {
    const stored = this.getSettingRaw("manager_pin_hash");
    if (!stored) return true;
    return verifyPinHash((pin ?? "").trim(), stored);
  }

  isPinRequiredFor(action: ProtectedAction): boolean {
    const settings = this.getSettings();
    if (!settings.has_manager_pin) return false;
    switch (action) {
      case "cancel_sale":
        return settings.require_pin_cancel_sale;
      case "stock_adjust":
        return settings.require_pin_stock_adjust;
      case "product_edit":
        return settings.require_pin_product_edit;
      case "cash_close":
        return settings.require_pin_cash_close;
    }
  }

  // ---- Backups & Restore ----

  listBackups(): BackupFileInfo[] {
    const settings = this.getSettings();
    return listBackupsInDir(settings.backup_dir);
  }

  createBackup(prefix = "balcao-facil"): BackupFileInfo {
    const settings = this.getSettings();
    const info = createBackupFile({
      bytes: this.exportBytes(),
      backupDir: settings.backup_dir,
      prefix,
      retention: settings.backup_retention,
    });
    this.setSettingRaw("last_backup_at", info.createdAt);
    this.save();
    return info;
  }

  ensureDailyBackupIfDue(): BackupFileInfo | null {
    if (!this.persistToDisk) return null;
    const settings = this.getSettings();
    if (!settings.auto_backup_daily) return null;
    if (hasBackupForToday(settings.backup_dir)) return null;
    return this.createBackup("balcao-facil");
  }

  restoreFromBytes(bytes: Buffer): { safetyBackup: BackupFileInfo | null } {
    if (!isValidSqliteBuffer(bytes)) {
      throw new Error("Arquivo inválido: não é um banco de dados SQLite válido.");
    }

    // Validate candidate database structure before touching live DB
    let candidate: Database;
    try {
      candidate = new this.sqlModule.Database(bytes);
    } catch {
      throw new Error("Não foi possível abrir o arquivo de backup SQLite.");
    }

    try {
      const tableStmt = candidate.prepare(
        "SELECT name FROM sqlite_master WHERE type='table'",
      );
      const tables = new Set<string>();
      try {
        while (tableStmt.step()) {
          const row = tableStmt.getAsObject() as { name?: string };
          if (row.name) tables.add(row.name);
        }
      } finally {
        tableStmt.free();
      }
      if (!tables.has("categories") || !tables.has("products") || !tables.has("sales")) {
        throw new Error(
          "Este arquivo SQLite não pertence ao BalcãoFácil PDV (tabelas obrigatórias ausentes).",
        );
      }
    } catch (error) {
      candidate.close();
      throw error;
    }

    // Create a pre-restore safety backup first when persisting to disk
    let safetyBackup: BackupFileInfo | null = null;
    if (this.persistToDisk) {
      try {
        safetyBackup = this.createBackup("balcao-facil-pre-restore");
      } catch {
        safetyBackup = null;
      }
    }

    const oldDb = this.db;
    this.db = candidate;
    oldDb.close();

    // Ensure any newer Phase A tables exist even when restoring a v1 backup
    this.initSchema();
    this.backfillSalePayments();
    this.save();

    return { safetyBackup };
  }

  // ---- Categories ----

  listCategories(): Category[] {
    return this.all<Category>(
      "SELECT id, name, color, icon, sort_order FROM categories ORDER BY sort_order ASC, name ASC",
    );
  }

  createCategory(input: {
    name: string;
    color?: string;
    icon?: string;
  }): Category {
    const name = input.name.trim();
    if (!name) throw new Error("Nome da categoria é obrigatório.");
    const maxOrder = this.get<{ max_order: number | null }>(
      "SELECT MAX(sort_order) AS max_order FROM categories",
    );
    const sortOrder = Number(maxOrder?.max_order ?? 0) + 1;
    this.run(
      "INSERT INTO categories (name, color, icon, sort_order) VALUES (?, ?, ?, ?)",
      [name, input.color ?? "#0284c7", input.icon ?? "package", sortOrder],
    );
    const id = this.lastInsertId();
    this.save();
    return this.get<Category>("SELECT * FROM categories WHERE id = ?", [id])!;
  }

  // ---- Products ----

  listProducts(options?: {
    includeInactive?: boolean;
    categoryId?: number;
    search?: string;
  }): Product[] {
    const clauses: string[] = [];
    const params: SqlValue[] = [];

    if (!options?.includeInactive) {
      clauses.push("p.active = 1");
    }
    if (options?.categoryId) {
      clauses.push("p.category_id = ?");
      params.push(options.categoryId);
    }
    if (options?.search && options.search.trim().length > 0) {
      const q = `%${options.search.trim().toLowerCase()}%`;
      clauses.push(
        "(LOWER(p.name) LIKE ? OR LOWER(p.short_name) LIKE ? OR LOWER(p.barcode) LIKE ?)",
      );
      params.push(q, q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    return this.all<Product>(
      `SELECT
        p.*,
        c.name AS category_name,
        c.color AS category_color
      FROM products p
      JOIN categories c ON c.id = p.category_id
      ${where}
      ORDER BY p.is_favorite DESC, c.sort_order ASC, p.name ASC`,
      params,
    );
  }

  getProduct(id: number): Product | null {
    return this.get<Product>(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [id],
    );
  }

  getProductByBarcode(barcode: string): Product | null {
    const clean = barcode.trim();
    if (!clean) return null;
    return this.get<Product>(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.active = 1 AND p.barcode = ?`,
      [clean],
    );
  }

  createProduct(input: ProductInput): Product {
    const name = input.name.trim();
    if (!name) throw new Error("Nome do produto é obrigatório.");
    if (!Number.isInteger(input.price_cents) || input.price_cents < 0) {
      throw new Error("Preço inválido.");
    }
    const now = nowIso();
    const stockQty = Math.trunc(input.stock_qty ?? 0);

    this.db.run("BEGIN");
    try {
      this.run(
        `INSERT INTO products (
          category_id, name, short_name, barcode, price_cents, cost_cents,
          stock_qty, min_stock_qty, pack_qty, pack_price_cents, unit,
          is_favorite, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.category_id,
          name,
          (input.short_name?.trim() || name).slice(0, 32),
          input.barcode?.trim() ?? "",
          input.price_cents,
          Math.max(0, Math.trunc(input.cost_cents ?? 0)),
          stockQty,
          Math.max(0, Math.trunc(input.min_stock_qty ?? 5)),
          input.pack_qty && input.pack_qty > 1 ? Math.trunc(input.pack_qty) : null,
          input.pack_price_cents != null && input.pack_price_cents >= 0
            ? Math.trunc(input.pack_price_cents)
            : null,
          input.unit?.trim() || "un",
          input.is_favorite ? 1 : 0,
          input.active === 0 ? 0 : 1,
          now,
          now,
        ],
      );
      const id = this.lastInsertId();
      if (stockQty !== 0) {
        this.run(
          `INSERT INTO stock_movements (
            product_id, type, qty_delta, stock_after, reason, reference_sale_id, created_at
          ) VALUES (?, 'restock', ?, ?, ?, NULL, ?)`,
          [id, stockQty, stockQty, "Estoque inicial do cadastro", now],
        );
      }
      this.db.run("COMMIT");
      this.save();
      return this.getProduct(id)!;
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  updateProduct(id: number, input: Partial<ProductInput>): Product {
    const existing = this.getProduct(id);
    if (!existing) throw new Error("Produto não encontrado.");

    const now = nowIso();
    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new Error("Nome do produto é obrigatório.");

    const nextShortName =
      input.short_name !== undefined
        ? (input.short_name.trim() || nextName).slice(0, 32)
        : existing.short_name;

    const nextPackQty =
      input.pack_qty !== undefined
        ? input.pack_qty && input.pack_qty > 1
          ? Math.trunc(input.pack_qty)
          : null
        : existing.pack_qty;

    const nextPackPrice =
      input.pack_price_cents !== undefined
        ? input.pack_price_cents != null && input.pack_price_cents >= 0
          ? Math.trunc(input.pack_price_cents)
          : null
        : existing.pack_price_cents;

    this.run(
      `UPDATE products SET
        category_id = ?,
        name = ?,
        short_name = ?,
        barcode = ?,
        price_cents = ?,
        cost_cents = ?,
        min_stock_qty = ?,
        pack_qty = ?,
        pack_price_cents = ?,
        unit = ?,
        is_favorite = ?,
        active = ?,
        updated_at = ?
       WHERE id = ?`,
      [
        input.category_id ?? existing.category_id,
        nextName,
        nextShortName,
        input.barcode !== undefined ? input.barcode.trim() : existing.barcode,
        input.price_cents ?? existing.price_cents,
        input.cost_cents ?? existing.cost_cents,
        input.min_stock_qty ?? existing.min_stock_qty,
        nextPackQty,
        nextPackPrice,
        input.unit ?? existing.unit,
        input.is_favorite !== undefined ? (input.is_favorite ? 1 : 0) : existing.is_favorite,
        input.active !== undefined ? (input.active ? 1 : 0) : existing.active,
        now,
        id,
      ],
    );
    this.save();
    return this.getProduct(id)!;
  }

  deleteProduct(id: number): { deleted: boolean; archived: boolean } {
    const existing = this.getProduct(id);
    if (!existing) throw new Error("Produto não encontrado.");

    const usage = this.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sale_items WHERE product_id = ?",
      [id],
    );
    if (Number(usage?.count ?? 0) > 0) {
      this.run("UPDATE products SET active = 0, updated_at = ? WHERE id = ?", [
        nowIso(),
        id,
      ]);
      this.save();
      return { deleted: false, archived: true };
    }

    this.db.run("BEGIN");
    try {
      this.run("DELETE FROM stock_movements WHERE product_id = ?", [id]);
      this.run("DELETE FROM products WHERE id = ?", [id]);
      this.db.run("COMMIT");
      this.save();
      return { deleted: true, archived: false };
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  // ---- Stock ----

  adjustStock(input: StockAdjustmentInput): {
    product: Product;
    movement: StockMovement;
  } {
    const product = this.getProduct(input.product_id);
    if (!product) throw new Error("Produto não encontrado.");
    if (!Number.isFinite(input.qty)) throw new Error("Quantidade inválida.");

    const qtyInt = Math.trunc(input.qty);
    let delta = 0;
    let nextStock = product.stock_qty;

    if (input.type === "restock") {
      if (qtyInt <= 0) throw new Error("Informe uma quantidade maior que zero para entrada.");
      delta = qtyInt;
      nextStock = product.stock_qty + delta;
    } else if (input.type === "loss") {
      if (qtyInt <= 0) throw new Error("Informe uma quantidade maior que zero para perda/baixa.");
      delta = -qtyInt;
      nextStock = product.stock_qty + delta;
    } else {
      nextStock = qtyInt;
      delta = nextStock - product.stock_qty;
    }

    const now = nowIso();
    const defaultReason =
      input.type === "restock"
        ? "Entrada de mercadoria"
        : input.type === "loss"
          ? "Perda / quebra / consumo interno"
          : "Ajuste manual de inventário";

    this.db.run("BEGIN");
    try {
      this.run("UPDATE products SET stock_qty = ?, updated_at = ? WHERE id = ?", [
        nextStock,
        now,
        product.id,
      ]);
      this.run(
        `INSERT INTO stock_movements (
          product_id, type, qty_delta, stock_after, reason, reference_sale_id, created_at
        ) VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [
          product.id,
          input.type,
          delta,
          nextStock,
          input.reason?.trim() || defaultReason,
          now,
        ],
      );
      const movementId = this.lastInsertId();
      this.db.run("COMMIT");
      this.save();

      const movement = this.get<StockMovement>(
        `SELECT sm.*, p.name AS product_name
         FROM stock_movements sm
         JOIN products p ON p.id = sm.product_id
         WHERE sm.id = ?`,
        [movementId],
      )!;
      return { product: this.getProduct(product.id)!, movement };
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  listStockMovements(options?: {
    productId?: number;
    limit?: number;
  }): StockMovement[] {
    const limit = Math.min(Math.max(options?.limit ?? 80, 1), 500);
    if (options?.productId) {
      return this.all<StockMovement>(
        `SELECT sm.*, p.name AS product_name
         FROM stock_movements sm
         JOIN products p ON p.id = sm.product_id
         WHERE sm.product_id = ?
         ORDER BY sm.id DESC
         LIMIT ?`,
        [options.productId, limit],
      );
    }
    return this.all<StockMovement>(
      `SELECT sm.*, p.name AS product_name
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       ORDER BY sm.id DESC
       LIMIT ?`,
      [limit],
    );
  }

  // ---- Sales ----

  private hydrateSales(salesRows: Omit<Sale, "items" | "payments">[]): Sale[] {
    if (salesRows.length === 0) return [];
    const ids = salesRows.map((s) => s.id);
    const placeholders = ids.map(() => "?").join(",");

    const items = this.all<SaleItem>(
      `SELECT * FROM sale_items WHERE sale_id IN (${placeholders}) ORDER BY id ASC`,
      ids,
    );
    const payments = this.all<SalePayment>(
      `SELECT * FROM sale_payments WHERE sale_id IN (${placeholders}) ORDER BY id ASC`,
      ids,
    );

    const itemsBySale = new Map<number, SaleItem[]>();
    for (const item of items) {
      const list = itemsBySale.get(item.sale_id) ?? [];
      list.push(item);
      itemsBySale.set(item.sale_id, list);
    }

    const paymentsBySale = new Map<number, SalePayment[]>();
    for (const p of payments) {
      const list = paymentsBySale.get(p.sale_id) ?? [];
      list.push(p);
      paymentsBySale.set(p.sale_id, list);
    }

    return salesRows.map((s) => ({
      ...s,
      items: itemsBySale.get(s.id) ?? [],
      payments: paymentsBySale.get(s.id) ?? [],
    }));
  }

  getSale(id: number): Sale | null {
    const row = this.get<Omit<Sale, "items" | "payments">>(
      "SELECT * FROM sales WHERE id = ?",
      [id],
    );
    if (!row) return null;
    return this.hydrateSales([row])[0];
  }

  listSales(options?: {
    from?: string;
    to?: string;
    limit?: number;
    status?: string;
    paymentMethod?: string;
  }): Sale[] {
    const clauses: string[] = [];
    const params: SqlValue[] = [];

    if (options?.from) {
      clauses.push("substr(created_at, 1, 10) >= ?");
      params.push(options.from);
    }
    if (options?.to) {
      clauses.push("substr(created_at, 1, 10) <= ?");
      params.push(options.to);
    }
    if (options?.status && options.status !== "all") {
      clauses.push("status = ?");
      params.push(options.status);
    }
    if (options?.paymentMethod && options.paymentMethod !== "all") {
      clauses.push("payment_method = ?");
      params.push(options.paymentMethod);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(Math.max(options?.limit ?? 100, 1), 1000);
    params.push(limit);

    const rows = this.all<Omit<Sale, "items" | "payments">>(
      `SELECT * FROM sales ${where} ORDER BY id DESC LIMIT ?`,
      params,
    );
    return this.hydrateSales(rows);
  }

  createSale(input: CreateSaleInput): Sale {
    if (!input.items || input.items.length === 0) {
      throw new Error("Adicione pelo menos um item para registrar a baixa.");
    }

    const validPayments: PaymentMethod[] = [...SINGLE_PAYMENTS, "misto"];
    if (!validPayments.includes(input.payment_method)) {
      throw new Error("Forma de pagamento inválida.");
    }

    const now = nowIso();
    const openSession = this.getOpenCashSession();
    const maxSale = this.get<{ max_num: number | null }>(
      "SELECT MAX(sale_number) AS max_num FROM sales",
    );
    const saleNumber = Number(maxSale?.max_num ?? 1000) + 1;

    const preparedItems: Array<{
      product: Product;
      qty: number;
      unit_price_cents: number;
      total_cents: number;
    }> = [];

    let subtotalCents = 0;
    for (const item of input.items) {
      const qty = Math.trunc(item.qty);
      if (qty <= 0) throw new Error("Quantidade do item deve ser maior que zero.");
      const product = this.getProduct(item.product_id);
      if (!product) throw new Error(`Produto #${item.product_id} não encontrado.`);

      const unitPrice =
        item.unit_price_cents !== undefined
          ? Math.max(0, Math.trunc(item.unit_price_cents))
          : product.price_cents;
      const lineTotal = unitPrice * qty;
      subtotalCents += lineTotal;
      preparedItems.push({
        product,
        qty,
        unit_price_cents: unitPrice,
        total_cents: lineTotal,
      });
    }

    const discountCents = Math.min(
      subtotalCents,
      Math.max(0, Math.trunc(input.discount_cents ?? 0)),
    );
    const totalCents = Math.max(0, subtotalCents - discountCents);

    // Normalize payments (supports both single and mixed/split payments)
    const rawPayments = (input.payments ?? [])
      .map((p) => ({
        payment_method: p.payment_method,
        amount_cents: Math.max(0, Math.trunc(p.amount_cents)),
      }))
      .filter((p) => p.amount_cents > 0);

    let effectiveMethod: PaymentMethod = input.payment_method;
    let receivedCents = totalCents;
    let changeCents = 0;
    const settledPayments: Array<{
      payment_method: SinglePaymentMethod;
      amount_cents: number;
    }> = [];

    if (rawPayments.length > 0) {
      for (const p of rawPayments) {
        if (!SINGLE_PAYMENTS.includes(p.payment_method)) {
          throw new Error("Forma de pagamento inválida na divisão.");
        }
      }
      // Merge duplicate methods cleanly
      const merged = new Map<SinglePaymentMethod, number>();
      for (const p of rawPayments) {
        merged.set(
          p.payment_method,
          (merged.get(p.payment_method) ?? 0) + p.amount_cents,
        );
      }

      const sumPaid = Array.from(merged.values()).reduce((a, b) => a + b, 0);
      if (sumPaid < totalCents) {
        throw new Error(
          "A soma dos pagamentos divididos é menor que o total da venda.",
        );
      }

      const excess = sumPaid - totalCents;
      const cashGiven = merged.get("dinheiro") ?? 0;
      if (excess > 0 && excess > cashGiven) {
        throw new Error(
          "Troco só pode ser devolvido sobre o valor pago em dinheiro.",
        );
      }

      receivedCents = sumPaid;
      changeCents = excess;

      for (const [method, amount] of merged.entries()) {
        const netAmount = method === "dinheiro" ? amount - excess : amount;
        if (netAmount > 0) {
          settledPayments.push({ payment_method: method, amount_cents: netAmount });
        }
      }

      effectiveMethod =
        settledPayments.length > 1
          ? "misto"
          : (settledPayments[0]?.payment_method ?? "dinheiro");
    } else {
      if (input.payment_method === "misto") {
        throw new Error("Informe as parcelas para pagamento dividido.");
      }
      receivedCents =
        input.payment_method === "dinheiro"
          ? Math.max(totalCents, Math.trunc(input.received_cents ?? totalCents))
          : totalCents;
      changeCents =
        input.payment_method === "dinheiro"
          ? Math.max(0, receivedCents - totalCents)
          : 0;
      settledPayments.push({
        payment_method: input.payment_method,
        amount_cents: totalCents,
      });
    }

    this.db.run("BEGIN");
    try {
      this.run(
        `INSERT INTO sales (
          sale_number, cash_session_id, subtotal_cents, discount_cents, total_cents,
          payment_method, received_cents, change_cents, customer_name, notes,
          mode, status, created_at, cancelled_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, NULL)`,
        [
          saleNumber,
          openSession?.id ?? null,
          subtotalCents,
          discountCents,
          totalCents,
          effectiveMethod,
          receivedCents,
          changeCents,
          input.customer_name?.trim() ?? "",
          input.notes?.trim() ?? "",
          input.mode === "instant" ? "instant" : "normal",
          now,
        ],
      );
      const saleId = this.lastInsertId();

      for (const pay of settledPayments) {
        this.run(
          "INSERT INTO sale_payments (sale_id, payment_method, amount_cents) VALUES (?, ?, ?)",
          [saleId, pay.payment_method, pay.amount_cents],
        );
      }

      const stockRemaining = new Map<number, number>();
      for (const line of preparedItems) {
        this.run(
          `INSERT INTO sale_items (
            sale_id, product_id, product_name, qty, unit_price_cents, cost_cents, total_cents
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            saleId,
            line.product.id,
            line.product.name,
            line.qty,
            line.unit_price_cents,
            line.product.cost_cents,
            line.total_cents,
          ],
        );

        const currentStock =
          stockRemaining.get(line.product.id) ?? line.product.stock_qty;
        const nextStock = currentStock - line.qty;
        stockRemaining.set(line.product.id, nextStock);

        this.run("UPDATE products SET stock_qty = ?, updated_at = ? WHERE id = ?", [
          nextStock,
          now,
          line.product.id,
        ]);
        this.run(
          `INSERT INTO stock_movements (
            product_id, type, qty_delta, stock_after, reason, reference_sale_id, created_at
          ) VALUES (?, 'sale', ?, ?, ?, ?, ?)`,
          [
            line.product.id,
            -line.qty,
            nextStock,
            `Venda #${saleNumber}`,
            saleId,
            now,
          ],
        );
      }

      this.db.run("COMMIT");
      this.save();
      return this.getSale(saleId)!;
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  cancelSale(saleId: number): Sale {
    const sale = this.getSale(saleId);
    if (!sale) throw new Error("Venda não encontrada.");
    if (sale.status === "cancelled") {
      throw new Error("Esta venda já foi cancelada.");
    }

    const now = nowIso();
    this.db.run("BEGIN");
    try {
      this.run(
        "UPDATE sales SET status = 'cancelled', cancelled_at = ? WHERE id = ?",
        [now, saleId],
      );

      for (const item of sale.items) {
        const product = this.getProduct(item.product_id);
        if (!product) continue;
        const nextStock = product.stock_qty + item.qty;
        this.run("UPDATE products SET stock_qty = ?, updated_at = ? WHERE id = ?", [
          nextStock,
          now,
          product.id,
        ]);
        this.run(
          `INSERT INTO stock_movements (
            product_id, type, qty_delta, stock_after, reason, reference_sale_id, created_at
          ) VALUES (?, 'cancel_sale', ?, ?, ?, ?, ?)`,
          [
            product.id,
            item.qty,
            nextStock,
            `Estorno venda #${sale.sale_number}`,
            sale.id,
            now,
          ],
        );
      }

      this.db.run("COMMIT");
      this.save();
      return this.getSale(saleId)!;
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  // ---- Cash Register ----

  getOpenCashSession(): CashSession | null {
    return this.get<CashSession>(
      "SELECT * FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1",
    );
  }

  getCashSummary(): CashSummary {
    const session = this.getOpenCashSession();
    const byPayment: Record<SinglePaymentMethod, number> = {
      pix: 0,
      dinheiro: 0,
      debito: 0,
      credito: 0,
    };

    let salesCount = 0;
    let totalSalesCents = 0;
    let suprimentoCents = 0;
    let sangriaCents = 0;
    let movements: CashMovement[] = [];

    if (session) {
      const totalsRow = this.get<{ cnt: number; total: number }>(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_cents), 0) AS total
         FROM sales
         WHERE cash_session_id = ? AND status = 'completed'`,
        [session.id],
      );
      salesCount = Number(totalsRow?.cnt ?? 0);
      totalSalesCents = Number(totalsRow?.total ?? 0);

      const paymentRows = this.all<{
        payment_method: SinglePaymentMethod;
        total: number;
      }>(
        `SELECT sp.payment_method, COALESCE(SUM(sp.amount_cents), 0) AS total
         FROM sale_payments sp
         JOIN sales s ON s.id = sp.sale_id
         WHERE s.cash_session_id = ? AND s.status = 'completed'
         GROUP BY sp.payment_method`,
        [session.id],
      );
      for (const row of paymentRows) {
        if (row.payment_method in byPayment) {
          byPayment[row.payment_method] = Number(row.total);
        }
      }

      movements = this.all<CashMovement>(
        "SELECT * FROM cash_movements WHERE cash_session_id = ? ORDER BY id DESC",
        [session.id],
      );
      for (const mv of movements) {
        if (mv.type === "suprimento") suprimentoCents += Number(mv.amount_cents);
        if (mv.type === "sangria") sangriaCents += Number(mv.amount_cents);
      }
    }

    const expectedCashInDrawerCents = session
      ? session.opening_balance_cents +
        byPayment.dinheiro +
        suprimentoCents -
        sangriaCents
      : 0;

    const recentSessions = this.all<CashSession>(
      "SELECT * FROM cash_sessions ORDER BY id DESC LIMIT 15",
    );

    return {
      session,
      sales_count: salesCount,
      total_sales_cents: totalSalesCents,
      by_payment: byPayment,
      suprimento_cents: suprimentoCents,
      sangria_cents: sangriaCents,
      expected_cash_in_drawer_cents: expectedCashInDrawerCents,
      movements,
      recent_sessions: recentSessions,
    };
  }

  openCashSession(input: {
    operator_name?: string;
    opening_balance_cents: number;
    notes?: string;
  }): CashSession {
    if (this.getOpenCashSession()) {
      throw new Error(
        "Já existe um caixa aberto. Feche o caixa atual antes de abrir outro.",
      );
    }
    const opening = Math.max(0, Math.trunc(input.opening_balance_cents ?? 0));
    const now = nowIso();
    this.run(
      `INSERT INTO cash_sessions (
        operator_name, opening_balance_cents, status, opened_at, notes
      ) VALUES (?, ?, 'open', ?, ?)`,
      [
        input.operator_name?.trim() || "Operador",
        opening,
        now,
        input.notes?.trim() ?? "",
      ],
    );
    const id = this.lastInsertId();
    this.save();
    return this.get<CashSession>("SELECT * FROM cash_sessions WHERE id = ?", [
      id,
    ])!;
  }

  addCashMovement(input: {
    type: CashMovementType;
    amount_cents: number;
    reason?: string;
  }): CashMovement {
    const session = this.getOpenCashSession();
    if (!session) throw new Error("Abra o caixa antes de registrar movimentações.");
    const amount = Math.trunc(input.amount_cents);
    if (amount <= 0) throw new Error("Valor deve ser maior que zero.");

    const now = nowIso();
    this.run(
      `INSERT INTO cash_movements (
        cash_session_id, type, amount_cents, reason, created_at
      ) VALUES (?, ?, ?, ?, ?)`,
      [
        session.id,
        input.type,
        amount,
        input.reason?.trim() ||
          (input.type === "suprimento" ? "Reforço de troco" : "Retirada de caixa"),
        now,
      ],
    );
    const id = this.lastInsertId();
    this.save();
    return this.get<CashMovement>("SELECT * FROM cash_movements WHERE id = ?", [
      id,
    ])!;
  }

  closeCashSession(input: {
    closing_balance_cents: number;
    notes?: string;
  }): { session: CashSession; backup: BackupFileInfo | null } {
    const summary = this.getCashSummary();
    if (!summary.session) {
      throw new Error("Não há caixa aberto no momento.");
    }
    const closing = Math.max(0, Math.trunc(input.closing_balance_cents ?? 0));
    const now = nowIso();
    this.run(
      `UPDATE cash_sessions SET
        closing_balance_cents = ?,
        expected_balance_cents = ?,
        status = 'closed',
        closed_at = ?,
        notes = CASE WHEN ? != '' THEN ? ELSE notes END
       WHERE id = ?`,
      [
        closing,
        summary.expected_cash_in_drawer_cents,
        now,
        input.notes?.trim() ?? "",
        input.notes?.trim() ?? "",
        summary.session.id,
      ],
    );
    this.save();

    let backup: BackupFileInfo | null = null;
    if (this.persistToDisk && this.getSettings().backup_on_close_cash) {
      try {
        backup = this.createBackup("balcao-facil");
      } catch {
        backup = null;
      }
    }

    const closed = this.get<CashSession>(
      "SELECT * FROM cash_sessions WHERE id = ?",
      [summary.session.id],
    )!;
    return { session: closed, backup };
  }

  // ---- Reports ----

  getReportSummary(from?: string, to?: string): ReportSummary {
    const today = localDateKey();
    const fromDate = from || today;
    const toDate = to || today;

    const totals = this.get<{
      sales_count: number;
      total_revenue: number;
    }>(
      `SELECT
        COUNT(*) AS sales_count,
        COALESCE(SUM(total_cents), 0) AS total_revenue
       FROM sales
       WHERE status = 'completed'
         AND substr(created_at, 1, 10) >= ?
         AND substr(created_at, 1, 10) <= ?`,
      [fromDate, toDate],
    );

    const cancelled = this.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt
       FROM sales
       WHERE status = 'cancelled'
         AND substr(created_at, 1, 10) >= ?
         AND substr(created_at, 1, 10) <= ?`,
      [fromDate, toDate],
    );

    const itemTotals = this.get<{
      total_qty: number;
      total_cost: number;
    }>(
      `SELECT
        COALESCE(SUM(si.qty), 0) AS total_qty,
        COALESCE(SUM(si.cost_cents * si.qty), 0) AS total_cost
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE s.status = 'completed'
         AND substr(s.created_at, 1, 10) >= ?
         AND substr(s.created_at, 1, 10) <= ?`,
      [fromDate, toDate],
    );

    const byPayment: Record<
      SinglePaymentMethod,
      { count: number; total_cents: number }
    > = {
      pix: { count: 0, total_cents: 0 },
      dinheiro: { count: 0, total_cents: 0 },
      debito: { count: 0, total_cents: 0 },
      credito: { count: 0, total_cents: 0 },
    };

    const payRows = this.all<{
      payment_method: SinglePaymentMethod;
      cnt: number;
      total: number;
    }>(
      `SELECT sp.payment_method, COUNT(*) AS cnt, COALESCE(SUM(sp.amount_cents), 0) AS total
       FROM sale_payments sp
       JOIN sales s ON s.id = sp.sale_id
       WHERE s.status = 'completed'
         AND substr(s.created_at, 1, 10) >= ?
         AND substr(s.created_at, 1, 10) <= ?
       GROUP BY sp.payment_method`,
      [fromDate, toDate],
    );
    for (const row of payRows) {
      if (row.payment_method in byPayment) {
        byPayment[row.payment_method] = {
          count: Number(row.cnt),
          total_cents: Number(row.total),
        };
      }
    }

    const topProducts = this.all<TopProductStat>(
      `SELECT
        si.product_id,
        si.product_name,
        COALESCE(c.name, 'Geral') AS category_name,
        SUM(si.qty) AS total_qty,
        SUM(si.total_cents) AS total_revenue_cents,
        SUM(si.total_cents - (si.cost_cents * si.qty)) AS estimated_profit_cents
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE s.status = 'completed'
         AND substr(s.created_at, 1, 10) >= ?
         AND substr(s.created_at, 1, 10) <= ?
       GROUP BY si.product_id, si.product_name
       ORDER BY total_qty DESC, total_revenue_cents DESC
       LIMIT 15`,
      [fromDate, toDate],
    );

    const daily = this.all<DailyRevenuePoint>(
      `SELECT
        substr(created_at, 1, 10) AS date,
        COUNT(*) AS sales_count,
        COALESCE(SUM(total_cents), 0) AS total_cents
       FROM sales
       WHERE status = 'completed'
         AND substr(created_at, 1, 10) >= ?
         AND substr(created_at, 1, 10) <= ?
       GROUP BY substr(created_at, 1, 10)
       ORDER BY date ASC`,
      [fromDate, toDate],
    );

    const lowStock = this.all<Product>(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.active = 1 AND p.stock_qty <= p.min_stock_qty
       ORDER BY p.stock_qty ASC, p.name ASC`,
    );

    const salesCount = Number(totals?.sales_count ?? 0);
    const totalRevenue = Number(totals?.total_revenue ?? 0);
    const totalCost = Number(itemTotals?.total_cost ?? 0);

    return {
      from: fromDate,
      to: toDate,
      sales_count: salesCount,
      cancelled_count: Number(cancelled?.cnt ?? 0),
      total_revenue_cents: totalRevenue,
      total_cost_cents: totalCost,
      estimated_profit_cents: totalRevenue - totalCost,
      average_ticket_cents:
        salesCount > 0 ? Math.round(totalRevenue / salesCount) : 0,
      total_items_sold: Number(itemTotals?.total_qty ?? 0),
      by_payment: byPayment,
      top_products: topProducts,
      daily,
      low_stock_products: lowStock,
    };
  }
}
