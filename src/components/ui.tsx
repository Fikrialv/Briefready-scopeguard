"use client";
import { AlertTriangle, Check, CheckCircle2, CircleDashed, Copy, HelpCircle, Info, MinusCircle, PencilLine, XCircle } from "lucide-react";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { DICT, type Key } from "@/lib/i18n";
import type { FieldStatus, Lang } from "@/lib/domain/types";

export const LangContext = createContext<Lang>("en");
export function useT() {
  const lang = useContext(LangContext);
  return { lang, t: (k: Key) => DICT[lang][k] };
}

const STATUS = {
  confirmed: [CheckCircle2, "border-green-700/30 bg-green-50 text-green-800"],
  unclear: [HelpCircle, "border-amber-700/30 bg-amber-50 text-amber-900"],
  missing: [XCircle, "border-red-700/30 bg-red-50 text-red-800"],
  clarified: [PencilLine, "border-blue-700/30 bg-blue-50 text-blue-800"],
  manual: [PencilLine, "border-blue-700/30 bg-blue-50 text-blue-800"],
  na: [MinusCircle, "border-line bg-canvas text-muted"],
  unreviewed: [CircleDashed, "border-line bg-canvas text-muted"],
} as const;

/** Status is always icon + text, never colour alone. */
export function StatusBadge({ status }: { status: FieldStatus | "manual" }) {
  const { t } = useT();
  const [Icon, cls] = STATUS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${cls}`}>
      <Icon aria-hidden className="size-3.5" />
      {t(status === "manual" ? "addedByYou" : status)}
    </span>
  );
}

export function Notice({ tone = "info", children, role }: { tone?: "info" | "warn" | "error"; children: React.ReactNode; role?: "alert" | "status" }) {
  const cls = { info: "border-blue-700/30 bg-blue-50", warn: "border-amber-700/30 bg-amber-50", error: "border-red-700/30 bg-red-50" }[tone];
  const Icon = tone === "info" ? Info : AlertTriangle;
  return (
    <div role={role} className={`flex gap-3 rounded-lg border p-3 text-sm ${cls}`}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Copies the latest text at click time; falls back to selectable text if the clipboard is denied. */
export function CopyButton({ text, label, disabled, quiet, primary }: { text: () => string; label: string; disabled?: boolean; quiet?: boolean; primary?: boolean }) {
  const { t } = useT();
  const [state, setState] = useState<"idle" | "copied" | { failed: string }>("idle");
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const failed = typeof state === "object" ? state.failed : null;

  useEffect(() => { if (failed !== null) { area.current?.focus(); area.current?.select(); } }, [failed]);
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    const value = text();
    try { await navigator.clipboard.writeText(value); setState("copied"); }
    catch { setState({ failed: value }); }
  }

  return (
    <>
      <button type="button" className={`btn ${quiet ? "btn-quiet" : ""} ${primary ? "btn-primary" : ""}`} onClick={copy} disabled={disabled}>
        {state === "copied" ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
        <span aria-live="polite">{state === "copied" ? t("copied") : label}</span>
      </button>
      {failed !== null && (
        <div role="alert" className="basis-full space-y-2 rounded-lg border border-amber-700/30 bg-amber-50 p-3">
          <label htmlFor={id} className="block text-sm">{t("copyFailed")}</label>
          <textarea id={id} ref={area} readOnly value={failed} rows={6} className="input font-mono text-xs" />
          <button type="button" className="btn" onClick={() => setState("idle")}>{t("close")}</button>
        </div>
      )}
    </>
  );
}

export function ReviewGate({ reviewed, onChange }: { reviewed: boolean; onChange: (v: boolean) => void }) {
  const { t } = useT();
  return (
    <label className="flex items-start gap-3 rounded-lg border border-line bg-brand-soft p-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 accent-brand" checked={reviewed} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block font-semibold">{t("reviewGate")}</span>
        {!reviewed && <span className="text-muted">{t("gateHint")}</span>}
      </span>
    </label>
  );
}
