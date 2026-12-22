import { useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Lock,
  Unlock,
  Wallet,
} from "lucide-react";
import type {
  CashMovementType,
  CashSummary,
  SinglePaymentMethod,
} from "../../shared/types";
import {
  formatBRL,
  formatDateTime,
  parseCurrencyToCents,
  PAYMENT_META,
} from "../lib/format";

interface CashViewProps {
  cashSummary: CashSummary | null;
  onOpenCash: (input: {
    operator_name: string;
    opening_balance_cents: number;
    notes: string;
  }) => Promise<void>;
  onAddMovement: (input: {
    type: CashMovementType;
    amount_cents: number;
    reason: string;
  }) => Promise<void>;
  onCloseCash: (input: {
    closing_balance_cents: number;
    notes: string;
  }) => Promise<void>;
}

export function CashView({
  cashSummary,
  onOpenCash,
  onAddMovement,
  onCloseCash,
}: CashViewProps) {
  const [operatorName, setOperatorName] = useState("Caixa Principal");
  const [openingInput, setOpeningInput] = useState("200,00");
  const [openNotes, setOpenNotes] = useState("");

  const [mvType, setMvType] = useState<CashMovementType>("sangria");
  const [mvAmount, setMvAmount] = useState("");
  const [mvReason, setMvReason] = useState("");

  const [closingInput, setClosingInput] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const session = cashSummary?.session ?? null;

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onOpenCash({
        operator_name: operatorName,
        opening_balance_cents: parseCurrencyToCents(openingInput),
        notes: openNotes,
      });
      setOpenNotes("");
    } finally {
      setBusy(false);
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseCurrencyToCents(mvAmount);
    if (cents <= 0) return;
    setBusy(true);
    try {
      await onAddMovement({
        type: mvType,
        amount_cents: cents,
        reason: mvReason,
      });
      setMvAmount("");
      setMvReason("");
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !cashSummary) return;
    const counted =
      closingInput.trim() !== ""
        ? parseCurrencyToCents(closingInput)
        : cashSummary.expected_cash_in_drawer_cents;
    setBusy(true);
    try {
      await onCloseCash({
        closing_balance_cents: counted,
        notes: closeNotes,
      });
      setClosingInput("");
      setCloseNotes("");
    } finally {
      setBusy(false);
    }
  };

  const countedPreview =
    closingInput.trim() !== ""
      ? parseCurrencyToCents(closingInput)
      : (cashSummary?.expected_cash_in_drawer_cents ?? 0);
  const diffCents =
    countedPreview - (cashSummary?.expected_cash_in_drawer_cents ?? 0);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Controle de Caixa (Turno)
          </h1>
          <p className="text-xs text-slate-500">
            Abertura, sangrias, reforços de troco e conferência de fechamento.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
            session
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          {session ? (
            <>
              <Unlock className="h-3.5 w-3.5" />
              CAIXA ABERTO • {session.operator_name}
            </>
          ) : (
            <>
              <Lock className="h-3.5 w-3.5" />
              CAIXA FECHADO
            </>
          )}
        </span>
      </div>

      <div className="mx-auto w-full max-w-6xl space-y-6 p-6">
        {!session ? (
          /* Open Cash Session Card */
          <form
            onSubmit={(e) => void handleOpen(e)}
            className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Wallet className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Abrir Novo Turno de Caixa
                </h2>
                <p className="text-xs text-slate-500">
                  Informe o fundo de troco inicial na gaveta.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Operador / Caixa
                </label>
                <input
                  type="text"
                  required
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Fundo de Troco Inicial (R$)
                </label>
                <input
                  type="text"
                  value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)}
                  placeholder="200,00"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-lg font-extrabold text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={openNotes}
                  onChange={(e) => setOpenNotes(e.target.value)}
                  placeholder="Ex: Turno noite sexta-feira"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Unlock className="h-4 w-4" />
                {busy ? "Abrindo..." : "Abrir Caixa Agora"}
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Top KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold uppercase text-slate-400">
                  Fundo de Troco Inicial
                </p>
                <p className="mt-1 text-2xl font-black text-slate-900">
                  {formatBRL(session.opening_balance_cents)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Aberto em {formatDateTime(session.opened_at)}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold uppercase text-slate-400">
                  Vendas do Turno ({cashSummary?.sales_count ?? 0})
                </p>
                <p className="mt-1 text-2xl font-black text-sky-700">
                  {formatBRL(cashSummary?.total_sales_cents ?? 0)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Somando todas as formas de pagamento
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold uppercase text-slate-400">
                  Suprimentos / Sangrias
                </p>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="text-base font-extrabold text-emerald-600">
                    +{formatBRL(cashSummary?.suprimento_cents ?? 0)}
                  </span>
                  <span className="text-base font-extrabold text-rose-600">
                    -{formatBRL(cashSummary?.sangria_cents ?? 0)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Movimentações manuais na gaveta
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-xs">
                <p className="text-xs font-bold uppercase text-emerald-800">
                  Dinheiro Esperado na Gaveta
                </p>
                <p className="mt-1 text-2xl font-black text-emerald-950">
                  {formatBRL(cashSummary?.expected_cash_in_drawer_cents ?? 0)}
                </p>
                <p className="mt-1 text-[11px] text-emerald-700">
                  Inicial + Dinheiro + Suprimentos - Sangrias
                </p>
              </div>
            </div>

            {/* Payment Breakdown + Movements + Close Cash */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* By Payment Method */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="mb-3 text-sm font-extrabold text-slate-900">
                  Resumo por Forma de Pagamento
                </h2>
                <div className="space-y-2.5">
                  {(
                    ["pix", "dinheiro", "debito", "credito"] as SinglePaymentMethod[]
                  ).map(
                    (method) => (
                      <div
                        key={method}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
                      >
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-bold ${PAYMENT_META[method].badgeClass}`}
                        >
                          {PAYMENT_META[method].label}
                        </span>
                        <span className="text-sm font-extrabold text-slate-900">
                          {formatBRL(cashSummary?.by_payment[method] ?? 0)}
                        </span>
                      </div>
                    ),
                  )}
                </div>

                {/* Movements list */}
                <h3 className="mt-5 mb-2 text-xs font-bold uppercase text-slate-400">
                  Sangrias &amp; Suprimentos do Turno
                </h3>
                <div className="max-h-44 space-y-1.5 overflow-y-auto">
                  {(cashSummary?.movements ?? []).map((mv) => (
                    <div
                      key={mv.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-800">
                          {mv.type === "suprimento" ? "Suprimento" : "Sangria"}
                        </span>
                        <p className="text-[11px] text-slate-500">{mv.reason}</p>
                      </div>
                      <span
                        className={`font-extrabold ${
                          mv.type === "suprimento"
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {mv.type === "suprimento" ? "+" : "-"}
                        {formatBRL(mv.amount_cents)}
                      </span>
                    </div>
                  ))}
                  {(cashSummary?.movements ?? []).length === 0 && (
                    <p className="text-xs text-slate-400">
                      Nenhuma movimentação registrada neste turno.
                    </p>
                  )}
                </div>
              </div>

              {/* Add Sangria / Suprimento */}
              <form
                onSubmit={(e) => void handleMovement(e)}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <h2 className="mb-3 text-sm font-extrabold text-slate-900">
                  Registrar Sangria ou Suprimento
                </h2>
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMvType("sangria")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition cursor-pointer ${
                      mvType === "sangria"
                        ? "border-rose-400 bg-rose-50 text-rose-800"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <ArrowDownCircle className="h-4 w-4" />
                    Sangria (Retirada)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMvType("suprimento")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition cursor-pointer ${
                      mvType === "suprimento"
                        ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <ArrowUpCircle className="h-4 w-4" />
                    Suprimento (Troco)
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Valor (R$)
                    </label>
                    <input
                      type="text"
                      required
                      value={mvAmount}
                      onChange={(e) => setMvAmount(e.target.value)}
                      placeholder="50,00"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base font-extrabold focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Motivo
                    </label>
                    <input
                      type="text"
                      value={mvReason}
                      onChange={(e) => setMvReason(e.target.value)}
                      placeholder={
                        mvType === "sangria"
                          ? "Ex: Pagamento gelo / retirada cofre"
                          : "Ex: Moedas para troco"
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Registrar Movimentação
                  </button>
                </div>
              </form>

              {/* Close Cash Session */}
              <form
                onSubmit={(e) => void handleClose(e)}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <h2 className="mb-3 text-sm font-extrabold text-slate-900">
                  Fechamento de Caixa
                </h2>
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Dinheiro Contado na Gaveta (R$)
                    </label>
                    <input
                      type="text"
                      value={closingInput}
                      onChange={(e) => setClosingInput(e.target.value)}
                      placeholder={(
                        (cashSummary?.expected_cash_in_drawer_cents ?? 0) / 100
                      )
                        .toFixed(2)
                        .replace(".", ",")}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base font-extrabold focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div
                    className={`rounded-xl px-3 py-2 text-xs font-bold ${
                      diffCents === 0
                        ? "bg-emerald-50 text-emerald-800"
                        : diffCents > 0
                          ? "bg-sky-50 text-sky-800"
                          : "bg-rose-50 text-rose-800"
                    }`}
                  >
                    {diffCents === 0
                      ? "Caixa batendo perfeitamente (diferença R$ 0,00)"
                      : diffCents > 0
                        ? `Sobra de caixa: +${formatBRL(diffCents)}`
                        : `Falta de caixa: ${formatBRL(diffCents)}`}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Observação do Fechamento
                    </label>
                    <input
                      type="text"
                      value={closeNotes}
                      onChange={(e) => setCloseNotes(e.target.value)}
                      placeholder="Opcional"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-3 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Encerrar Turno e Fechar Caixa
                  </button>
                </div>
              </form>
            </div>
          </>
        )}

        {/* Recent Cash Sessions History */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-extrabold text-slate-900">
              Histórico de Turnos / Fechamentos
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-4 py-2.5">Turno</th>
                  <th className="px-4 py-2.5">Operador</th>
                  <th className="px-4 py-2.5">Abertura</th>
                  <th className="px-4 py-2.5">Fechamento</th>
                  <th className="px-4 py-2.5 text-right">Inicial</th>
                  <th className="px-4 py-2.5 text-right">Esperado</th>
                  <th className="px-4 py-2.5 text-right">Contado</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(cashSummary?.recent_sessions ?? []).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-600">
                      #{s.id}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {s.operator_name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {formatDateTime(s.opened_at)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {s.closed_at ? formatDateTime(s.closed_at) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      {formatBRL(s.opening_balance_cents)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      {s.expected_balance_cents != null
                        ? formatBRL(s.expected_balance_cents)
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">
                      {s.closing_balance_cents != null
                        ? formatBRL(s.closing_balance_cents)
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          s.status === "open"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {s.status === "open" ? "Aberto" : "Fechado"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
