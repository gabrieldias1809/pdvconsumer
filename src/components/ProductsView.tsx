import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Edit3,
  History,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type {
  Category,
  Product,
  ProductInput,
  StockAdjustmentInput,
  StockMovement,
} from "../../shared/types";
import {
  centsToInput,
  formatBRL,
  formatDateTime,
  parseCurrencyToCents,
  STOCK_MOVEMENT_LABELS,
} from "../lib/format";

interface ProductsViewProps {
  categories: Category[];
  products: Product[];
  stockMovements: StockMovement[];
  onCreateCategory: (input: { name: string; color: string }) => Promise<void>;
  onCreateProduct: (input: ProductInput) => Promise<void>;
  onUpdateProduct: (id: number, input: Partial<ProductInput>) => Promise<void>;
  onDeleteProduct: (id: number) => Promise<void>;
  onAdjustStock: (input: StockAdjustmentInput) => Promise<void>;
}

const COLOR_PRESETS = [
  "#d97706",
  "#dc2626",
  "#0284c7",
  "#7c3aed",
  "#059669",
  "#ea580c",
  "#db2777",
  "#0f766e",
];

export function ProductsView({
  categories,
  products,
  stockMovements,
  onCreateCategory,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAdjustStock,
}: ProductsViewProps) {
  const [subTab, setSubTab] = useState<"catalog" | "movements">("catalog");
  const [search, setSearch] = useState("");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formShortName, setFormShortName] = useState("");
  const [formCategoryId, setFormCategoryId] = useState<number>(
    categories[0]?.id ?? 1,
  );
  const [formBarcode, setFormBarcode] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formCost, setFormCost] = useState("");
  const [formStock, setFormStock] = useState("0");
  const [formMinStock, setFormMinStock] = useState("10");
  const [formPackQty, setFormPackQty] = useState("");
  const [formPackPrice, setFormPackPrice] = useState("");
  const [formUnit, setFormUnit] = useState("un");
  const [formFavorite, setFormFavorite] = useState(false);

  // Stock modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockType, setStockType] = useState<"restock" | "loss" | "adjustment">(
    "restock",
  );
  const [stockQty, setStockQty] = useState("12");
  const [stockReason, setStockReason] = useState("");

  // Category quick form
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatColor, setNewCatColor] = useState(COLOR_PRESETS[0]);

  const [saving, setSaving] = useState(false);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active === 1),
    [products],
  );

  const lowStockCount = useMemo(
    () => activeProducts.filter((p) => p.stock_qty <= p.min_stock_qty).length,
    [activeProducts],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (onlyLowStock && p.stock_qty > p.min_stock_qty) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.short_name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [activeProducts, search, onlyLowStock]);

  const openNewProduct = () => {
    setEditingProduct(null);
    setFormName("");
    setFormShortName("");
    setFormCategoryId(categories[0]?.id ?? 1);
    setFormBarcode("");
    setFormPrice("");
    setFormCost("");
    setFormStock("0");
    setFormMinStock("12");
    setFormPackQty("");
    setFormPackPrice("");
    setFormUnit("un");
    setFormFavorite(false);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormShortName(p.short_name);
    setFormCategoryId(p.category_id);
    setFormBarcode(p.barcode);
    setFormPrice(centsToInput(p.price_cents));
    setFormCost(centsToInput(p.cost_cents));
    setFormStock(String(p.stock_qty));
    setFormMinStock(String(p.min_stock_qty));
    setFormPackQty(p.pack_qty ? String(p.pack_qty) : "");
    setFormPackPrice(
      p.pack_price_cents != null ? centsToInput(p.pack_price_cents) : "",
    );
    setFormUnit(p.unit);
    setFormFavorite(p.is_favorite === 1);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: ProductInput = {
        category_id: Number(formCategoryId),
        name: formName.trim(),
        short_name: formShortName.trim() || formName.trim(),
        barcode: formBarcode.trim(),
        price_cents: parseCurrencyToCents(formPrice),
        cost_cents: parseCurrencyToCents(formCost),
        stock_qty: Number.parseInt(formStock, 10) || 0,
        min_stock_qty: Number.parseInt(formMinStock, 10) || 0,
        pack_qty: formPackQty ? Number.parseInt(formPackQty, 10) || null : null,
        pack_price_cents: formPackPrice
          ? parseCurrencyToCents(formPackPrice)
          : null,
        unit: formUnit.trim() || "un",
        is_favorite: formFavorite ? 1 : 0,
      };
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, payload);
      } else {
        await onCreateProduct(payload);
      }
      setProductModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openStockModal = (
    product: Product,
    defaultType: "restock" | "loss" | "adjustment",
  ) => {
    setStockTarget(product);
    setStockType(defaultType);
    setStockQty(
      defaultType === "adjustment"
        ? String(product.stock_qty)
        : String(product.pack_qty ?? 12),
    );
    setStockReason("");
  };

  const handleConfirmStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setSaving(true);
    try {
      await onAdjustStock({
        product_id: stockTarget.id,
        type: stockType,
        qty: Number.parseInt(stockQty, 10) || 0,
        reason: stockReason,
      });
      setStockTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setSaving(true);
    try {
      await onCreateCategory({ name: newCatName.trim(), color: newCatColor });
      setNewCatName("");
      setShowCategoryForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Produtos &amp; Controle de Estoque
          </h1>
          <p className="text-xs text-slate-500">
            Cadastre bebidas/itens, configure packs (fardos) e registre entradas
            ou baixas manuais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab("catalog")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                subTab === "catalog"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Catálogo ({activeProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("movements")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                subTab === "movements"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Histórico de Baixas
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCategoryForm((v) => !v)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            + Categoria
          </button>

          <button
            type="button"
            onClick={openNewProduct}
            className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo Produto
          </button>
        </div>
      </div>

      {/* Optional inline category form */}
      {showCategoryForm && (
        <form
          onSubmit={(e) => void handleAddCategory(e)}
          className="flex flex-wrap items-center gap-3 border-b border-sky-200 bg-sky-50 px-6 py-3"
        >
          <span className="text-xs font-bold text-sky-950">Nova Categoria:</span>
          <input
            type="text"
            required
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Ex: Vinhos, Conveniência..."
            className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            {COLOR_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewCatColor(c)}
                className={`h-6 w-6 rounded-full transition cursor-pointer ${
                  newCatColor === c ? "ring-2 ring-slate-900 ring-offset-2" : ""
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700 cursor-pointer"
          >
            Salvar
          </button>
          <button
            type="button"
            onClick={() => setShowCategoryForm(false)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Cancelar
          </button>
        </form>
      )}

      {/* Body */}
      {subTab === "catalog" ? (
        <div className="flex min-h-0 flex-1 flex-col p-6">
          {/* Search + Low Stock Filter */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[260px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar por nome, categoria ou código de barras..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-4 pl-10 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setOnlyLowStock((v) => !v)}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                onlyLowStock
                  ? "border-rose-400 bg-rose-50 text-rose-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              Estoque Baixo ({lowStockCount})
            </button>
          </div>

          {/* Product Table */}
          <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3 text-right">Venda / Custo</th>
                  <th className="px-4 py-3 text-center">Pack / Fardo</th>
                  <th className="px-4 py-3 text-center">Estoque Atual</th>
                  <th className="px-4 py-3 text-right">Ações Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isOut = p.stock_qty <= 0;
                  const isLow = !isOut && p.stock_qty <= p.min_stock_qty;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span>Card: {p.short_name}</span>
                          {p.barcode && (
                            <span className="font-mono">• EAN {p.barcode}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: p.category_color }}
                          />
                          {p.category_name}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-extrabold text-slate-900">
                          {formatBRL(p.price_cents)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Custo: {formatBRL(p.cost_cents)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {p.pack_qty ? (
                          <div>
                            <span className="rounded-md bg-sky-50 px-2 py-0.5 font-bold text-sky-800">
                              {p.pack_qty} {p.unit}
                            </span>
                            {p.pack_price_cents != null && (
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {formatBRL(p.pack_price_cents)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold ${
                            isOut
                              ? "bg-rose-100 text-rose-700"
                              : isLow
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {p.stock_qty} {p.unit}
                        </span>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          Mín: {p.min_stock_qty}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openStockModal(p, "restock")}
                            className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                            title="Dar entrada no estoque (compra/reposição)"
                          >
                            <ArrowUpCircle className="h-3.5 w-3.5" />
                            Entrada
                          </button>
                          <button
                            type="button"
                            onClick={() => openStockModal(p, "loss")}
                            className="flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                            title="Registrar perda, quebra ou consumo interno"
                          >
                            <ArrowDownCircle className="h-3.5 w-3.5" />
                            Baixa
                          </button>
                          <button
                            type="button"
                            onClick={() => openStockModal(p, "adjustment")}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="Ajuste manual de inventário"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
                            title="Editar produto"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Remover/arquivar "${p.name}" do catálogo?`,
                                )
                              ) {
                                void onDeleteProduct(p.id);
                              }
                            }}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title="Excluir ou arquivar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Stock Movement History */
        <div className="min-h-0 flex-1 overflow-auto p-6">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-4 py-3">Data / Hora</th>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Movimento</th>
                  <th className="px-4 py-3 text-right">Saldo Após</th>
                  <th className="px-4 py-3">Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockMovements.map((m) => {
                  const meta = STOCK_MOVEMENT_LABELS[m.type];
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 text-xs text-slate-500">
                        {formatDateTime(m.created_at)}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {m.product_name}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono text-xs font-extrabold ${
                          m.qty_delta > 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-700">
                        {m.stock_after}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">
                        {m.reason}
                      </td>
                    </tr>
                  );
                })}
                {stockMovements.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center text-xs text-slate-400"
                    >
                      Nenhuma movimentação de estoque registrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Create/Edit Product */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingProduct ? "Editar Produto" : "Novo Produto / Bebida"}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveProduct(e)}
              className="space-y-3.5 p-5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Nome completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex: Heineken Long Neck 330ml"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Nome curto (aparece no card do PDV)
                  </label>
                  <input
                    type="text"
                    value={formShortName}
                    onChange={(e) => setFormShortName(e.target.value)}
                    placeholder="Ex: Heineken LN"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Categoria *
                  </label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Preço de Venda (R$) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="12,00"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Custo Unitário (R$)
                  </label>
                  <input
                    type="text"
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    placeholder="6,50"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Código de Barras (EAN)
                  </label>
                  <input
                    type="text"
                    value={formBarcode}
                    onChange={(e) => setFormBarcode(e.target.value)}
                    placeholder="789..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Unidade
                    </label>
                    <input
                      type="text"
                      value={formUnit}
                      onChange={(e) => setFormUnit(e.target.value)}
                      placeholder="un"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Estoque Mín.
                    </label>
                    <input
                      type="number"
                      value={formMinStock}
                      onChange={(e) => setFormMinStock(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                {!editingProduct && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Estoque Inicial
                    </label>
                    <input
                      type="number"
                      value={formStock}
                      onChange={(e) => setFormStock(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Qtd. Pack / Fardo (opcional)
                  </label>
                  <input
                    type="number"
                    min="2"
                    value={formPackQty}
                    onChange={(e) => setFormPackQty(e.target.value)}
                    placeholder="Ex: 6 ou 12"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Preço do Pack (R$, opcional)
                  </label>
                  <input
                    type="text"
                    value={formPackPrice}
                    onChange={(e) => setFormPackPrice(e.target.value)}
                    placeholder="Ex: 69,00"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formFavorite}
                  onChange={(e) => setFormFavorite(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                Fixar nos &ldquo;Mais Vendidos&rdquo; do PDV
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-sky-700 cursor-pointer"
                >
                  {saving ? "Salvando..." : "Salvar Produto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Stock Adjustment */}
      {stockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Movimentar Estoque
                </h2>
                <p className="text-xs text-slate-500">
                  {stockTarget.name} • Saldo atual:{" "}
                  <strong>
                    {stockTarget.stock_qty} {stockTarget.unit}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleConfirmStock(e)}
              className="space-y-4 p-5"
            >
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "restock", label: "Entrada (+)" },
                    { id: "loss", label: "Baixa/Perda (-)" },
                    { id: "adjustment", label: "Contagem Exata" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStockType(opt.id)}
                    className={`rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                      stockType === opt.id
                        ? "border-sky-500 bg-sky-50 text-sky-900"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {stockType === "adjustment"
                    ? "Novo saldo contado no estoque"
                    : "Quantidade"}
                </label>
                <input
                  type="number"
                  required
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-lg font-extrabold text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                {stockTarget.pack_qty && stockType !== "adjustment" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[1, 2, 3, 5].map((packs) => (
                      <button
                        key={packs}
                        type="button"
                        onClick={() =>
                          setStockQty(String(packs * stockTarget.pack_qty!))
                        }
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-sky-100 hover:text-sky-800 cursor-pointer"
                      >
                        {packs} {packs === 1 ? "pack" : "packs"} (
                        {packs * stockTarget.pack_qty!})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Observação / Motivo
                </label>
                <input
                  type="text"
                  value={stockReason}
                  onChange={(e) => setStockReason(e.target.value)}
                  placeholder={
                    stockType === "restock"
                      ? "Ex: Compra distribuidora / reposição geladeira"
                      : stockType === "loss"
                        ? "Ex: Garrafa quebrada / cortesia"
                        : "Ex: Conferência física do dia"
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStockTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {saving ? "Salvando..." : "Confirmar Movimentação"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
