"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MAX_INPUT } from "@/lib/config";
import { manualAnalysis } from "@/lib/domain/classify";
import type { Analysis, Lang } from "@/lib/domain/types";
import type { Key } from "@/lib/i18n";
import { Home, type FormState } from "./Home";
import { Results } from "./Results";
import { derive, newSession, type Session } from "./session";
import { LangContext, useT } from "./ui";

type Page = "home" | "results";
interface Config { configured: boolean; model: string; verify: boolean; }

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("br-lang");
      if (saved === "id" || saved === "en") setLang(saved);
    } catch {}
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const choose = (l: Lang) => {
    setLang(l);
    try { localStorage.setItem("br-lang", l); } catch {}
  };
  return <LangContext.Provider value={lang}><Shell setLang={choose} /></LangContext.Provider>;
}

function Shell({ setLang }: { setLang: (l: Lang) => void }) {
  const { t, lang } = useT();
  const [page, setPage] = useState<Page>("home");
  const [form, setForm] = useState<FormState>({ text: "", profile: "web", profileEdited: false, consent: false });
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [toast, setToast] = useState("");
  const run = useRef<{ seq: number; controller?: AbortController }>({ seq: 0 });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { fetch("/api/config").then((r) => r.json()).then(setConfig).catch(() => {}); }, []);
  useEffect(() => {
    if (!session) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [session]);

  const d = useMemo(() => (session ? derive(session, lang) : null), [session, lang]);

  const notify = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }, []);

  function go(next: Page) {
    setPage(next);
    window.scrollTo({ top: 0 });
  }

  function accept(analysis: Analysis, durationMs: number | null) {
    setSession(newSession(analysis, durationMs));
    setError(null);
    go("results");
  }

  function cancel() {
    run.current.seq++;
    run.current.controller?.abort();
    setBusy(false);
  }

  async function analyze() {
    if (!form.text.trim()) return setError("input_empty");
    if (form.text.length > MAX_INPUT) return setError("input_too_long");
    if (!form.consent) return setError("consent_required");
    cancel();
    const seq = run.current.seq;
    const controller = new AbortController();
    run.current.controller = controller;
    setBusy(true);
    setError(null);
    const started = performance.now();
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ text: form.text, profile: form.profile, language: lang, consent: true }),
      });
      const body = await res.json().catch(() => null);
      if (seq !== run.current.seq) return;
      if (!res.ok || !body?.analysis) {
        setError(body?.error ?? (res.ok ? "invalid_response" : "internal"));
        return;
      }
      accept(body.analysis as Analysis, Math.round(performance.now() - started));
    } catch {
      if (seq === run.current.seq) setError("network");
    } finally {
      if (seq === run.current.seq) setBusy(false);
    }
  }

  function manual() {
    if (!form.text.trim()) return setError("input_empty");
    if (form.text.length > MAX_INPUT) return setError("input_too_long");
    cancel();
    accept(manualAnalysis(crypto.randomUUID(), form.text, form.profile, lang), null);
  }

  const update = (fn: (s: Session) => Session) => setSession((s) => (s ? fn(s) : s));

  return (
    <>
      <a href="#content" className="sr-only">{t("skip")}</a>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">BriefReady <em>ScopeGuard</em></div>
        </div>
        <div className="top-right">
          <span className="tagline-text"><i className="dot" />{t("topTagline")}</span>
          <span className="tagline-text">{t("topNoLogin")}</span>
          <div className="lang-toggle" role="group" aria-label={t("language")}>
            <button type="button" className={`lang-btn${lang === "en" ? " active" : ""}`} onClick={() => setLang("en")} aria-pressed={lang === "en"}>EN</button>
            <button type="button" className={`lang-btn${lang === "id" ? " active" : ""}`} onClick={() => setLang("id")} aria-pressed={lang === "id"}>ID</button>
          </div>
        </div>
      </header>

      <div id="content">
        {page === "home" && (
          <Home
            form={form}
            setForm={(f) => { setForm(f); setError(null); }}
            busy={busy}
            error={error}
            configured={config?.configured !== false}
            onAnalyze={analyze}
            onManual={manual}
          />
        )}

        {page === "results" && session && d && (
          <Results session={session} d={d} onNew={() => go("home")} notify={notify} update={update} />
        )}
      </div>

      {busy && <Overlay />}
      <div className={`toast${toast ? " show" : ""}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
}

function Overlay() {
  const { t } = useT();
  const [stage, setStage] = useState(0);
  const keys: Key[] = ["overlayStage1", "overlayStage2", "overlayStage3", "overlayStage4"];
  useEffect(() => {
    const timer = setInterval(() => setStage((s) => (s + 1) % keys.length), 550);
    return () => clearInterval(timer);
  }, [keys.length]);
  return (
    <div className="overlay show" role="status" aria-live="polite">
      <div className="ov-title">{t("overlayTitle")}</div>
      <div className="ov-status">{t(keys[stage])}</div>
      <div className="ov-bar"><i /></div>
    </div>
  );
}
