"use client";
import { MAX_INPUT } from "@/lib/config";
import { suggestProfile } from "@/lib/domain/profile";
import type { Profile } from "@/lib/domain/types";
import { EXAMPLE } from "@/lib/examples";
import { DICT, type Key } from "@/lib/i18n";
import { useT } from "./ui";

export interface FormState {
  text: string;
  profile: Profile;
  profileEdited: boolean;
  consent: boolean;
}

export function Home({ form, setForm, busy, error, configured, onAnalyze, onManual }: {
  form: FormState;
  setForm: (f: FormState) => void;
  busy: boolean;
  error: string | null;
  configured: boolean;
  onAnalyze: () => void;
  onManual: () => void;
}) {
  const { lang, t } = useT();
  const over = form.text.length > MAX_INPUT;
  const inlineError = error === "input_empty" || error === "input_too_long" || error === "consent_required";
  const apiError = !!error && !inlineError;

  const message = (code: string) => {
    const key = `err_${code}` as Key;
    return key in DICT[lang] ? t(key) : t("err_internal");
  };

  const changeText = (text: string) => setForm({
    ...form,
    text,
    profile: form.profileEdited ? form.profile : suggestProfile(text),
  });

  return (
    <main className="page is-active">
      <section className="hero">
        <div>
          <div className="eyebrow d1">{t("heroEyebrow")}</div>
          <h1 className="d2">{t("heroTitleA")}<em>{t("heroTitleB")}</em></h1>
          <p className="lede d3">{t("heroLede")}</p>
          <div className="steps d4">
            <div className="step"><span className="step-num">01</span><span className="step-name">{t("step1")}</span></div>
            <div className="step"><span className="step-num">02</span><span className="step-name">{t("step2")}</span></div>
            <div className="step"><span className="step-num">03</span><span className="step-name">{t("step3")}</span></div>
          </div>
        </div>
        <aside className="preview d3" aria-hidden="true">
          <div className="preview-h"><span>{t("prevFound")}</span><span>{t("prevLive")}</span></div>
          <div className="pv-row pv-confirmed"><div className="pv-bar" /><div><span className="pv-k">{t("confirmed")}</span><span>{t("prev1")}</span></div></div>
          <div className="pv-row pv-unclear"><div className="pv-bar" /><div><span className="pv-k">{t("unclear")}</span><span>"modern" · "simple" · "ASAP"</span></div></div>
          <div className="pv-row pv-missing"><div className="pv-bar" /><div><span className="pv-k">{t("missing")}</span><span>{t("prev3")}</span></div></div>
        </aside>
      </section>

      <form className={`composer d5${inlineError && !form.text.trim() ? " is-error" : ""}`} noValidate onSubmit={(e) => { e.preventDefault(); onAnalyze(); }}>
        <div className="composer-main">
          <div className="composer-label">
            <label className="field-label" htmlFor="msg">{t("compLabel")}</label>
            <span className="count" id="msg-count">{form.text.length} {t("compChars")}</span>
          </div>
          <textarea
            className="msg-area"
            id="msg"
            value={form.text}
            placeholder={t("compPlaceholder")}
            aria-invalid={over || error === "input_empty" || error === "input_too_long"}
            aria-describedby="msg-count msg-error"
            onChange={(e) => changeText(e.target.value)}
          />
          {error === "input_empty" && <div className="err-msg" id="msg-error" role="alert"><ErrorIcon /><span>{t("compError")}</span></div>}
          {error === "input_too_long" && <div className="err-msg" id="msg-error" role="alert"><ErrorIcon /><span>{t("compTooLong")}</span></div>}
          <div className="composer-tools">
            <button type="button" className="btn-ghost" onClick={() => {
              const sample = EXAMPLE[lang];
              setForm({ ...form, text: sample.text, profile: sample.profile, profileEdited: false });
            }}>{t("compExample")}</button>
          </div>
        </div>

        <aside className="composer-side">
          <div className="type-row">
            <span className="field-label">{t("typeLabel")}</span>
            <div className="pills" role="radiogroup" aria-label={t("typeLabel")}>
              {([["web", "typeWeb"], ["uiux", "typeUiux"], ["general", "typeGeneral"]] as [Profile, Key][]).map(([value, key]) => (
                <div className="pill" key={value}>
                  <input type="radio" name="ptype" id={`ptype-${value}`} checked={form.profile === value}
                    onChange={() => setForm({ ...form, profile: value, profileEdited: true })} />
                  <label htmlFor={`ptype-${value}`}>{t(key)}</label>
                </div>
              ))}
            </div>
            <p className="hint">{t("typeHint")}</p>
          </div>

          <div className="privacy">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#1F4D3B" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
            <div>
              <p>{t("privacyText")}</p>
              <label className="consent">
                <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} />
                <span>{t("consent")}</span>
              </label>
              {error === "consent_required" && <p className="consent-error" role="alert">{t("consentError")}</p>}
            </div>
          </div>

          <div className="cta-row">
            <button type="submit" className="btn-primary" disabled={busy}>
              <span>{busy ? t("overlayTitle") : t("ctaAnalyse")}</span> <span className="arr">→</span>
            </button>
            <span className="cta-note">{t("ctaNote")}</span>
          </div>
        </aside>

        {!configured && (
          <div className="notice composer-feedback" role="status">
            <p>{t("err_config_missing")}</p>
            <button type="button" className="btn-ghost" onClick={onManual}>{t("manual")}</button>
          </div>
        )}

        {apiError && (
          <div className="error-panel composer-feedback" role="alert">
            <p className="error-title">{message(error)}</p>
            <p className="error-kept">{t("inputKept")}</p>
            <div className="error-actions">
              <button type="button" className="btn-ghost" onClick={onAnalyze}>{t("retry")}</button>
              <button type="button" className="btn-ghost" onClick={onManual}>{t("manual")}</button>
            </div>
          </div>
        )}
      </form>
    </main>
  );
}

function ErrorIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5M12 16.5v.01" /></svg>;
}
