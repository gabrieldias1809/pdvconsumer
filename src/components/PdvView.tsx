import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Barcode,
  Beer,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Minus,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Split,
  Star,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type {
  Category,
  CreateSaleInput,
  PaymentMethod,
  Product,
  Sale,
  SinglePaymentMethod,
} from "../../shared/types";
import {
  centsToInput,
  formatBRL,
  formatPaymentSummary,
  formatTime,
  parseCurrencyToCents,
  PAYMENT_META,
} from "../lib/format";

interface CartLine {
  product: Product;
  qty: number;
  unitPriceCents: number;
  isPackPrice: boolean;
}

interface SplitRow {
  id: number;
  method: SinglePaymentMethod;
  amountInput: string;
}

interface PdvViewProps {
  categories: Category[];
  products: Product[];
  recentSales: Sale[];
  cashOpen: boolean;
  onCreateSale: (input: CreateSaleInput) => Promise<Sale>;
  onCancelSale: (saleId: number) => Promise<void>;
  onToggleFavorite: (product: Product) => Promise<void>;
  onGoToCash: () => void;
}

const SINGLE_PAYMENT_OPTIONS: Array<{
  id: SinglePaymentMethod;
  label: string;
  shortcut: string;
  icon: typeof QrCode;
  activeClass: string;
}> = [
  {
    id: "pix",
    label: "Pix",
    shortcut: "F8",
    icon: QrCode,
    activeClass: "border-teal-500 bg-teal-50 text-teal-900 ring-2 ring-teal-500/30",
  },
  {
    id: "dinheiro",
    label: "Dinheiro",
    shortcut: "F9",
    icon: Banknote,
    activeClass:
      "border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/30",
  },
  {
    id: "debito",
    label: "Débito",
    shortcut: "F10",
    icon: CreditCard,
    activeClass: "border-sky-500 bg-sky-50 text-sky-900 ring-2 ring-sky-500/30",
  },
  {
    id: "credito",
    label: "Crédito",
    shortcut: "F11",
    icon: CreditCard,
    activeClass:
      "border-violet-500 bg-violet-50 text-violet-900 ring-2 ring-violet-500/30",
  },
];

const QUICK_CASH_NOTES = [1000, 2000, 5000, 10000, 20000];

export function PdvView({
  categories,
  products,
  recentSales,
  cashOpen,
  onCreateSale,
  onCancelSale,
  onToggleFavorite,
  onGoToCash,
}: PdvViewProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<
    number | "all" | "favorites"
  >("all");
  const [search, setSearch] = useState("");
  const [instantMode, setInstantMode] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("pix");
  const [instantPayment, setInstantPayment] = useState<SinglePaymentMethod>("pix");
  const [receivedInput, setReceivedInput] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [flashProductId, setFlashProductId] = useState<number | null>(null);

  // Split payment rows
  const [splitRows, setSplitRows] = useState<SplitRow[]>([
    { id: 1, method: "pix", amountInput: "" },
    { id: 2, method: "dinheiro", amountInput: "" },
  ]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active === 1),
    [products],
  );

  const productById = useMemo(() => {
    const map = new Map<number, Product>();
    for (const p of activeProducts) map.set(p.id, p);
    return map;
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategoryId === "favorites" && p.is_favorite !== 1) {
        return false;
      }
      if (
        typeof selectedCategoryId === "number" &&
        p.category_id !== selectedCategoryId
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.short_name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCategoryId, search]);

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      map.set(line.product.id, (map.get(line.product.id) ?? 0) + line.qty);
    }
    return map;
  }, [cart]);

  const subtotalCents = useMemo(
    () => cart.reduce((acc, line) => acc + line.unitPriceCents * line.qty, 0),
    [cart],
  );

  const discountCents = useMemo(
    () =>
      Math.min(subtotalCents, Math.max(0, parseCurrencyToCents(discountInput))),
    [subtotalCents, discountInput],
  );

  const totalCents = Math.max(0, subtotalCents - discountCents);

  const receivedCents = useMemo(() => {
    if (paymentMethod !== "dinheiro") return totalCents;
    const parsed = parseCurrencyToCents(receivedInput);
    return parsed > 0 ? parsed : totalCents;
  }, [paymentMethod, receivedInput, totalCents]);

  const changeCents =
    paymentMethod === "dinheiro" ? Math.max(0, receivedCents - totalCents) : 0;

  // Split payment calculations
  const splitParsed = useMemo(
    () =>
      splitRows.map((row) => ({
        ...row,
        cents: Math.max(0, parseCurrencyToCents(row.amountInput)),
      })),
    [splitRows],
  );

  const splitSumCents = useMemo(
    () => splitParsed.reduce((acc, r) => acc + r.cents, 0),
    [splitParsed],
  );

  const splitCashCents = useMemo(
    () =>
      splitParsed
        .filter((r) => r.method === "dinheiro")
        .reduce((acc, r) => acc + r.cents, 0),
    [splitParsed],
  );

  const splitRemainingCents = Math.max(0, totalCents - splitSumCents);
  const splitExcessCents = Math.max(0, splitSumCents - totalCents);
  const splitInvalidOverpay = splitExcessCents > splitCashCents;
  const splitReady =
    paymentMethod !== "misto" ||
    (totalCents > 0 && splitSumCents >= totalCents && !splitInvalidOverpay);

  const triggerCardFlash = (productId: number) => {
    setFlashProductId(productId);
    window.setTimeout(() => {
      setFlashProductId((curr) => (curr === productId ? null : curr));
    }, 320);
  };

  const computeEffectiveUnitPrice = (product: Product, nextQty: number) => {
    if (
      product.pack_qty &&
      product.pack_price_cents != null &&
      nextQty >= product.pack_qty &&
      nextQty % product.pack_qty === 0
    ) {
      return {
        unitPriceCents: Math.round(product.pack_price_cents / product.pack_qty),
        isPackPrice: true,
      };
    }
    return {
      unitPriceCents: product.price_cents,
      isPackPrice: false,
    };
  };

  const handleInstantDeduct = async (product: Product, qty: number) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const { unitPriceCents } = computeEffectiveUnitPrice(product, qty);
      await onCreateSale({
        items: [
          {
            product_id: product.id,
            qty,
            unit_price_cents: unitPriceCents,
          },
        ],
        payment_method: instantPayment,
        mode: "instant",
      });
      triggerCardFlash(product.id);
    } finally {
      setSubmitting(false);
    }
  };

  const addToCart = (product: Product, delta: number) => {
    if (instantMode && delta > 0) {
      void handleInstantDeduct(product, delta);
      return;
    }

    triggerCardFlash(product.id);
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product.id === product.id);
      if (idx === -1) {
        if (delta <= 0) return prev;
        const pricing = computeEffectiveUnitPrice(product, delta);
        return [
          ...prev,
          {
            product,
            qty: delta,
            unitPriceCents: pricing.unitPriceCents,
            isPackPrice: pricing.isPackPrice,
          },
        ];
      }
      const nextQty = prev[idx].qty + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      const pricing = computeEffectiveUnitPrice(product, nextQty);
      const copy = [...prev];
      copy[idx] = {
        ...copy[idx],
        product,
        qty: nextQty,
        unitPriceCents: pricing.unitPriceCents,
        isPackPrice: pricing.isPackPrice,
      };
      return copy;
    });
  };

  const removeLine = (productId: number) => {
    setCart((prev) => prev.filter((l) => l.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscountInput("");
    setReceivedInput("");
    setCustomerName("");
    setShowExtras(false);
    setSplitRows([
      { id: 1, method: "pix", amountInput: "" },
      { id: 2, method: "dinheiro", amountInput: "" },
    ]);
    if (paymentMethod === "misto") {
      setPaymentMethod("pix");
    }
  };

  const handleSelectSplitMode = () => {
    setPaymentMethod("misto");
    if (splitSumCents === 0 && totalCents > 0) {
      const half = Math.floor(totalCents / 2);
      setSplitRows([
        { id: 1, method: "pix", amountInput: centsToInput(half) },
        { id: 2, method: "dinheiro", amountInput: centsToInput(totalCents - half) },
      ]);
    }
  };

  const fillRemainingIntoRow = (rowId: number) => {
    setSplitRows((prev) => {
      const othersSum = prev
        .filter((r) => r.id !== rowId)
        .reduce((acc, r) => acc + Math.max(0, parseCurrencyToCents(r.amountInput)), 0);
      const rem = Math.max(0, totalCents - othersSum);
      return prev.map((r) =>
        r.id === rowId ? { ...r, amountInput: centsToInput(rem) } : r,
      );
    });
  };

  const handleFinalizeSale = async () => {
    if (cart.length === 0 || submitting || !splitReady) return;
    setSubmitting(true);
    try {
      const payload: CreateSaleInput = {
        items: cart.map((l) => ({
          product_id: l.product.id,
          qty: l.qty,
          unit_price_cents: l.unitPriceCents,
        })),
        payment_method: paymentMethod,
        discount_cents: discountCents,
        received_cents: receivedCents,
        customer_name: customerName,
        mode: "normal",
      };

      if (paymentMethod === "misto") {
        payload.payments = splitParsed
          .filter((r) => r.cents > 0)
          .map((r) => ({
            payment_method: r.method,
            amount_cents: r.cents,
          }));
      }

      await onCreateSale(payload);
      clearCart();
      searchInputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      const q = search.trim();
      if (!q) {
        if (!instantMode && cart.length > 0 && splitReady) {
          e.preventDefault();
          void handleFinalizeSale();
        }
        return;
      }
      const exactBarcode = activeProducts.find(
        (p) => p.barcode && p.barcode.toLowerCase() === q.toLowerCase(),
      );
      if (exactBarcode) {
        e.preventDefault();
        addToCart(exactBarcode, 1);
        setSearch("");
        return;
      }
      if (filteredProducts.length === 1) {
        e.preventDefault();
        addToCart(filteredProducts[0], 1);
        setSearch("");
      }
    } else if (e.key === "Escape") {
      setSearch("");
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "/" && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === "F7" && !instantMode) {
        e.preventDefault();
        handleSelectSplitMode();
      } else if (e.key === "F8") {
        e.preventDefault();
        setPaymentMethod("pix");
        setInstantPayment("pix");
      } else if (e.key === "F9") {
        e.preventDefault();
        setPaymentMethod("dinheiro");
        setInstantPayment("dinheiro");
      } else if (e.key === "F10") {
        e.preventDefault();
        setPaymentMethod("debito");
        setInstantPayment("debito");
      } else if (e.key === "F11") {
        e.preventDefault();
        setPaymentMethod("credito");
        setInstantPayment("credito");
      } else if (e.key === "F12") {
        e.preventDefault();
        if (!instantMode && cart.length > 0 && splitReady) {
          void handleFinalizeSale();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const favoritesCount = useMemo(
    () => activeProducts.filter((p) => p.is_favorite === 1).length,
    [activeProducts],
  );

  const countByCategory = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of activeProducts) {
      counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    }
    return counts;
  }, [activeProducts]);

  const totalItemsInCart = useMemo(
    () => cart.reduce((acc, l) => acc + l.qty, 0),
    [cart],
  );

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* LEFT PANEL: Fast Product / Beverage Selection Grid */}
      <section className="flex min-h-0 flex-1 flex-col border-r border-slate-200 bg-slate-100">
        {/* Top bar */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Buscar bebida/item ou bipar código de barras... (atalho /)"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-20 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                title="Limpar busca"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <span className="pointer-events-none absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1 rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                <Barcode className="h-3.5 w-3.5" />
                EAN
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setInstantMode((v) => !v)}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer ${
              instantMode
                ? "border-amber-400 bg-amber-500 text-slate-950 shadow-sm shadow-amber-500/30"
                : "border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:bg-amber-50"
            }`}
            title="No Modo Baixa 1-Clique, cada toque em uma bebida já registra a venda e desconta do estoque instantaneamente"
          >
            <Zap
              className={`h-4 w-4 ${instantMode ? "fill-slate-950" : "text-amber-500"}`}
            />
            <span>{instantMode ? "BAIXA 1-CLIQUE ATIVA" : "Baixa 1-Clique"}</span>
          </button>

          {!cashOpen && (
            <button
              type="button"
              onClick={onGoToCash}
              className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
            >
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Caixa fechado
            </button>
          )}
        </div>

        {/* Instant mode visual banner */}
        {instantMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
            <div className="flex items-center gap-2 font-medium">
              <Zap className="h-4 w-4 fill-amber-500 text-amber-600" />
              <span>
                <strong>Modo Rápido de Bebidas:</strong> 1 clique no card (ou no
                botão de Pack) já dá baixa imediata no estoque em{" "}
                <strong className="underline">
                  {PAYMENT_META[instantPayment].label}
                </strong>
                . Errou? Clique em <em>Desfazer</em> ao lado.
              </span>
            </div>
            <div className="flex items-center gap-1">
              {SINGLE_PAYMENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInstantPayment(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    instantPayment === opt.id
                      ? "bg-slate-900 text-white"
                      : "bg-white/80 text-slate-700 hover:bg-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setSelectedCategoryId("all")}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              selectedCategoryId === "all"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
            }`}
          >
            Todos ({activeProducts.length})
          </button>

          <button
            type="button"
            onClick={() => setSelectedCategoryId("favorites")}
            className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              selectedCategoryId === "favorites"
                ? "bg-amber-500 text-slate-950 shadow-xs"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-amber-50"
            }`}
          >
            <Star className="h-3.5 w-3.5 fill-current" />
            Mais Vendidos ({favoritesCount})
          </button>

          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            const count = countByCategory.get(cat.id) ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? "text-white shadow-xs"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                }`}
                style={active ? { backgroundColor: cat.color } : undefined}
              >
                {!active && (
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                )}
                <span>{cat.name}</span>
                <span className={active ? "opacity-80" : "text-slate-400"}>
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        {/* Product Cards Grid */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {filteredProducts.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 text-center">
              <Beer className="mb-2 h-10 w-10 text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">
                Nenhum produto encontrado
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Limpe o filtro ou cadastre novos itens na aba Produtos (F2).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {filteredProducts.map((product) => {
                const inCartQty = cartQtyByProduct.get(product.id) ?? 0;
                const remainingPreview = product.stock_qty - inCartQty;
                const isOut = remainingPreview <= 0;
                const isLow =
                  !isOut && remainingPreview <= product.min_stock_qty;
                const isFlashing = flashProductId === product.id;

                return (
                  <div
                    key={product.id}
                    onClick={() => addToCart(product, 1)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        addToCart(product, 1);
                      }
                    }}
                    className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-white text-left transition-all select-none cursor-pointer active:scale-[0.98] ${
                      isFlashing
                        ? "border-emerald-500 ring-4 ring-emerald-400/40"
                        : inCartQty > 0
                          ? "border-sky-500 shadow-md shadow-sky-900/10 ring-2 ring-sky-500/20"
                          : "border-slate-200 shadow-xs hover:border-sky-400 hover:shadow-md"
                    }`}
                  >
                    <div
                      className="h-1.5 w-full"
                      style={{
                        backgroundColor: product.category_color || "#0284c7",
                      }}
                    />

                    <div className="flex flex-1 flex-col p-3">
                      <div className="mb-1.5 flex items-start justify-between gap-1">
                        <span className="max-w-[75%] truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          {product.category_name}
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onToggleFavorite(product);
                            }}
                            title={
                              product.is_favorite
                                ? "Remover dos mais vendidos"
                                : "Fixar nos mais vendidos"
                            }
                            className={`rounded p-0.5 transition cursor-pointer ${
                              product.is_favorite
                                ? "text-amber-400"
                                : "text-slate-300 opacity-0 group-hover:opacity-100 hover:text-amber-400"
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${product.is_favorite ? "fill-amber-400" : ""}`}
                            />
                          </button>

                          {inCartQty > 0 && (
                            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-600 px-1.5 text-[11px] font-extrabold text-white shadow-xs">
                              {inCartQty}x
                            </span>
                          )}
                        </div>
                      </div>

                      <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-900">
                        {product.short_name || product.name}
                      </h3>
                      {product.short_name !== product.name && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                          {product.name}
                        </p>
                      )}

                      <div className="mt-3 flex items-end justify-between gap-2">
                        <div className="text-lg font-extrabold tracking-tight text-slate-900">
                          {formatBRL(product.price_cents)}
                        </div>

                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                            isOut
                              ? "bg-rose-100 text-rose-700"
                              : isLow
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                          }`}
                          title={`Estoque atual: ${product.stock_qty} ${product.unit}`}
                        >
                          Est: {remainingPreview}
                        </span>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 border-t border-slate-100 bg-slate-50/90 px-2 py-1.5"
                    >
                      {!instantMode && (
                        <button
                          type="button"
                          disabled={inCartQty <= 0}
                          onClick={() => addToCart(product, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                          title="Remover 1"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => addToCart(product, 1)}
                        className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          instantMode
                            ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                            : "bg-sky-600 text-white hover:bg-sky-700"
                        }`}
                      >
                        {instantMode ? (
                          <>
                            <Zap className="h-3.5 w-3.5 fill-current" />
                            Baixar 1
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />1
                          </>
                        )}
                      </button>

                      {product.pack_qty && product.pack_qty > 1 && (
                        <button
                          type="button"
                          onClick={() => addToCart(product, product.pack_qty!)}
                          className="flex h-8 items-center justify-center gap-0.5 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-extrabold text-slate-800 transition hover:border-sky-500 hover:bg-sky-50 hover:text-sky-800 cursor-pointer"
                          title={
                            product.pack_price_cents != null
                              ? `Pack com ${product.pack_qty} por ${formatBRL(product.pack_price_cents)}`
                              : `Adicionar fardo/pack de ${product.pack_qty} unidades`
                          }
                        >
                          <Package className="h-3 w-3 text-sky-600" />+
                          {product.pack_qty}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT PANEL */}
      <aside className="flex h-[48vh] w-full shrink-0 flex-col bg-white shadow-xl lg:h-full lg:w-[400px] xl:w-[430px]">
        {instantMode ? (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50/80 px-4 py-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-600" />
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Baixas Recentes (Ao Vivo)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Clique em Desfazer para estornar o estoque
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInstantMode(false)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Voltar ao Carrinho
              </button>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-3 py-2">
              {recentSales.slice(0, 20).map((sale) => (
                <div
                  key={sale.id}
                  className={`flex items-center justify-between gap-2 py-2.5 ${
                    sale.status === "cancelled" ? "opacity-50" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        #{sale.sale_number}
                      </span>
                      <span
                        title={formatPaymentSummary(
                          sale.payment_method,
                          sale.payments,
                        )}
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${PAYMENT_META[sale.payment_method].badgeClass}`}
                      >
                        {PAYMENT_META[sale.payment_method].short}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatTime(sale.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-semibold text-slate-800">
                      {sale.items
                        .map((i) => `${i.qty}x ${i.product_name}`)
                        .join(", ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-extrabold ${
                        sale.status === "cancelled"
                          ? "line-through text-slate-400"
                          : "text-slate-900"
                      }`}
                    >
                      {formatBRL(sale.total_cents)}
                    </span>
                    {sale.status === "completed" && (
                      <button
                        type="button"
                        onClick={() => void onCancelSale(sale.id)}
                        className="flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                        title="Cancelar venda e devolver itens ao estoque"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Desfazer
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {recentSales.length === 0 && (
                <div className="flex h-48 flex-col items-center justify-center text-center text-slate-400">
                  <Zap className="mb-2 h-8 w-8 opacity-40" />
                  <p className="text-xs font-medium">
                    Toque em qualquer bebida ao lado para dar baixa imediata.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col">
            {/* Cart Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-sky-600" />
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Pedido Atual
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {totalItemsInCart === 0
                      ? "Clique nos produtos para lançar"
                      : `${totalItemsInCart} ${totalItemsInCart === 1 ? "unidade" : "unidades"} no balcão`}
                  </p>
                </div>
              </div>

              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Limpar
                </button>
              )}
            </div>

            {/* Cart Items */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              {cart.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                    <Beer className="h-7 w-7" />
                  </div>
                  <p className="text-sm font-bold text-slate-700">
                    Caixa pronto para lançamento
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Clique em qualquer bebida à esquerda, use{" "}
                    <strong>+Pack</strong> para fardos, ou use{" "}
                    <strong>Dividir (F7)</strong> para pagamento misto.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {cart.map((line) => {
                    const liveProd =
                      productById.get(line.product.id) ?? line.product;
                    return (
                      <div
                        key={line.product.id}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-slate-900">
                              {line.product.short_name || line.product.name}
                            </p>
                            {line.isPackPrice && (
                              <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                                PACK
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {formatBRL(line.unitPriceCents)} / {liveProd.unit}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => addToCart(liveProd, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-extrabold text-slate-900">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => addToCart(liveProd, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="w-20 text-right">
                          <p className="text-xs font-extrabold text-slate-900">
                            {formatBRL(line.unitPriceCents * line.qty)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeLine(line.product.id)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          title="Remover item"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Checkout Footer */}
            <div className="border-t border-slate-200 bg-slate-50 p-3.5">
              <button
                type="button"
                onClick={() => setShowExtras((v) => !v)}
                className="mb-2 flex w-full items-center justify-between text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <span>Desconto ou nome do cliente (opcional)</span>
                {showExtras ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showExtras && (
                <div className="mb-2.5 grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-slate-500">
                      Desconto (R$)
                    </label>
                    <input
                      type="text"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-slate-500">
                      Cliente / Mesa
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Balcão"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Totals */}
              <div className="mb-2.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-white">
                {discountCents > 0 && (
                  <div className="mb-1 flex items-center justify-between text-[11px] text-slate-300">
                    <span>Subtotal {formatBRL(subtotalCents)}</span>
                    <span className="text-amber-300">
                      - {formatBRL(discountCents)} desc.
                    </span>
                  </div>
                )}
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Total a Pagar
                  </span>
                  <span className="text-2xl font-black tracking-tight text-emerald-400">
                    {formatBRL(totalCents)}
                  </span>
                </div>
              </div>

              {/* Payment Method Grid (4 single + Dividir) */}
              <div className="mb-2.5 grid grid-cols-5 gap-1.5">
                {SINGLE_PAYMENT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-center transition cursor-pointer ${
                        active
                          ? opt.activeClass
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-[10px] font-bold">{opt.label}</span>
                      <span className="font-mono text-[9px] opacity-60">
                        {opt.shortcut}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={handleSelectSplitMode}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-center transition cursor-pointer ${
                    paymentMethod === "misto"
                      ? "border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-500/30"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-amber-50"
                  }`}
                  title="Dividir pagamento entre duas ou mais formas (ex: Pix + Dinheiro)"
                >
                  <Split className="h-4 w-4" />
                  <span className="text-[10px] font-bold">Dividir</span>
                  <span className="font-mono text-[9px] opacity-60">F7</span>
                </button>
              </div>

              {/* Cash Change Calculator (single cash) */}
              {paymentMethod === "dinheiro" && cart.length > 0 && (
                <div className="mb-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-emerald-900">
                      Valor Recebido (R$):
                    </label>
                    <input
                      type="text"
                      value={receivedInput}
                      onChange={(e) => setReceivedInput(e.target.value)}
                      placeholder={centsToInput(totalCents)}
                      className="w-28 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-right text-xs font-extrabold text-slate-900 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="mb-2 flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setReceivedInput("")}
                      className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 cursor-pointer"
                    >
                      Exato
                    </button>
                    {QUICK_CASH_NOTES.filter((n) => n >= totalCents).map(
                      (note) => (
                        <button
                          key={note}
                          type="button"
                          onClick={() => setReceivedInput(centsToInput(note))}
                          className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 cursor-pointer"
                        >
                          R$ {note / 100}
                        </button>
                      ),
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-emerald-200/80 pt-1.5 text-xs">
                    <span className="font-semibold text-emerald-800">Troco:</span>
                    <span className="text-sm font-black text-emerald-950">
                      {formatBRL(changeCents)}
                    </span>
                  </div>
                </div>
              )}

              {/* Split / Mixed Payment Panel */}
              {paymentMethod === "misto" && cart.length > 0 && (
                <div className="mb-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-amber-950">
                      Pagamento Dividido
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSplitRows((prev) => [
                          ...prev,
                          { id: Date.now(), method: "debito", amountInput: "" },
                        ])
                      }
                      className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                    >
                      + Adicionar forma
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {splitRows.map((row) => (
                      <div key={row.id} className="flex items-center gap-1.5">
                        <select
                          value={row.method}
                          onChange={(e) =>
                            setSplitRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? {
                                      ...r,
                                      method: e.target
                                        .value as SinglePaymentMethod,
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                        >
                          <option value="pix">Pix</option>
                          <option value="dinheiro">Dinheiro</option>
                          <option value="debito">Débito</option>
                          <option value="credito">Crédito</option>
                        </select>

                        <input
                          type="text"
                          value={row.amountInput}
                          onChange={(e) =>
                            setSplitRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? { ...r, amountInput: e.target.value }
                                  : r,
                              ),
                            )
                          }
                          placeholder="0,00"
                          className="min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-right text-xs font-extrabold text-slate-900"
                        />

                        <button
                          type="button"
                          onClick={() => fillRemainingIntoRow(row.id)}
                          className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100 cursor-pointer"
                          title="Preencher com o valor restante da conta"
                        >
                          Restante
                        </button>

                        {splitRows.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSplitRows((prev) =>
                                prev.filter((r) => r.id !== row.id),
                              )
                            }
                            className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-amber-200 pt-1.5 text-[11px] font-bold">
                    {splitRemainingCents > 0 ? (
                      <span className="text-amber-900">
                        Falta completar: {formatBRL(splitRemainingCents)}
                      </span>
                    ) : splitInvalidOverpay ? (
                      <span className="text-rose-700">
                        Excesso só permitido na parcela em Dinheiro
                      </span>
                    ) : splitExcessCents > 0 ? (
                      <span className="text-emerald-800">
                        Troco em dinheiro: {formatBRL(splitExcessCents)}
                      </span>
                    ) : (
                      <span className="text-emerald-800">
                        Pagamento completo!
                      </span>
                    )}
                    <span className="font-mono text-slate-700">
                      Soma: {formatBRL(splitSumCents)}
                    </span>
                  </div>
                </div>
              )}

              {/* Primary Confirm CTA */}
              <button
                type="button"
                disabled={cart.length === 0 || submitting || !splitReady}
                onClick={() => void handleFinalizeSale()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-700 active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none cursor-pointer disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="h-5 w-5" />
                <span>
                  {submitting
                    ? "Registrando baixa..."
                    : "FINALIZAR E DAR BAIXA (F12)"}
                </span>
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
