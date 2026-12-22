import { useEffect, useRef, useState } from "react";
import { Delete, ShieldCheck, X } from "lucide-react";

interface PinModalProps {
  open: boolean;
  title: string;
  description?: string;
  errorMessage?: string | null;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: (pin: string) => void;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function PinModal({
  open,
  title,
  description,
  errorMessage,
  loading,
  onCancel,
  onConfirm,
}: PinModalProps) {
  const [pin, setPin] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPin("");
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!pin.trim() || loading) return;
    onConfirm(pin.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">{title}</h2>
              {description && (
                <p className="text-[11px] text-slate-500">{description}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5">
          <input
            ref={inputRef}
            type="password"
            inputMode="numeric"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            placeholder="Digite o PIN de gerente"
            className="mb-3 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.4em] text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none"
          />

          {errorMessage && (
            <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-center text-xs font-bold text-rose-700">
              {errorMessage}
            </p>
          )}

          {/* Touch-friendly keypad */}
          <div className="mb-4 grid grid-cols-3 gap-2">
            {KEYS.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => setPin((curr) => (curr + digit).slice(0, 8))}
                className="rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-base font-extrabold text-slate-800 hover:bg-slate-100 active:scale-95 cursor-pointer"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin("")}
              className="rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-500 hover:bg-slate-50 cursor-pointer"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={() => setPin((curr) => (curr + "0").slice(0, 8))}
              className="rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-base font-extrabold text-slate-800 hover:bg-slate-100 active:scale-95 cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setPin((curr) => curr.slice(0, -1))}
              className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-2.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Apagar dígito"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!pin.trim() || loading}
              className="flex-1 rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              {loading ? "Validando..." : "Autorizar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
