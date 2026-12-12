"use client";
import { Loader2, ScanSearch, Sparkles } from "lucide-react";
import { MAX_INPUT } from "@/lib/config";
import { suggestProfile } from "@/lib/domain/profile";
import type { Profile } from "@/lib/domain/types";
import { EXAMPLES } from "@/lib/examples";
import type { Key } from "@/lib/i18n";
import { Notice, useT } from "./ui";

export interface FormState {
  text: string;
  profile: Profile;
  profileEdited: boolean;
  consent: boolean;
}

export function RequestForm({ form, setForm, busy, error, configured, onAnalyze, onCancel, onManual }: {
  form: FormState;
  setForm: (f: FormState) => void;
  busy: boolean;
  error: string | null;
  configured: boolean;
  onAnalyze: () => void;
  onCancel: () => void;
  onManual: () => void;
}) {
  const { t } = useT();
  const over = form.text.length > MAX_INPUT;
  const inputError = error === "input_empty" || error === "input_too_long";

  const onTextChange = (text: string) => {
    setForm({
      ...form,
      text,
      profile: form.profileEdited ? form.profile : suggestProfile(text),
    });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="space-y-2">
        <h1 className="text-2xl font-extrabold tracking-tight text-balance sm:text-3xl">{t("heroTitle")}</h1>
        <p className="text-muted">{t("heroText")}</p>
      </header>

      {!configured && <Notice tone="warn">{t("notConfigured")}</Notice>}

      <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); onAnalyze(); }} noValidate>
        <div>
          <label htmlFor="request" className="label">{t("requestLabel")}</label>
          <textarea
            id="request"
            className="input min-h-48 text-base leading-relaxed"
            value={form.text}
            placeholder={t("requestPlaceholder")}
            aria-invalid={over || inputError}
            aria-describedby="count"
            onChange={(e) => onTextChange(e.target.value)}
          />
          <p id="count" className={`mt-1 text-right text-xs ${over ? "font-bold text-red-700" : "text-muted"}`}>
            {form.text.length.toLocaleString("en-US")} / {MAX_INPUT.toLocaleString("en-US")} {t("chars")}
          </p>
        </div>

        <fieldset className="rounded-lg border border-line bg-canvas/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="text-sm font-semibold">{t("profile")}</legend>
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Sparkles aria-hidden className="size-3.5 text-brand" />
              {form.profileEdited ? t("profileEdited") : t("profileSuggested")}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["web", "uiux", "general"] as Profile[]).map((p) => (
              <label
                key={p}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors ${
                  form.profile === p ? "border-brand bg-brand-soft text-brand" : "border-line bg-white hover:bg-canvas"
                }`}
              >
                <input
                  type="radio"
                  name="profile"
                  className="accent-brand"
                  checked={form.profile === p}
                  onChange={() => setForm({ ...form, profile: p, profileEdited: true })}
                />
                {t(p)}
              </label>
            ))}
          </div>
        </fieldset>

        <Notice>
          <p className="font-semibold">{t("privacyTitle")}</p>
          <p className="mt-1">{t("privacyBody")}</p>
          <label className="mt-2 flex items-start gap-2 font-semibold">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand"
              checked={form.consent}
              onChange={(e) => setForm({ ...form, consent: e.target.checked })}
            />
            {t("consent")}
          </label>
        </Notice>

        {error && (
          <Notice tone="error" role="alert">
            <p className="font-semibold">{t(`err_${error}` as Key) ?? t("err_internal")}</p>
            {!inputError && error !== "consent_required" && (
              <>
                <p>{t("inputKept")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="btn" onClick={onAnalyze}>{t("retry")}</button>
                  <button type="button" className="btn" onClick={onManual}>{t("manual")}</button>
                </div>
              </>
            )}
          </Notice>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <ScanSearch aria-hidden className="size-4" />}
            {t("analyze")}
          </button>
          {busy && <button type="button" className="btn" onClick={onCancel}>{t("cancel")}</button>}
          {!busy && !configured && <button type="button" className="btn" onClick={onManual}>{t("manual")}</button>}
          <p role="status" className="hint">{busy ? t("analyzing") : ""}</p>
        </div>
      </form>

      <section aria-labelledby="examples">
        <h2 id="examples" className="label">{t("examples")}</h2>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((x) => (
            <button
              key={x.label}
              type="button"
              className="btn"
              onClick={() => setForm({ ...form, text: x.text, profile: suggestProfile(x.text), profileEdited: false })}
            >
              {x.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
