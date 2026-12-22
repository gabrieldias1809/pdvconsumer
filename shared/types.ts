export type SinglePaymentMethod = "pix" | "dinheiro" | "debito" | "credito";
export type PaymentMethod = SinglePaymentMethod | "misto";

export type SaleMode = "normal" | "instant";

export type SaleStatus = "completed" | "cancelled";

export type StockMovementType =
  | "sale"
  | "cancel_sale"
  | "restock"
  | "loss"
  | "adjustment";

export type CashMovementType = "suprimento" | "sangria";

export interface Category {
  id: number;
  name: string;
  color: string;
  icon: string;
  sort_order: number;
}

export interface Product {
  id: number;
  category_id: number;
  category_name?: string;
  category_color?: string;
  name: string;
  short_name: string;
  barcode: string;
  price_cents: number;
  cost_cents: number;
  stock_qty: number;
  min_stock_qty: number;
  pack_qty: number | null;
  pack_price_cents: number | null;
  unit: string;
  is_favorite: number;
  active: number;
  created_at: string;
  updated_at: string;
}

export interface ProductInput {
  category_id: number;
  name: string;
  short_name?: string;
  barcode?: string;
  price_cents: number;
  cost_cents?: number;
  stock_qty?: number;
  min_stock_qty?: number;
  pack_qty?: number | null;
  pack_price_cents?: number | null;
  unit?: string;
  is_favorite?: number;
  active?: number;
}

export interface SaleItemInput {
  product_id: number;
  qty: number;
  unit_price_cents?: number;
}

export interface SalePaymentInput {
  payment_method: SinglePaymentMethod;
  amount_cents: number;
}

export interface SalePayment {
  id: number;
  sale_id: number;
  payment_method: SinglePaymentMethod;
  amount_cents: number;
}

export interface CreateSaleInput {
  items: SaleItemInput[];
  payment_method: PaymentMethod;
  payments?: SalePaymentInput[];
  discount_cents?: number;
  received_cents?: number;
  customer_name?: string;
  notes?: string;
  mode?: SaleMode;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  qty: number;
  unit_price_cents: number;
  cost_cents: number;
  total_cents: number;
}

export interface Sale {
  id: number;
  sale_number: number;
  cash_session_id: number | null;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
  payment_method: PaymentMethod;
  received_cents: number;
  change_cents: number;
  customer_name: string;
  notes: string;
  mode: SaleMode;
  status: SaleStatus;
  created_at: string;
  cancelled_at: string | null;
  items: SaleItem[];
  payments: SalePayment[];
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_name: string;
  type: StockMovementType;
  qty_delta: number;
  stock_after: number;
  reason: string;
  reference_sale_id: number | null;
  created_at: string;
}

export interface StockAdjustmentInput {
  product_id: number;
  type: "restock" | "loss" | "adjustment";
  qty: number;
  reason?: string;
}

export interface CashSession {
  id: number;
  operator_name: string;
  opening_balance_cents: number;
  closing_balance_cents: number | null;
  expected_balance_cents: number | null;
  status: "open" | "closed";
  opened_at: string;
  closed_at: string | null;
  notes: string;
}

export interface CashMovement {
  id: number;
  cash_session_id: number;
  type: CashMovementType;
  amount_cents: number;
  reason: string;
  created_at: string;
}

export interface CashSummary {
  session: CashSession | null;
  sales_count: number;
  total_sales_cents: number;
  by_payment: Record<SinglePaymentMethod, number>;
  suprimento_cents: number;
  sangria_cents: number;
  expected_cash_in_drawer_cents: number;
  movements: CashMovement[];
  recent_sessions: CashSession[];
}

export interface TopProductStat {
  product_id: number;
  product_name: string;
  category_name: string;
  total_qty: number;
  total_revenue_cents: number;
  estimated_profit_cents: number;
}

export interface DailyRevenuePoint {
  date: string;
  sales_count: number;
  total_cents: number;
}

export interface ReportSummary {
  from: string;
  to: string;
  sales_count: number;
  cancelled_count: number;
  total_revenue_cents: number;
  total_cost_cents: number;
  estimated_profit_cents: number;
  average_ticket_cents: number;
  total_items_sold: number;
  by_payment: Record<SinglePaymentMethod, { count: number; total_cents: number }>;
  top_products: TopProductStat[];
  daily: DailyRevenuePoint[];
  low_stock_products: Product[];
}

export interface AppSettings {
  backup_dir: string;
  backup_retention: number;
  auto_backup_daily: boolean;
  backup_on_close_cash: boolean;
  has_manager_pin: boolean;
  require_pin_cancel_sale: boolean;
  require_pin_stock_adjust: boolean;
  require_pin_product_edit: boolean;
  require_pin_cash_close: boolean;
  last_backup_at: string | null;
}

export interface UpdateSettingsInput {
  backup_dir?: string;
  backup_retention?: number;
  auto_backup_daily?: boolean;
  backup_on_close_cash?: boolean;
  new_manager_pin?: string | null;
  require_pin_cancel_sale?: boolean;
  require_pin_stock_adjust?: boolean;
  require_pin_product_edit?: boolean;
  require_pin_cash_close?: boolean;
}

export interface BackupFileInfo {
  filename: string;
  fullPath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SystemInfo {
  appName: string;
  version: string;
  port: number;
  lanUrls: string[];
  dbPath: string;
  connectedClients: number;
}

export interface RealtimeSyncEvent {
  type: "sync";
  topic: "sale" | "stock" | "product" | "cash" | "settings" | "backup";
  ts: string;
}
