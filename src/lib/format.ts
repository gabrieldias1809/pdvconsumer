import type {
  PaymentMethod,
  SalePayment,
  StockMovementType,
} from "../../shared/types";

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(cents: number): string {
  return brlFormatter.format((cents || 0) / 100);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseCurrencyToCents(raw: string): number {
  const cleaned = raw.replace(/[^\d,.-]/g, "").trim();
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function todayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysAgoDateInput(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const PAYMENT_META: Record<
  PaymentMethod,
  { label: string; short: string; shortcut: string; badgeClass: string }
> = {
  pix: {
    label: "Pix",
    short: "Pix",
    shortcut: "F8",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
  },
  dinheiro: {
    label: "Dinheiro",
    short: "Dinheiro",
    shortcut: "F9",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  debito: {
    label: "Débito",
    short: "Débito",
    shortcut: "F10",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
  },
  credito: {
    label: "Crédito",
    short: "Crédito",
    shortcut: "F11",
    badgeClass: "bg-violet-100 text-violet-800 border-violet-200",
  },
  misto: {
    label: "Dividido",
    short: "Misto",
    shortcut: "F7",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
};

export function formatPaymentSummary(
  method: PaymentMethod,
  payments?: SalePayment[],
): string {
  if (method === "misto" && payments && payments.length > 0) {
    return payments
      .map((p) => `${PAYMENT_META[p.payment_method].short} ${formatBRL(p.amount_cents)}`)
      .join(" + ");
  }
  return PAYMENT_META[method].label;
}

export const STOCK_MOVEMENT_LABELS: Record<
  StockMovementType,
  { label: string; badgeClass: string }
> = {
  sale: { label: "Venda / Baixa", badgeClass: "bg-sky-100 text-sky-800" },
  cancel_sale: {
    label: "Estorno Venda",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  restock: { label: "Entrada", badgeClass: "bg-emerald-100 text-emerald-800" },
  loss: { label: "Perda / Quebra", badgeClass: "bg-rose-100 text-rose-800" },
  adjustment: {
    label: "Ajuste Manual",
    badgeClass: "bg-slate-200 text-slate-800",
  },
};

export function downloadCsv(filename: string, rows: string[][]): void {
  const escapeCell = (val: string) => {
    const str = String(val ?? "");
    if (str.includes(";") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = "\uFEFF" + rows.map((r) => r.map(escapeCell).join(";")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
