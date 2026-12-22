import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  Radio,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  ShieldOff,
  Upload,
  Wifi,
} from "lucide-react";
import type {
  AppSettings,
  BackupFileInfo,
  SystemInfo,
  UpdateSettingsInput,
} from "../../shared/types";
import { formatBytes, formatDateTime } from "../lib/format";

interface SettingsViewProps {
  settings: AppSettings | null;
  backups: BackupFileInfo[];
  systemInfo: SystemInfo | null;
  realtimeConnected: boolean;
  onUpdateSettings: (input: UpdateSettingsInput) => Promise<void>;
  onCreateBackupNow: () => Promise<void>;
  onRestoreBackup: (payload: {
    filename?: string;
    base64?: string;
  }) => Promise<void>;
  onCopyLan: () => void;
}

export function SettingsView({
  settings,
  backups,
  systemInfo,
  realtimeConnected,
  onUpdateSettings,
  onCreateBackupNow,
  onRestoreBackup,
  onCopyLan,
}: SettingsViewProps) {
  const [backupDir, setBackupDir] = useState("");
  const [retention, setRetention] = useState("30");
  const [autoDaily, setAutoDaily] = useState(true);
  const [onCloseCash, setOnCloseCash] = useState(true);

  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [reqCancel, setReqCancel] = useState(true);
  const [reqStock, setReqStock] = useState(true);
  const [reqProduct, setReqProduct] = useState(true);
  const [reqCashClose, setReqCashClose] = useState(true);

  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!settings) return;
    setBackupDir(settings.backup_dir);
    setRetention(String(settings.backup_retention));
    setAutoDaily(settings.auto_backup_daily);
    setOnCloseCash(settings.backup_on_close_cash);
    setReqCancel(settings.require_pin_cancel_sale);
    setReqStock(settings.require_pin_stock_adjust);
    setReqProduct(settings.require_pin_product_edit);
    setReqCashClose(settings.require_pin_cash_close);
  }, [settings]);

  const handlePickFolder = async () => {
    const picker = window.balcaoDesktop?.pickBackupDir;
    if (!picker) return;
    const picked = await picker();
    if (picked) setBackupDir(picked);
  };

  const handleOpenFolder = async () => {
    if (!backupDir) return;
    await window.balcaoDesktop?.openFolder?.(backupDir);
  };

  const handleSaveBackupConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onUpdateSettings({
        backup_dir: backupDir,
        backup_retention: Number.parseInt(retention, 10) || 30,
        auto_backup_daily: autoDaily,
        backup_on_close_cash: onCloseCash,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePinConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);

    if (newPin.trim()) {
      if (!/^\d{4,8}$/.test(newPin.trim())) {
        setPinError("O PIN precisa ter entre 4 e 8 números.");
        return;
      }
      if (newPin.trim() !== confirmPin.trim()) {
        setPinError("Os dois campos de PIN não conferem.");
        return;
      }
    }

    setBusy(true);
    try {
      await onUpdateSettings({
        ...(newPin.trim() ? { new_manager_pin: newPin.trim() } : {}),
        require_pin_cancel_sale: reqCancel,
        require_pin_stock_adjust: reqStock,
        require_pin_product_edit: reqProduct,
        require_pin_cash_close: reqCashClose,
      });
      setNewPin("");
      setConfirmPin("");
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePin = async () => {
    if (
      !window.confirm(
        "Desativar o PIN de gerente? Todas as ações voltarão a ficar liberadas sem senha.",
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await onUpdateSettings({ new_manager_pin: null });
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (
      !window.confirm(
        `Restaurar o banco a partir de "${file.name}"?\n\nUm backup automático de segurança dos dados atuais será salvo antes da restauração.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = window.btoa(binary);
      await onRestoreBackup({ base64 });
    } finally {
      setBusy(false);
    }
  };

  const hasDesktopPicker = Boolean(window.balcaoDesktop?.pickBackupDir);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Configurações, Backup &amp; Segurança
          </h1>
          <p className="text-xs text-slate-500">
            Proteja seus dados com backup automático (inclusive para pasta do
            Google Drive/OneDrive) e PIN de gerente.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
              realtimeConnected
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {realtimeConnected
              ? `Tempo Real Ativo (${systemInfo?.connectedClients ?? 1} tela${(systemInfo?.connectedClients ?? 1) === 1 ? "" : "s"})`
              : "Reconectando..."}
          </span>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 p-6 lg:grid-cols-2">
        {/* SECTION 1: Backup & Restore */}
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Backup Automático &amp; Restauração
                </h2>
                <p className="text-[11px] text-slate-500">
                  {settings?.last_backup_at
                    ? `Último backup: ${formatDateTime(settings.last_backup_at)}`
                    : "Nenhum backup registrado ainda"}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onCreateBackupNow();
                } finally {
                  setBusy(false);
                }
              }}
              className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-sky-700 cursor-pointer"
            >
              <HardDrive className="h-3.5 w-3.5" />
              Fazer Backup Agora
            </button>
          </div>

          {/* Backup Settings Form */}
          <form onSubmit={(e) => void handleSaveBackupConfig(e)} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Pasta de destino dos backups (dica: aponte para sua pasta do
                Google Drive ou OneDrive)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={backupDir}
                  onChange={(e) => setBackupDir(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
                {hasDesktopPicker && (
                  <button
                    type="button"
                    onClick={() => void handlePickFolder()}
                    className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <FolderOpen className="h-4 w-4 text-sky-600" />
                    Escolher
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDaily}
                  onChange={(e) => setAutoDaily(e.target.checked)}
                  className="h-4 w-4 rounded text-sky-600"
                />
                Backup automático 1x por dia ao abrir
              </label>

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onCloseCash}
                  onChange={(e) => setOnCloseCash(e.target.checked)}
                  className="h-4 w-4 rounded text-sky-600"
                />
                Backup automático ao fechar o caixa
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-semibold">Manter últimos</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={retention}
                  onChange={(e) => setRetention(e.target.value)}
                  className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold text-slate-900"
                />
                <span className="font-semibold">backups</span>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Pasta / Regras
              </button>
            </div>
          </form>

          {/* Direct Download / Upload Restore */}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <a
              href="/api/backups/download"
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Baixar Cópia (.db)
            </a>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Restaurar Arquivo (.db)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".db,.sqlite,.sqlite3"
              className="hidden"
              onChange={(e) => void handleFileUpload(e)}
            />

            {hasDesktopPicker && (
              <button
                type="button"
                onClick={() => void handleOpenFolder()}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Abrir Pasta
              </button>
            )}
          </div>

          {/* Backups List */}
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase text-slate-400">
              Backups Salvos na Pasta ({backups.length})
            </h3>
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {backups.map((b) => (
                <div
                  key={b.filename}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-bold text-slate-800">
                      {b.filename}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(b.createdAt)} • {formatBytes(b.sizeBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        !window.confirm(
                          `Restaurar o backup "${b.filename}"?\n\nOs dados atuais serão salvos automaticamente em um backup de segurança antes de restaurar.`,
                        )
                      ) {
                        return;
                      }
                      setBusy(true);
                      try {
                        await onRestoreBackup({ filename: b.filename });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restaurar
                  </button>
                </div>
              ))}
              {backups.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-slate-400">
                  Clique em &ldquo;Fazer Backup Agora&rdquo; para criar a
                  primeira cópia de segurança.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 2: Manager PIN + LAN Info */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    settings?.has_manager_pin
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {settings?.has_manager_pin ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <Shield className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    PIN de Gerente (Proteção de Caixa)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {settings?.has_manager_pin
                      ? "Proteção ATIVA — vendas continuam em 1 clique; ações críticas pedem PIN."
                      : "Desativado — qualquer operador pode estornar ou editar estoque."}
                  </p>
                </div>
              </div>

              {settings?.has_manager_pin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisablePin()}
                  className="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  Desativar PIN
                </button>
              )}
            </div>

            <form onSubmit={(e) => void handleSavePinConfig(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {settings?.has_manager_pin
                      ? "Novo PIN (deixe vazio p/ manter)"
                      : "Criar PIN de Gerente (4–8 dígitos)"}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={newPin}
                    onChange={(e) =>
                      setNewPin(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="Ex: 1234"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Confirmar PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) =>
                      setConfirmPin(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="Repita o PIN"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              {pinError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {pinError}
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase text-slate-400">
                  Exigir PIN nestas operações:
                </p>
                {[
                  {
                    checked: reqCancel,
                    set: setReqCancel,
                    label: "Estornar / cancelar vendas já finalizadas",
                  },
                  {
                    checked: reqStock,
                    set: setReqStock,
                    label: "Registrar entrada, perda/quebra ou contagem de estoque",
                  },
                  {
                    checked: reqProduct,
                    set: setReqProduct,
                    label: "Cadastrar, editar preços ou excluir produtos",
                  },
                  {
                    checked: reqCashClose,
                    set: setReqCashClose,
                    label: "Fechar turno de caixa",
                  },
                ].map((item) => (
                  <label
                    key={item.label}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => item.set(e.target.checked)}
                      className="h-4 w-4 rounded text-sky-600"
                    />
                    {item.label}
                  </label>
                ))}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                Salvar Configurações de Segurança
              </button>
            </form>
          </section>

          {/* Network & Database Info */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <Wifi className="h-5 w-5 text-emerald-600" />
              <h2 className="text-sm font-extrabold text-slate-900">
                Acesso na Rede Local (Tempo Real)
              </h2>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-slate-500">
              Abra o endereço abaixo no navegador de outro computador, tablet ou
              celular conectado ao <strong>mesmo Wi-Fi</strong>. Todas as baixas
              de bebidas sincronizam automaticamente em tempo real.
            </p>
            <div className="space-y-2">
              {(systemInfo?.lanUrls ?? []).map((url) => (
                <div
                  key={url}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <span className="font-mono text-xs font-bold text-slate-800">
                    {url}
                  </span>
                  <button
                    type="button"
                    onClick={onCopyLan}
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Copiar
                  </button>
                </div>
              ))}
              {systemInfo?.dbPath && (
                <p className="pt-1 font-mono text-[10px] break-all text-slate-400">
                  Banco SQLite: {systemInfo.dbPath}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
