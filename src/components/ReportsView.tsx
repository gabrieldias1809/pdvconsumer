import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  RotateCcw,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import type {
  ReportSummary,
  Sale,
  SinglePaymentMethod,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  daysAgoDateInput,
  downloadCsv,
  formatBRL,
  formatDateTime,
  formatPaymentSummary,
  PAYMENT_META,
  todayDateInput,
} from "../lib/format";

interface ReportsViewProps {
  onCancelSale: (saleId: number) => Promise<void>;
  refreshToken: number;
}

export function ReportsView({ onCancelSale, refreshToken }: ReportsViewProps) {
  const [from, setFrom] = useState(todayDateInput());
  const [to, setTo] = useState(todayDateInput());
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async (f: string, t: string) => {
    setLoading(true);
    try {
      const [rep, salesList] = await Promise.all([
        api.getReportSummary(f, t),
        api.listSales({ from: f, to: t, limit: 300 }),
      ]);
      setReport(rep);
      setSales(salesList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(from, to);
  }, [from, to, refreshToken]);

  const setQuickRange = (daysBack: number) => {
    const end = todayDateInput();
    const start = daysBack === 0 ? end : daysAgoDateInput(daysBack);
    setFrom(start);
    setTo(end);
  };

  const handleExportCsv = () => {
    const header = [
      "Venda",
      "Data/Hora",
      "Status",
      "Modo",
      "Pagamento",
      "Cliente",
      "Itens",
      "Desconto",
      "Total",
    ];
    const rows = sales.map((s) => [
      `#${s.sale_number}`,
      formatDateTime(s.created_at),
      s.status === "completed" ? "Concluida" : "Cancelada",
      s.mode === "instant" ? "1-Clique" : "Balcao",
      formatPaymentSummary(s.payment_method, s.payments),
      s.customer_name || "Balcao",
      s.items.map((i) => `${i.qty}x ${i.product_name}`).join(" | "),
      (s.discount_cents / 100).toFixed(2).replace(".", ","),
      (s.total_cents / 100).toFixed(2).replace(".", ","),
    ]);
    downloadCsv(`relatorio-vendas-${from}_a_${to}.csv`, [header, ...rows]);
  };

  const maxTopQty = Math.max(
    1,
    ...(report?.top_products.map((p) => p.total_qty) ?? [1]),
  );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-slate-100">
      {/* Header & Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Relatórios &amp; Histórico de Vendas
          </h1>
          <p className="text-xs text-slate-500">
            Acompanhe faturamento, lucro estimado, bebidas mais vendidas e
            estornos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setQuickRange(0)}
              className="rounded-lg px-2.5 py-1 text-slate-700 hover:bg-white cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => setQuickRange(6)}
              className="rounded-lg px-2.5 py-1 text-slate-700 hover:bg-white cursor-pointer"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => setQuickRange(29)}
              className="rounded-lg px-2.5 py-1 text-slate-700 hover:bg-white cursor-pointer"
            >
              30 dias
            </button>
          </div>

          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          />
          <span className="text-xs font-bold text-slate-400">até</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          />

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sales.length === 0}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl space-y-6 p-6">
        {/* KPI Row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase text-slate-400">
              Faturamento no Período
            </p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {formatBRL(report?.total_revenue_cents ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {report?.sales_count ?? 0} venda(s) concluída(s)
              {(report?.cancelled_count ?? 0) > 0
                ? ` • ${report?.cancelled_count} cancelada(s)`
                : ""}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
            <p className="text-xs font-bold uppercase text-emerald-700">
              Lucro Bruto Estimado
            </p>
            <p className="mt-1 text-2xl font-black text-emerald-950">
              {formatBRL(report?.estimated_profit_cents ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-emerald-700">
              Custo dos itens: {formatBRL(report?.total_cost_cents ?? 0)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase text-slate-400">
              Ticket Médio
            </p>
            <p className="mt-1 text-2xl font-black text-sky-700">
              {formatBRL(report?.average_ticket_cents ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Média por venda finalizada
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase text-slate-400">
              Unidades Baixadas
            </p>
            <p className="mt-1 text-2xl font-black text-amber-600">
              {report?.total_items_sold ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Total de bebidas e itens vendidos
            </p>
          </div>
        </div>

        {/* Middle Grid: Payment breakdown + Top Selling Products */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Payment Methods + Low Stock */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-sky-600" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Por Forma de Pagamento
                </h2>
              </div>
              <div className="space-y-2">
                {(
                  ["pix", "dinheiro", "debito", "credito"] as SinglePaymentMethod[]
                ).map(
                  (m) => {
                    const stat = report?.by_payment[m] ?? {
                      count: 0,
                      total_cents: 0,
                    };
                    return (
                      <div
                        key={m}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-bold ${PAYMENT_META[m].badgeClass}`}
                          >
                            {PAYMENT_META[m].label}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {stat.count}x
                          </span>
                        </div>
                        <span className="text-xs font-extrabold text-slate-900">
                          {formatBRL(stat.total_cents)}
                        </span>
                      </div>
                    );
                  },
                )}
              </div>
            </div>

            {(report?.low_stock_products.length ?? 0) > 0 && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 shadow-xs">
                <div className="mb-2.5 flex items-center gap-2 text-rose-800">
                  <AlertTriangle className="h-4 w-4" />
                  <h2 className="text-sm font-extrabold">
                    Alerta de Reposição ({report?.low_stock_products.length})
                  </h2>
                </div>
                <div className="space-y-1.5">
                  {report?.low_stock_products.slice(0, 8).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg bg-white/90 px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-semibold text-slate-800">
                        {p.short_name || p.name}
                      </span>
                      <span className="font-mono font-extrabold text-rose-700">
                        {p.stock_qty} / mín {p.min_stock_qty}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Top Products Ranking */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Ranking de Bebidas e Itens Mais Vendidos
                </h2>
              </div>
              {loading && (
                <span className="text-xs text-slate-400">Atualizando...</span>
              )}
            </div>

            {(report?.top_products.length ?? 0) === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-slate-400">
                Nenhuma venda registrada no período selecionado.
              </div>
            ) : (
              <div className="space-y-3">
                {report?.top_products.map((item, idx) => {
                  const pct = Math.max(
                    8,
                    Math.round((item.total_qty / maxTopQty) * 100),
                  );
                  return (
                    <div key={`${item.product_id}-${idx}`}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[10px] font-extrabold text-slate-600">
                            {idx + 1}
                          </span>
                          <span className="truncate font-bold text-slate-900">
                            {item.product_name}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                            {item.category_name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span className="font-extrabold text-sky-700">
                            {item.total_qty} un
                          </span>
                          <span className="w-20 text-right font-extrabold text-slate-900">
                            {formatBRL(item.total_revenue_cents)}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-teal-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Full Sales History Table */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-extrabold text-slate-900">
              Vendas Registradas ({sales.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-4 py-2.5">Venda</th>
                  <th className="px-4 py-2.5">Data / Hora</th>
                  <th className="px-4 py-2.5">Itens</th>
                  <th className="px-4 py-2.5">Pagamento</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((s) => (
                  <tr
                    key={s.id}
                    className={
                      s.status === "cancelled"
                        ? "bg-slate-50/70 opacity-60"
                        : "hover:bg-slate-50"
                    }
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-700">
                          #{s.sale_number}
                        </span>
                        {s.mode === "instant" && (
                          <span
                            title="Baixa rápida 1-clique"
                            className="inline-flex items-center rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800"
                          >
                            <Zap className="h-2.5 w-2.5 fill-current" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {formatDateTime(s.created_at)}
                    </td>
                    <td className="max-w-md px-4 py-2.5">
                      <p className="truncate font-semibold text-slate-800">
                        {s.items
                          .map((i) => `${i.qty}x ${i.product_name}`)
                          .join(", ")}
                      </p>
                      {s.customer_name && (
                        <p className="text-[10px] text-slate-400">
                          Cliente: {s.customer_name}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${PAYMENT_META[s.payment_method].badgeClass}`}
                      >
                        {PAYMENT_META[s.payment_method].label}
                      </span>
                      {s.payment_method === "misto" && s.payments.length > 0 && (
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {formatPaymentSummary(s.payment_method, s.payments)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`font-extrabold ${
                          s.status === "cancelled"
                            ? "line-through text-slate-400"
                            : "text-slate-900"
                        }`}
                      >
                        {formatBRL(s.total_cents)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {s.status === "completed" ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Cancelar venda #${s.sale_number} e devolver os itens ao estoque?`,
                              )
                            ) {
                              void onCancelSale(s.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Estornar
                        </button>
                      ) : (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          Cancelada
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {sales.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center text-slate-400"
                    >
                      Nenhuma venda neste período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
