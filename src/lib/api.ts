import type {
  AppSettings,
  BackupFileInfo,
  CashMovement,
  CashMovementType,
  CashSession,
  CashSummary,
  Category,
  CreateSaleInput,
  Product,
  ProductInput,
  ReportSummary,
  Sale,
  StockAdjustmentInput,
  StockMovement,
  SystemInfo,
  UpdateSettingsInput,
} from "../../shared/types";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  init?: RequestInit,
  managerPin?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (managerPin) {
    headers["x-manager-pin"] = managerPin;
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data?.error === "string"
        ? data.error
        : `Erro HTTP ${res.status}`,
      res.status,
      typeof data?.code === "string" ? data.code : undefined,
    );
  }
  return data as T;
}

export const api = {
  getSystemInfo: () => request<SystemInfo>("/api/system"),

  // Settings & Security
  getSettings: () => request<AppSettings>("/api/settings"),
  updateSettings: (body: UpdateSettingsInput, pin?: string) =>
    request<AppSettings>(
      "/api/settings",
      { method: "PUT", body: JSON.stringify(body) },
      pin,
    ),
  verifyPin: (pin: string) =>
    request<{ valid: boolean }>("/api/security/verify-pin", {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),

  // Backups
  listBackups: () => request<BackupFileInfo[]>("/api/backups"),
  createBackupNow: () =>
    request<BackupFileInfo>("/api/backups/now", { method: "POST" }),
  restoreBackup: (
    payload: { filename?: string; base64?: string },
    pin?: string,
  ) =>
    request<{ ok: boolean; safetyBackup: BackupFileInfo | null }>(
      "/api/backups/restore",
      { method: "POST", body: JSON.stringify(payload) },
      pin,
    ),

  // Categories
  listCategories: () => request<Category[]>("/api/categories"),
  createCategory: (
    body: { name: string; color?: string; icon?: string },
    pin?: string,
  ) =>
    request<Category>(
      "/api/categories",
      { method: "POST", body: JSON.stringify(body) },
      pin,
    ),

  // Products
  listProducts: (params?: { includeInactive?: boolean }) => {
    const qs = params?.includeInactive ? "?includeInactive=true" : "";
    return request<Product[]>(`/api/products${qs}`);
  },
  createProduct: (body: ProductInput, pin?: string) =>
    request<Product>(
      "/api/products",
      { method: "POST", body: JSON.stringify(body) },
      pin,
    ),
  updateProduct: (id: number, body: Partial<ProductInput>, pin?: string) =>
    request<Product>(
      `/api/products/${id}`,
      { method: "PUT", body: JSON.stringify(body) },
      pin,
    ),
  deleteProduct: (id: number, pin?: string) =>
    request<{ deleted: boolean; archived: boolean }>(
      `/api/products/${id}`,
      { method: "DELETE" },
      pin,
    ),

  // Stock
  listStockMovements: (params?: { productId?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.productId) sp.set("productId", String(params.productId));
    if (params?.limit) sp.set("limit", String(params.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<StockMovement[]>(`/api/stock/movements${qs}`);
  },
  adjustStock: (body: StockAdjustmentInput, pin?: string) =>
    request<{ product: Product; movement: StockMovement }>(
      "/api/stock/adjust",
      { method: "POST", body: JSON.stringify(body) },
      pin,
    ),

  // Sales
  listSales: (params?: {
    from?: string;
    to?: string;
    status?: string;
    paymentMethod?: string;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.from) sp.set("from", params.from);
    if (params?.to) sp.set("to", params.to);
    if (params?.status) sp.set("status", params.status);
    if (params?.paymentMethod) sp.set("paymentMethod", params.paymentMethod);
    if (params?.limit) sp.set("limit", String(params.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<Sale[]>(`/api/sales${qs}`);
  },
  createSale: (body: CreateSaleInput) =>
    request<Sale>("/api/sales", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  cancelSale: (saleId: number, pin?: string) =>
    request<Sale>(`/api/sales/${saleId}/cancel`, { method: "POST" }, pin),

  // Cash Register
  getCashSummary: () => request<CashSummary>("/api/cash/summary"),
  openCashSession: (body: {
    operator_name?: string;
    opening_balance_cents: number;
    notes?: string;
  }) =>
    request<CashSession>("/api/cash/open", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  addCashMovement: (body: {
    type: CashMovementType;
    amount_cents: number;
    reason?: string;
  }) =>
    request<CashMovement>("/api/cash/movements", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  closeCashSession: (
    body: { closing_balance_cents: number; notes?: string },
    pin?: string,
  ) =>
    request<{ session: CashSession; backup: BackupFileInfo | null }>(
      "/api/cash/close",
      { method: "POST", body: JSON.stringify(body) },
      pin,
    ),

  // Reports
  getReportSummary: (from: string, to: string) =>
    request<ReportSummary>(
      `/api/reports/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
};
