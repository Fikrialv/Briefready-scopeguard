"use client";
import { ClipboardList, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_INPUT } from "@/lib/config";
import { manualAnalysis } from "@/lib/domain/classify";
import type { Analysis, Finding, Lang, ReviewInput, Span } from "@/lib/domain/types";
import { BriefView } from "./BriefView";
import { ChecklistView } from "./ChecklistView";
import { ClarifyView } from "./ClarifyView";
import { RequestForm, type FormState } from "./RequestForm";
import { ReviewView } from "./ReviewView";
import { derive, newSession, type Session } from "./session";
import { SourcePanel } from "./SourcePanel";
import { LangContext, Notice, ReviewGate, useT } from "./ui";

type Page = "home" | "results";
interface Config { configured: boolean; model: string; verify: boolean; }

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    try { const saved = localStorage.getItem("sg-lang"); if (saved === "id" || saved === "en") setLang(saved); } catch {}
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const choose = (l: Lang) => { setLang(l); try { localStorage.setItem("sg-lang", l); } catch {} };
  return <LangContext.Provider value={lang}><Shell setLang={choose} /></LangContext.Provider>;
}

function Shell({ setLang }: { setLang: (l: Lang) => void }) {
  const { t, lang } = useT();
  const [page, setPage] = useState<Page>("home");
  const [form, setForm] = useState<FormState>({ text: "", profile: "web", profileEdited: false, consent: false });
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSpan, setActiveSpan] = useState<Span | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const run = useRef<{ seq: number; controller?: AbortController }>({ seq: 0 });
  const main = useRef<HTMLElement>(null);

  useEffect(() => { fetch("/api/config").then((r) => r.json()).then(setConfig).catch(() => {}); }, []);
  useEffect(() => {
    if (!session) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [session]);

  const d = useMemo(() => (session ? derive(session, lang) : null), [session, lang]);
  const stale = !!session && (form.text !== session.analysis.sourceText || form.profile !== session.analysis.profile);

  function go(next: Page) {
    setPage(next);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
  }

  function accept(analysis: Analysis) {
    setSession(newSession(analysis));
    setActiveSpan(null);
    setError(null);
    go("results");
  }

  function cancel() { run.current.seq++; run.current.controller?.abort(); setBusy(false); }

  async function analyze() {
    // Validate before anything leaves the browser; the server validates again.
    if (!form.text.trim()) return setError("input_empty");
    if (form.text.length > MAX_INPUT) return setError("input_too_long");
    if (!form.consent) return setError("consent_required");
    cancel();
    const seq = run.current.seq;
    const controller = new AbortController();
    run.current.controller = controller;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ text: form.text, profile: form.profile, language: lang, consent: true }),
      });
      const body = await res.json().catch(() => null);
      if (seq !== run.current.seq) return; // a newer request, or a cancel, superseded this one
      if (!res.ok || !body?.analysis) setError(body?.error ?? "internal");
      else accept(body.analysis);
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
    accept(manualAnalysis(crypto.randomUUID(), form.text, form.profile, lang));
  }

  const update = (fn: (s: Session) => Session) => setSession((s) => (s ? fn(s) : s));
  // Any change to the review regenerates outputs, so the human check has to be repeated.
  const mutate = (fn: (r: ReviewInput) => ReviewInput) => update((s) => ({ ...s, review: fn(s.review), reviewed: false }));
  const addFinding = (f: Omit<Finding, "id">) =>
    mutate((r) => ({ ...r, manualFindings: [...r.manualFindings, { ...f, id: `M${r.manualFindings.length + 1}` }] }));

  return (
    <div className="min-h-screen">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">{t("skip")}</a>

      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <ClipboardList aria-hidden className="size-5 text-brand" />
            <div>
              <span className="font-extrabold tracking-tight">BriefReady</span>
              <span className="text-sm text-muted"> · ScopeGuard — {t("appTagline")}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {page === "results" && (
              <button type="button" className="btn" onClick={() => go("home")}>
                <Plus aria-hidden className="size-4" />{t("newAnalysis")}
              </button>
            )}
            {page === "home" && session && (
              <button type="button" className="btn" onClick={() => go("results")}>{t("previousResult")}</button>
            )}
            <label htmlFor="lang" className="sr-only">{t("language")}</label>
            <select id="lang" aria-label={t("language")} className="input !w-auto" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="en">English</option>
              <option value="id">Bahasa Indonesia</option>
            </select>
          </div>
        </div>
      </header>

      <main id="content" ref={main} tabIndex={-1} className="min-w-0 px-4 py-6 outline-none sm:px-6 lg:px-8">
        {page === "home" && (
          <RequestForm
            form={form}
            setForm={(f) => { setForm(f); setError(null); }}
            busy={busy}
            error={error}
            configured={config?.configured !== false}
            onAnalyze={analyze}
            onCancel={cancel}
            onManual={manual}
          />
        )}

        {page === "results" && session && d && (
          <div className="mx-auto max-w-7xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{t("navWorkspace")}</h1>
                <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-semibold text-muted">
                  {t(session.analysis.profile)}
                </span>
              </div>
              <nav aria-label={t("navWorkspace")} className="flex flex-wrap gap-2 text-xs font-semibold">
                <a href="#what-we-found-section" className="rounded-md border border-line bg-white px-2.5 py-1 hover:bg-canvas">{t("navReview")}</a>
                <a href="#questions-section" className="rounded-md border border-line bg-white px-2.5 py-1 hover:bg-canvas">{t("navClarify")}</a>
                <a href="#brief-section" className="rounded-md border border-line bg-white px-2.5 py-1 hover:bg-canvas">{t("navBrief")}</a>
              </nav>
            </div>

            {stale && <Notice tone="warn" role="status">{t("stale")}</Notice>}

            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto">
                <SourcePanel
                  key={session.analysis.requestId}
                  analysis={session.analysis}
                  active={activeSpan}
                  onAdd={addFinding}
                  spans={[
                    ...d.findings.map((f) => f.evidence),
                    ...session.analysis.vagueTerms.filter((v) => !session.review.dismissed[v.id]).map((v) => v.evidence),
                  ]}
                />
              </div>
              <div className="min-w-0 space-y-6">
                <ReviewView session={session} d={d} mutate={mutate} onShow={(s) => setActiveSpan({ ...s })} />
                <ReviewGate reviewed={session.reviewed} onChange={(reviewed) => update((s) => ({ ...s, reviewed }))} />
                <ClarifyView key={`clarify-${session.analysis.requestId}`} session={session} d={d} mutate={mutate} update={update} />
                <BriefView session={session} d={d} update={update} />
                <ChecklistView key={`checklist-${session.analysis.requestId}`} session={session} d={d} update={update} />
              </div>
            </div>
          </div>
        )}

        <footer className="mx-auto mt-10 flex max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-muted">
          <p>{t("disclaimer")}</p>
          {config && (
            <p>{t("model")}: {config.model} · {t("verification")}: {t(config.verify ? "on" : "off")}</p>
          )}
        </footer>
      </main>
    </div>
  );
}
