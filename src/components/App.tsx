"use client";
import { ClipboardList, FileText, Gauge, History, ListChecks, Menu, MessageCircleQuestion, Plus, Settings, ShieldCheck, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_INPUT } from "@/lib/config";
import { manualAnalysis } from "@/lib/domain/classify";
import type { Analysis, Finding, Lang, ReviewInput, Span } from "@/lib/domain/types";
import type { Key } from "@/lib/i18n";
import { BriefView } from "./BriefView";
import { ChecklistView } from "./ChecklistView";
import { ClarifyView } from "./ClarifyView";
import { InsightsView } from "./InsightsView";
import { RequestForm, type FormState } from "./RequestForm";
import { ReviewView } from "./ReviewView";
import { derive, newSession, type Session } from "./session";
import { SourcePanel } from "./SourcePanel";
import { LangContext, Notice, useT } from "./ui";

type View = "new" | "review" | "insights" | "clarify" | "brief" | "checklist" | "history" | "settings";
const WORKSPACE: [View, Key, LucideIcon][] = [
  ["review", "navReview", ShieldCheck], ["insights", "navInsights", Gauge], ["clarify", "navClarify", MessageCircleQuestion],
  ["brief", "navBrief", FileText], ["checklist", "navChecklist", ListChecks],
];
const MAX_HISTORY = 5;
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
  const [view, setView] = useState<View>("new");
  const [menu, setMenu] = useState(false);
  const [form, setForm] = useState<FormState>({ text: "", profile: "web", consent: false });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSpan, setActiveSpan] = useState<Span | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const run = useRef<{ seq: number; controller?: AbortController }>({ seq: 0 });
  const main = useRef<HTMLElement>(null);

  useEffect(() => { fetch("/api/config").then((r) => r.json()).then(setConfig).catch(() => {}); }, []);
  useEffect(() => {
    if (!sessions.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sessions.length]);

  const session = sessions.find((s) => s.analysis.requestId === activeId) ?? null;
  const d = useMemo(() => (session ? derive(session, lang) : null), [session, lang]);
  const stale = !!session && (form.text !== session.analysis.sourceText || form.profile !== session.analysis.profile);

  function go(next: View) { setView(next); setMenu(false); window.scrollTo({ top: 0 }); requestAnimationFrame(() => main.current?.focus({ preventScroll: true })); }

  function accept(analysis: Analysis) {
    setSessions((all) => [newSession(analysis), ...all].slice(0, MAX_HISTORY));
    setActiveId(analysis.requestId);
    setActiveSpan(null);
    setError(null);
    go("review");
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

  const update = (fn: (s: Session) => Session) => setSessions((all) => all.map((s) => (s.analysis.requestId === activeId ? fn(s) : s)));
  // Any change to the review regenerates outputs, so the human check has to be repeated.
  const mutate = (fn: (r: ReviewInput) => ReviewInput) => update((s) => ({ ...s, review: fn(s.review), reviewed: false }));
  const addFinding = (f: Omit<Finding, "id">) =>
    mutate((r) => ({ ...r, manualFindings: [...r.manualFindings, { ...f, id: `M${r.manualFindings.length + 1}` }] }));

  const item = (key: View, label: Key, Icon: LucideIcon, disabled = false) => (
    <li key={key}>
      <button type="button" disabled={disabled} aria-current={view === key ? "page" : undefined} onClick={() => go(key)}
        className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold disabled:opacity-40 ${view === key ? "bg-brand-soft text-brand" : "hover:bg-canvas"}`}>
        <Icon aria-hidden className="size-4" />{t(label)}
      </button>
    </li>
  );

  const workspace = WORKSPACE.some(([v]) => v === view);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">{t("skip")}</a>
      <div className="border-b border-line bg-white lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2 p-4">
          <div>
            <p className="flex items-center gap-2 font-extrabold tracking-tight"><ClipboardList aria-hidden className="size-5 text-brand" />BriefReady</p>
            <p className="text-xs text-muted">ScopeGuard · {t("appTagline")}</p>
          </div>
          <button type="button" className="btn lg:hidden" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>
            {menu ? <X aria-hidden className="size-4" /> : <Menu aria-hidden className="size-4" />}{t("menu")}
          </button>
        </div>
        <nav id="nav" aria-label={t("menu")} className={`${menu ? "block" : "hidden"} px-3 pb-4 lg:block`}>
          <ul className="space-y-1">{item("new", "navNew", Plus)}</ul>
          <p className="mt-4 mb-1 px-3 text-xs font-bold tracking-wider text-muted uppercase">{t("navWorkspace")}</p>
          <ul className="space-y-1">{WORKSPACE.map(([v, k, I]) => item(v, k, I, !session))}</ul>
          <ul className="mt-4 space-y-1 border-t border-line pt-3">{item("history", "navHistory", History)}{item("settings", "navSettings", Settings)}</ul>
          <div className="mt-3 px-3">
            <label htmlFor="lang" className="label">{t("language")}</label>
            <select id="lang" className="input" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="en">English</option>
              <option value="id">Bahasa Indonesia</option>
            </select>
          </div>
        </nav>
      </div>

      <main id="content" ref={main} tabIndex={-1} className="min-w-0 p-4 outline-none sm:p-6 lg:p-8">
        {view === "new" && <RequestForm form={form} setForm={(f) => { setForm(f); setError(null); }} busy={busy} error={error} configured={config?.configured !== false} onAnalyze={analyze} onCancel={cancel} onManual={manual} />}

        {workspace && session && d && (
          <div className="mx-auto max-w-7xl space-y-4">
            <h1 className="sr-only">{t("navWorkspace")}</h1>
            {stale && <Notice tone="warn" role="status">{t("stale")}</Notice>}
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto">
                <SourcePanel key={session.analysis.requestId} analysis={session.analysis} active={activeSpan} onAdd={addFinding}
                  spans={[...d.findings.map((f) => f.evidence), ...session.analysis.vagueTerms.filter((v) => !session.review.dismissed[v.id]).map((v) => v.evidence)]} />
              </div>
              <div className="min-w-0">
                {view === "review" && <ReviewView session={session} d={d} mutate={mutate} onShow={(s) => setActiveSpan({ ...s })} />}
                {view === "insights" && <InsightsView d={d} />}
                {view === "clarify" && <ClarifyView key={activeId} session={session} d={d} mutate={mutate} update={update} />}
                {view === "brief" && <BriefView session={session} d={d} update={update} />}
                {view === "checklist" && <ChecklistView key={activeId} session={session} d={d} update={update} />}
              </div>
            </div>
          </div>
        )}

        {view === "history" && (
          <div className="mx-auto max-w-3xl space-y-3">
            <h1 className="text-xl font-extrabold">{t("historyTitle")}</h1>
            <p className="hint">{t("historyNote")}</p>
            {!sessions.length && <p className="card">{t("historyEmpty")}</p>}
            <ul className="space-y-2">
              {sessions.map((s) => (
                <li key={s.analysis.requestId} className="card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{s.analysis.sourceText}</p>
                    <p className="hint">{t(s.analysis.profile)} · {new Date(s.at).toLocaleTimeString(lang)}</p>
                  </div>
                  <button type="button" className="btn" onClick={() => {
                    setActiveId(s.analysis.requestId); setActiveSpan(null);
                    setForm((f) => ({ ...f, text: s.analysis.sourceText, profile: s.analysis.profile })); go("review");
                  }}>{t("open")}</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {view === "settings" && (
          <div className="mx-auto max-w-3xl space-y-3">
            <h1 className="text-xl font-extrabold">{t("settingsTitle")}</h1>
            <dl className="card grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="font-semibold">{t("model")}</dt><dd>{config?.model ?? "—"}</dd>
              <dt className="font-semibold">{t("verification")}</dt><dd>{config ? t(config.verify ? "on" : "off") : "—"}</dd>
            </dl>
            <Notice><p className="font-semibold">{t("privacyTitle")}</p><p>{t("privacyBody")}</p></Notice>
            <button type="button" className="btn" onClick={() => { cancel(); setSessions([]); setActiveId(null); setForm({ text: "", profile: "web", consent: false }); setError(null); go("new"); }}>{t("clearSession")}</button>
          </div>
        )}

        <footer className="mx-auto mt-10 max-w-7xl text-xs text-muted">{t("disclaimer")}</footer>
      </main>
    </div>
  );
}
