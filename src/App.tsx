import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, RotateCcw, X } from "lucide-react";
import type {
  AppSettings,
  BackupFileInfo,
  CashMovementType,
  CashSummary,
  Category,
  CreateSaleInput,
  Product,
  ProductInput,
  Sale,
  StockAdjustmentInput,
  StockMovement,
  SystemInfo,
  UpdateSettingsInput,
} from "../shared/types";
import { api, ApiError } from "./lib/api";
import { formatBRL } from "./lib/format";
import { Sidebar, type AppTab } from "./components/Sidebar";
import { PdvView } from "./components/PdvView";
import { ProductsView } from "./components/ProductsView";
import { CashView } from "./components/CashView";
import { ReportsView } from "./components/ReportsView";
import { SettingsView } from "./components/SettingsView";
import { PinModal } from "./components/PinModal";

interface ToastMessage {
  id: number;
  kind: "success" | "error";
  text: string;
  undoSaleId?: number;
}

interface PendingPinRequest {
  title: string;
  description: string;
  run: (pin: string) => Promise<void>;
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("pdv");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [cashSummary, setCashSummary] = useState<CashSummary | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [loading, setLoading] = useState(true);

  // Manager PIN modal state
  const [pinRequest, setPinRequest] = useState<PendingPinRequest | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState(false);

  const showToast = useCallback(
    (kind: "success" | "error", text: string, undoSaleId?: number) => {
      const id = Date.now();
      setToast({ id, kind, text, undoSaleId });
      window.setTimeout(
        () => {
          setToast((curr) => (curr?.id === id ? null : curr));
        },
        undoSaleId ? 6500 : 3800,
      );
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    try {
      const [cats, prods, sales, movements, cash, sys, cfg, bks] =
        await Promise.all([
          api.listCategories(),
          api.listProducts(),
          api.listSales({ limit: 30 }),
          api.listStockMovements({ limit: 80 }),
          api.getCashSummary(),
          api.getSystemInfo(),
          api.getSettings(),
          api.listBackups(),
        ]);
      setCategories(cats);
      setProducts(prods);
      setRecentSales(sales);
      setStockMovements(movements);
      setCashSummary(cash);
      setSystemInfo(sys);
      setSettings(cfg);
      setBackups(bks);
      setRefreshToken((n) => n + 1);
    } catch (error) {
      showToast(
        "error",
        error instanceof Error
          ? error.message
          : "Não foi possível conectar ao servidor local.",
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Real-time SSE sync across all devices on LAN
  const refreshTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setRealtimeConnected(true);
    es.onerror = () => setRealtimeConnected(false);
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as { type?: string };
        if (parsed.type === "connected") {
          setRealtimeConnected(true);
          return;
        }
        if (parsed.type === "sync") {
          if (refreshTimerRef.current) {
            window.clearTimeout(refreshTimerRef.current);
          }
          refreshTimerRef.current = window.setTimeout(() => {
            void refreshAll();
          }, 120);
        }
      } catch {
        // ignore keepalive comments
      }
    };
    return () => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      es.close();
    };
  }, [refreshAll]);

  // Global navigation shortcuts F1-F5
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F1") {
        e.preventDefault();
        setActiveTab("pdv");
      } else if (e.key === "F2") {
        e.preventDefault();
        setActiveTab("products");
      } else if (e.key === "F3") {
        e.preventDefault();
        setActiveTab("cash");
      } else if (e.key === "F4") {
        e.preventDefault();
        setActiveTab("reports");
      } else if (e.key === "F5") {
        e.preventDefault();
        setActiveTab("settings");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /**
   * Executes a potentially PIN-protected action.
   * If the backend responds with MANAGER_PIN_REQUIRED, opens the PIN modal
   * and retries with the entered PIN cleanly.
   */
  const runProtected = useCallback(
    async (
      meta: { title: string; description: string },
      action: (pin?: string) => Promise<void>,
    ): Promise<void> => {
      try {
        await action(undefined);
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.code === "MANAGER_PIN_REQUIRED"
        ) {
          setPinError(null);
          return new Promise<void>((resolve) => {
            setPinRequest({
              title: meta.title,
              description: meta.description,
              run: async (pin: string) => {
                await action(pin);
                resolve();
              },
            });
          });
        }
        showToast(
          "error",
          error instanceof Error ? error.message : "Erro ao executar operação.",
        );
        throw error;
      }
    },
    [showToast],
  );

  const handleConfirmPin = async (pin: string) => {
    if (!pinRequest) return;
    setPinSubmitting(true);
    setPinError(null);
    try {
      await pinRequest.run(pin);
      setPinRequest(null);
    } catch (error) {
      if (error instanceof ApiError && error.code === "MANAGER_PIN_INVALID") {
        setPinError("PIN incorreto. Tente novamente.");
      } else {
        setPinRequest(null);
        showToast(
          "error",
          error instanceof Error ? error.message : "Erro ao executar operação.",
        );
      }
    } finally {
      setPinSubmitting(false);
    }
  };

  const lowStockCount = useMemo(
    () =>
      products.filter((p) => p.active === 1 && p.stock_qty <= p.min_stock_qty)
        .length,
    [products],
  );

  const handleCreateSale = async (input: CreateSaleInput): Promise<Sale> => {
    try {
      const sale = await api.createSale(input);
      await refreshAll();
      const summaryItems = sale.items
        .map((i) => `${i.qty}x ${i.product_name}`)
        .join(", ");
      showToast(
        "success",
        `Baixa #${sale.sale_number} registrada (${formatBRL(sale.total_cents)}) — ${summaryItems}`,
        sale.id,
      );
      return sale;
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Erro ao registrar venda.",
      );
      throw error;
    }
  };

  const handleCancelSale = async (saleId: number) => {
    await runProtected(
      {
        title: "Autorizar Estorno de Venda",
        description: "Informe o PIN de gerente para cancelar e devolver estoque",
      },
      async (pin) => {
        const cancelled = await api.cancelSale(saleId, pin);
        await refreshAll();
        showToast(
          "success",
          `Venda #${cancelled.sale_number} cancelada e estoque devolvido.`,
        );
      },
    );
  };

  const handleToggleFavorite = async (product: Product) => {
    try {
      await api.updateProduct(product.id, {
        is_favorite: product.is_favorite === 1 ? 0 : 1,
      });
      await refreshAll();
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Erro ao atualizar favorito.",
      );
    }
  };

  const handleCreateCategory = async (input: { name: string; color: string }) => {
    await runProtected(
      {
        title: "Autorizar Nova Categoria",
        description: "Informe o PIN de gerente para cadastrar categoria",
      },
      async (pin) => {
        await api.createCategory(input, pin);
        await refreshAll();
        showToast("success", `Categoria "${input.name}" criada.`);
      },
    );
  };

  const handleCreateProduct = async (input: ProductInput) => {
    await runProtected(
      {
        title: "Autorizar Cadastro de Produto",
        description: "Informe o PIN de gerente para salvar o produto",
      },
      async (pin) => {
        await api.createProduct(input, pin);
        await refreshAll();
        showToast("success", `Produto "${input.name}" cadastrado.`);
      },
    );
  };

  const handleUpdateProduct = async (id: number, input: Partial<ProductInput>) => {
    await runProtected(
      {
        title: "Autorizar Edição de Produto",
        description: "Informe o PIN de gerente para alterar preço ou dados",
      },
      async (pin) => {
        await api.updateProduct(id, input, pin);
        await refreshAll();
        showToast("success", "Produto atualizado.");
      },
    );
  };

  const handleDeleteProduct = async (id: number) => {
    await runProtected(
      {
        title: "Autorizar Exclusão de Produto",
        description: "Informe o PIN de gerente para remover ou arquivar",
      },
      async (pin) => {
        const res = await api.deleteProduct(id, pin);
        await refreshAll();
        showToast(
          "success",
          res.archived
            ? "Produto arquivado (mantido no histórico de vendas)."
            : "Produto removido do catálogo.",
        );
      },
    );
  };

  const handleAdjustStock = async (input: StockAdjustmentInput) => {
    await runProtected(
      {
        title: "Autorizar Movimentação de Estoque",
        description: "Informe o PIN de gerente para confirmar a movimentação",
      },
      async (pin) => {
        const res = await api.adjustStock(input, pin);
        await refreshAll();
        showToast(
          "success",
          `Estoque de "${res.product.short_name}" atualizado para ${res.product.stock_qty} ${res.product.unit}.`,
        );
      },
    );
  };

  const handleOpenCash = async (input: {
    operator_name: string;
    opening_balance_cents: number;
    notes: string;
  }) => {
    try {
      await api.openCashSession(input);
      await refreshAll();
      showToast("success", "Caixa aberto com sucesso.");
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Erro ao abrir caixa.",
      );
    }
  };

  const handleAddCashMovement = async (input: {
    type: CashMovementType;
    amount_cents: number;
    reason: string;
  }) => {
    try {
      await api.addCashMovement(input);
      await refreshAll();
      showToast(
        "success",
        input.type === "suprimento"
          ? "Suprimento registrado no caixa."
          : "Sangria registrada no caixa.",
      );
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Erro ao movimentar caixa.",
      );
    }
  };

  const handleCloseCash = async (input: {
    closing_balance_cents: number;
    notes: string;
  }) => {
    await runProtected(
      {
        title: "Autorizar Fechamento de Caixa",
        description: "Informe o PIN de gerente para encerrar o turno",
      },
      async (pin) => {
        const res = await api.closeCashSession(input, pin);
        await refreshAll();
        showToast(
          "success",
          res.backup
            ? `Turno encerrado e backup salvo (${res.backup.filename}).`
            : "Turno encerrado e caixa fechado.",
        );
      },
    );
  };

  const handleUpdateSettings = async (input: UpdateSettingsInput) => {
    await runProtected(
      {
        title: "Confirmar Alteração de Configurações",
        description: "Informe o PIN de gerente atual para salvar",
      },
      async (pin) => {
        await api.updateSettings(input, pin);
        await refreshAll();
        showToast("success", "Configurações salvas com sucesso.");
      },
    );
  };

  const handleCreateBackupNow = async () => {
    try {
      const info = await api.createBackupNow();
      await refreshAll();
      showToast("success", `Backup criado: ${info.filename}`);
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Falha ao criar backup.",
      );
    }
  };

  const handleRestoreBackup = async (payload: {
    filename?: string;
    base64?: string;
  }) => {
    await runProtected(
      {
        title: "Autorizar Restauração de Backup",
        description: "Informe o PIN de gerente para substituir os dados atuais",
      },
      async (pin) => {
        const res = await api.restoreBackup(payload, pin);
        await refreshAll();
        showToast(
          "success",
          res.safetyBackup
            ? `Backup restaurado! Cópia de segurança salva em ${res.safetyBackup.filename}.`
            : "Backup restaurado com sucesso!",
        );
      },
    );
  };

  const lanUrl = systemInfo?.lanUrls?.[0] ?? null;

  const handleCopyLan = () => {
    if (!lanUrl) return;
    void navigator.clipboard?.writeText(lanUrl);
    showToast(
      "success",
      `Endereço da rede local copiado: ${lanUrl} (abra no celular ou outro PC do mesmo Wi-Fi)`,
    );
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lowStockCount={lowStockCount}
        cashOpen={Boolean(cashSummary?.session)}
        pinEnabled={Boolean(settings?.has_manager_pin)}
        realtimeConnected={realtimeConnected}
        lanUrl={lanUrl}
        onCopyLan={handleCopyLan}
      />

      <main className="relative min-w-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm font-semibold text-slate-500">
            Carregando BalcãoFácil PDV...
          </div>
        ) : activeTab === "pdv" ? (
          <PdvView
            categories={categories}
            products={products}
            recentSales={recentSales}
            cashOpen={Boolean(cashSummary?.session)}
            onCreateSale={handleCreateSale}
            onCancelSale={handleCancelSale}
            onToggleFavorite={handleToggleFavorite}
            onGoToCash={() => setActiveTab("cash")}
          />
        ) : activeTab === "products" ? (
          <ProductsView
            categories={categories}
            products={products}
            stockMovements={stockMovements}
            onCreateCategory={handleCreateCategory}
            onCreateProduct={handleCreateProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            onAdjustStock={handleAdjustStock}
          />
        ) : activeTab === "cash" ? (
          <CashView
            cashSummary={cashSummary}
            onOpenCash={handleOpenCash}
            onAddMovement={handleAddCashMovement}
            onCloseCash={handleCloseCash}
          />
        ) : activeTab === "reports" ? (
          <ReportsView
            onCancelSale={handleCancelSale}
            refreshToken={refreshToken}
          />
        ) : (
          <SettingsView
            settings={settings}
            backups={backups}
            systemInfo={systemInfo}
            realtimeConnected={realtimeConnected}
            onUpdateSettings={handleUpdateSettings}
            onCreateBackupNow={handleCreateBackupNow}
            onRestoreBackup={handleRestoreBackup}
            onCopyLan={handleCopyLan}
          />
        )}

        {/* Manager PIN Modal */}
        <PinModal
          open={Boolean(pinRequest)}
          title={pinRequest?.title ?? "Autorização de Gerente"}
          description={pinRequest?.description}
          errorMessage={pinError}
          loading={pinSubmitting}
          onCancel={() => {
            setPinRequest(null);
            setPinError(null);
          }}
          onConfirm={(pin) => void handleConfirmPin(pin)}
        />

        {/* Toast Notification with instant Undo support */}
        {toast && (
          <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex max-w-md justify-end">
            <div
              className={`pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs font-bold shadow-2xl ${
                toast.kind === "success"
                  ? "border-emerald-500/30 bg-slate-900 text-white"
                  : "border-rose-400 bg-rose-600 text-white"
              }`}
            >
              {toast.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-white" />
              )}
              <span className="leading-snug">{toast.text}</span>
              {toast.undoSaleId && (
                <button
                  type="button"
                  onClick={() => {
                    const id = toast.undoSaleId!;
                    setToast(null);
                    void handleCancelSale(id);
                  }}
                  className="ml-1 flex shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Desfazer
                </button>
              )}
              <button
                type="button"
                onClick={() => setToast(null)}
                className="rounded p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
export default App;
