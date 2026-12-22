import {
  BarChart3,
  Beer,
  Package,
  Radio,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Wallet,
  Wifi,
} from "lucide-react";

export type AppTab = "pdv" | "products" | "cash" | "reports" | "settings";

interface SidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  lowStockCount: number;
  cashOpen: boolean;
  pinEnabled: boolean;
  realtimeConnected: boolean;
  lanUrl: string | null;
  onCopyLan: () => void;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  shortcut: string;
  icon: typeof ShoppingCart;
}> = [
  { id: "pdv", label: "PDV Balcão", shortcut: "F1", icon: ShoppingCart },
  { id: "products", label: "Produtos", shortcut: "F2", icon: Package },
  { id: "cash", label: "Caixa", shortcut: "F3", icon: Wallet },
  { id: "reports", label: "Relatórios", shortcut: "F4", icon: BarChart3 },
  { id: "settings", label: "Backup/PIN", shortcut: "F5", icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  lowStockCount,
  cashOpen,
  pinEnabled,
  realtimeConnected,
  lanUrl,
  onCopyLan,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-24 shrink-0 flex-col items-center bg-slate-900 py-3 text-slate-200 shadow-lg select-none lg:w-28">
      {/* Brand mark */}
      <div className="mb-3 flex flex-col items-center gap-1 px-2 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-teal-500 text-white shadow-md shadow-sky-900/50">
          <Beer className="h-6 w-6" />
        </div>
        <span className="text-[11px] font-bold tracking-tight text-white">
          BalcãoFácil
        </span>
        <span
          title={
            realtimeConnected
              ? "Sincronização em tempo real conectada"
              : "Reconectando ao servidor local"
          }
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
            realtimeConnected
              ? "bg-emerald-950/80 text-emerald-400"
              : "bg-slate-800 text-amber-400"
          }`}
        >
          <Radio className="h-2.5 w-2.5" />
          {realtimeConnected ? "Ao Vivo" : "Offline"}
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex w-full flex-1 flex-col gap-1 px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`group relative flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-center transition-all cursor-pointer ${
                isActive
                  ? "bg-sky-600 text-white shadow-md shadow-sky-950/60"
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-semibold leading-tight">
                {item.label}
              </span>
              <span
                className={`text-[9px] font-mono ${
                  isActive ? "text-sky-100" : "text-slate-500"
                }`}
              >
                {item.shortcut}
              </span>

              {item.id === "products" && lowStockCount > 0 && (
                <span
                  title={`${lowStockCount} item(ns) com estoque baixo`}
                  className="absolute top-1.5 right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow"
                >
                  {lowStockCount}
                </span>
              )}

              {item.id === "cash" && (
                <span
                  title={cashOpen ? "Caixa aberto" : "Caixa fechado"}
                  className={`absolute top-2 right-2 h-2.5 w-2.5 rounded-full ring-2 ring-slate-900 ${
                    cashOpen ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
              )}

              {item.id === "settings" && pinEnabled && (
                <span
                  title="PIN de gerente ativo"
                  className="absolute top-1.5 right-1.5 text-emerald-400"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* LAN access pill */}
      {lanUrl && (
        <button
          type="button"
          onClick={onCopyLan}
          title={`Clique para copiar link da rede local: ${lanUrl}`}
          className="mt-2 mx-2 flex flex-col items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-800/80 px-2 py-2 text-center text-[10px] text-slate-300 transition hover:border-sky-500 hover:text-white cursor-pointer"
        >
          <Wifi className="h-4 w-4 text-emerald-400" />
          <span className="font-medium leading-tight">Rede Local</span>
          <span className="max-w-[84px] truncate font-mono text-[9px] text-slate-400">
            {lanUrl.replace("http://", "")}
          </span>
        </button>
      )}
    </aside>
  );
}
