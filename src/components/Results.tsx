"use client";
import { useState } from "react";
import { GROUP_LABELS } from "@/lib/domain/catalog";
import type { Risk } from "@/lib/domain/risk";
import type { FieldState } from "@/lib/domain/state";
import type {
  HighlightedSpan, Lang, Span, SpecBundle, StageStep, TechStackConfig, VagueTerm,
} from "@/lib/domain/types";
import type { ChecklistItem } from "@/lib/domain/outputs";
import { DICT, type Key } from "@/lib/i18n";
import type { Derived, Session } from "./session";
import { SpecWorkspace } from "./SpecWorkspace";
import { copyText, EditedBadge, useT } from "./ui";

type Notify = (message: string) => void;
type Update = (fn: (s: Session) => Session) => void;
type SelectSpan = (span: Span | null, label?: string) => void;

const STAGES: { n: StageStep; key: Key; descKey: Key }[] = [
  { n: 1, key: "stage1", descKey: "stage1Desc" },
  { n: 2, key: "stage2", descKey: "stage2Desc" },
  { n: 3, key: "stage3", descKey: "stage3Desc" },
];

export function Results({ session, d, onNew, notify, update }: {
  session: Session;
  d: Derived;
  onNew: () => void;
  notify: Notify;
  update: Update;
}) {
  const { lang, t } = useT();
  const { analysis } = session;
  const [step, setStep] = useState<StageStep>(1);
  const [highlight, setHighlight] = useState<HighlightedSpan | null>(null);
  const [bundle, setBundle] = useState<SpecBundle | null>(null);
  const [generating, setGenerating] = useState(false);
  const [specError, setSpecError] = useState(false);
  const profile = t(profileKey(analysis.profile));
  const seconds = session.durationMs === null ? null : (session.durationMs / 1000).toFixed(1).replace(".", lang === "id" ? "," : ".");
  const questionsText = () => d.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
  const briefText = () => buildBriefText(session, d, lang);

  const copy = async (text: string, ok: Key) => notify(t((await copyText(text)) ? ok : "toastCopyFail"));

  const selectSpan: SelectSpan = (span, label) => {
    if (!span) return;
    setHighlight((cur) => (cur && cur.start === span.start && cur.end === span.end
      ? null
      : { start: span.start, end: span.end, label }));
  };

  const isActive = (span: Span | null | undefined) =>
    !!span && !!highlight && highlight.start === span.start && highlight.end === span.end;

  async function generateSpec() {
    if (generating) return;
    setGenerating(true);
    setSpecError(false);
    try {
      const res = await fetch("/api/generate-spec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysis: session.analysis,
          review: session.review,
          techStack: session.techStack,
          language: lang,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.bundle) {
        setSpecError(true);
        return;
      }
      setBundle(body.bundle as SpecBundle);
      jump(3);
    } catch {
      setSpecError(true);
    } finally {
      setGenerating(false);
    }
  }

  /** The stepper navigates between in-page sections; it never hides content. */
  function jump(n: StageStep) {
    setStep(n);
    document.getElementById(`stage-panel-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main className="page is-active">
      <div className="res-top">
        <div>
          <h1 className="res-title">{t("resTitle")}</h1>
          <div className="res-meta">
            <span className={`chip ${seconds ? "chip--live" : ""}`}>{seconds ? t("resLatency").replace("{s}", seconds) : t("resManual")}</span>
            <span className="chip">{t("resRules")}</span>
            <span className="chip">{t("resProfile").replace("{p}", profile)}</span>
          </div>
        </div>
        <div className="res-actions">
          <button type="button" className="btn-ghost" onClick={() => copy(questionsText(), "toastCopiedQ")}>{t("resCopyQ")}</button>
          <button type="button" className="btn-ghost" onClick={() => copy(briefText(), "toastCopiedB")}>{t("resCopyB")}</button>
          <button type="button" className="btn-ghost" onClick={onNew}>{t("resNew")}</button>
        </div>
      </div>

      <nav className="stepper" aria-label={t("workflowSteps")}>
        {STAGES.map(({ n, key, descKey }) => (
          <button
            type="button"
            key={n}
            className={`step-tab${step === n ? " is-current" : ""}${step > n ? " is-done" : ""}`}
            aria-current={step === n ? "step" : undefined}
            data-testid={`stage-${n}`}
            onClick={() => jump(n)}
          >
            <span className="step-tab-name"><b>{n}.</b> {t(key)}</span>
            <span className="step-tab-desc">{t(descKey)}</span>
          </button>
        ))}
      </nav>

      <div className="res-grid">
        <SourcePanel analysis={analysis} selected={highlight} />
        <div>
          <div id="stage-panel-1" data-testid="stage-panel-1" className="stage-panel">
            {analysis.limitations.map((l) => <p key={l} className="notice">{t(`lim_${l}` as Key)}</p>)}
            <Readiness d={d} />
            <Risks d={d} lang={lang} onHighlight={selectSpan} isActive={isActive} />
            <Findings d={d} lang={lang} onHighlight={selectSpan} isActive={isActive} />
          </div>

          <div id="stage-panel-2" data-testid="stage-panel-2" className="stage-panel">
            <Questions session={session} d={d} update={update} />
            <Brief session={session} d={d} update={update} />
            <TechStackLock
              session={session}
              update={update}
              generating={generating}
              error={specError}
              hasBundle={!!bundle}
              onGenerate={generateSpec}
            />
          </div>

          <div id="stage-panel-3" data-testid="stage-panel-3" className="stage-panel">
            {specError && <p className="notice" role="alert">{t("specError")}</p>}
            <SpecWorkspace bundle={bundle} notify={notify} />
          </div>
        </div>
      </div>
    </main>
  );
}

function profileKey(profile: string): Key {
  return profile === "uiux" ? "typeUiux" : profile === "general" ? "typeGeneral" : "typeWeb";
}

function SectionHead({ number, title, note }: { number: string; title: string; note: string }) {
  return <div className="sec-head"><span className="sec-num">{number}</span><h2>{title}</h2><span className="sec-note">{note}</span></div>;
}

/** Split the unchanged source at highlight boundaries; concatenated segments equal the source. */
function segments(source: string, spans: Span[]) {
  const cuts = [...new Set([0, source.length, ...spans.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => ({ start, end: cuts[i + 1], text: source.slice(start, cuts[i + 1]) }));
}

function SourcePanel({ analysis, selected }: { analysis: Session["analysis"]; selected: HighlightedSpan | null }) {
  const { t } = useT();
  const vagueSpans = analysis.vagueTerms.map((v) => v.evidence);
  const evidenceSpans = analysis.findings.map((f) => f.evidence);
  const allSpans: Span[] = [
    ...vagueSpans,
    ...evidenceSpans,
    ...(selected ? [{ quote: analysis.sourceText.slice(selected.start, selected.end), start: selected.start, end: selected.end }] : []),
  ];
  const within = (p: { start: number; end: number }, s: Span) => p.start >= s.start && p.end <= s.end;
  const parts = segments(analysis.sourceText, allSpans);
  return (
    <aside className="source-panel">
      <div className="source-card">
        <div className="source-tag">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h7" /></svg>
          <span>{t("srcTag")}</span>
        </div>
        <p className="msg-quote" data-testid="source-text">
          {parts.map((p) => {
            const isVague = vagueSpans.some((s) => within(p, s));
            const isEvidence = evidenceSpans.some((s) => within(p, s));
            const isSelected = !!selected && p.start >= selected.start && p.end <= selected.end;
            const cls = [isVague ? "vague" : "", isEvidence && !isVague ? "evidence" : "", isSelected ? "selected" : ""].filter(Boolean).join(" ");
            if (!cls) return <span key={p.start}>{p.text}</span>;
            return (
              <mark
                key={p.start}
                className={cls}
                data-start={p.start}
                data-end={p.end}
                title={isSelected ? t("legendActive") : isVague ? t("whyVague") : t("legendEv")}
              >
                {p.text}
              </mark>
            );
          })}
        </p>
        <div className="legend">
          <div className="legend-item"><span className="sw sw--ev" />{t("legendEv")}</div>
          <div className="legend-item"><span className="sw sw--cl" />{t("legendCl")}</div>
          <div className="legend-item"><span className="sw sw--fe" />{t("legendFe")}</div>
          <div className="legend-item"><span className="sw sw--active" />{t("legendActive")}</div>
        </div>
        {selected && (
          <p className="source-selected-note" data-testid="source-highlighted">
            {t("sourceHighlighted")}{selected.label ? ` · ${selected.label}` : ""}
          </p>
        )}
        <p className="immutable">{t("srcImmutable")}</p>
      </div>
    </aside>
  );
}

function Readiness({ d }: { d: Derived }) {
  const { t, lang } = useT();
  const r = d.readiness;
  const counts = {
    confirmed: d.states.filter((s) => s.status === "confirmed").length,
    unclear: d.states.filter((s) => s.status === "unclear").length,
    missing: d.states.filter((s) => s.status === "missing" || s.status === "unreviewed").length,
    blockers: r.blockers.length,
  };
  const verdict = r.status === "blocked" ? "verdictBlocked" : r.status === "ready" ? "verdictReady" : r.status === "needs_clarification" ? "verdictNeeds" : "verdictNot";
  return (
    <section className="sec">
      <SectionHead number="01" title={t("secBefore")} note={t("secBeforeNote")} />
      <div className="readiness">
        <div className="score">
          <div className="score-num" data-testid="score">{r.score === null ? "—" : Math.floor(r.score)}<small> / 100</small></div>
          <div className="score-label">{r.score === null ? t("scoreNotAssessed") : t("scoreLabel")}</div>
        </div>
        <div className="score-stats">
          <Stat value={counts.confirmed} label={t("confirmed")} />
          <Stat value={counts.unclear} label={t("unclear")} />
          <Stat value={counts.missing} label={t("missing")} />
          <Stat value={counts.blockers} label={t("blockers")} />
        </div>
        <div className="score-verdict" data-testid="readiness-status">{t(verdict)}</div>

        <div className="readiness-breakdown" data-testid="weight-breakdown">
          <div className="breakdown-head">
            <span className="breakdown-title">{t("weightBreakdown")}</span>
            {r.heuristic && (
              <span className="tag tag--provisional" data-testid="provisional-badge">{t("provisionalWeights")}</span>
            )}
          </div>
          {r.heuristic && <p className="provisional-note">{t("provisionalWeightsNote")}</p>}
          {r.groups.length ? (
            <div className="weight-grid">
              {r.groups.map((g) => {
                const pct = Math.round(g.score * 100);
                return (
                  <div className="weight-row" key={g.group}>
                    <div className="weight-meta">
                      <span className="weight-name">{GROUP_LABELS[g.group][lang]}</span>
                      <span className="weight-figures">
                        {t("weightLabel").replace("{w}", String(g.weight))} · {t("groupScore")} {pct}% · {t("fieldsCount").replace("{n}", String(g.fields))}
                      </span>
                    </div>
                    <div className="weight-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
          ) : <p className="provisional-note">{t("scoreNotAssessed")}</p>}
        </div>

        <div className="readiness-blockers" data-testid="blocking-fields">
          <span className="blockers-label">{t("blockingFields")}</span>
          {r.blockers.length ? (
            <ul className="blocker-list">
              {r.blockers.map((b) => <li key={b.def.id}>{b.def.label[lang]}</li>)}
            </ul>
          ) : <span className="blockers-none">{t("noBlockingFields")}</span>}
        </div>

        <details className="why">
          <summary>{t("scoreHow")}</summary>
          <p>{t("scoreExplain")}</p>
        </details>
      </div>
    </section>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return <div className="stat"><b>{value}</b><span>{label}</span></div>;
}

function riskSpan(risk: Risk, d: Derived): Span | null {
  for (const id of risk.fieldIds) {
    const state = d.states.find((s) => s.def.id === id);
    if (!state) continue;
    const finding = state.findings.find((f) => f.status === "unclear") ?? state.findings[0];
    if (finding) return finding.evidence;
    const vague = state.vague[0];
    if (vague) return vague.evidence;
  }
  return null;
}

function Risks({ d, lang, onHighlight, isActive }: {
  d: Derived;
  lang: Lang;
  onHighlight: SelectSpan;
  isActive: (span: Span | null | undefined) => boolean;
}) {
  const { t } = useT();
  return (
    <section className="sec" data-testid="risks-section">
      <SectionHead number="02" title={t("secRisks")} note={t("secRisksNote")} />
      {!d.risks.length && <p className="no-data">{t("noRisks")}</p>}
      {d.risks.map((r) => {
        const span = riskSpan(r, d);
        const active = isActive(span);
        const affected = r.fieldIds.map((id) => d.states.find((s) => s.def.id === id)?.def.label[lang] ?? id).join(", ");
        return (
          <article key={r.ruleId} className={`risk risk--${r.severity}`} data-testid="risk-alert">
            <div className="risk-top">
              <span className="risk-id">{r.ruleId}</span>
              <span className={`tag tag--sev-${r.severity}`}>{t(r.severity === "high" ? "severityHigh" : "severityMedium")}</span>
              <h3>{r.title[lang]}</h3>
            </div>
            <p className="risk-explanation">{r.explanation[lang]}</p>
            <dl className="risk-details">
              <div><dt>{t("riskImpact")}</dt><dd>{r.impact[lang]}</dd></div>
              <div><dt>{t("riskQuestion")}</dt><dd>{r.question[lang]}</dd></div>
              <div><dt>{t("riskAffected")}</dt><dd>{affected}</dd></div>
            </dl>
            <div className="risk-foot">
              {span ? (
                <button
                  type="button"
                  className="link-btn highlight-btn"
                  aria-pressed={active}
                  onClick={() => onHighlight(span, r.ruleId)}
                >
                  {t("clickHighlight")}
                </button>
              ) : (
                <span className="risk-nospan">{t("noRiskSpan")}</span>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}

function FindingCard({ status, title, quote, explanation, testId, span, onHighlight, active }: {
  status: "confirmed" | "unclear" | "missing";
  title: string;
  quote?: string;
  explanation: string;
  testId: string;
  span?: Span;
  onHighlight?: SelectSpan;
  active?: boolean;
}) {
  const { t } = useT();
  return (
    <article className={`finding finding--${status}${active ? " is-highlighted" : ""}`} data-testid={testId}>
      <div className="finding-top">
        <h4>{title}</h4>
        <span className={`tag tag--${status}`}>{t(status)}</span>
      </div>
      {quote !== undefined && (
        <blockquote className="quote">"{quote}"<cite>{status === "missing" ? t("citeMissing") : status === "unclear" ? t("citeVague") : t("citeExact")}</cite></blockquote>
      )}
      <p>{explanation}</p>
      {span && onHighlight && (
        <div className="finding-foot">
          <button
            type="button"
            className="link-btn highlight-btn"
            aria-pressed={!!active}
            onClick={() => onHighlight(span, title)}
          >
            {t("clickHighlight")}
          </button>
        </div>
      )}
    </article>
  );
}

function Findings({ d, lang, onHighlight, isActive }: {
  d: Derived;
  lang: Lang;
  onHighlight: SelectSpan;
  isActive: (span: Span | null | undefined) => boolean;
}) {
  const { t } = useT();
  const stateOf = (id: string) => d.states.find((s) => s.def.id === id);
  const confirmed = d.findings.filter((f) => f.status === "confirmed");
  const unclear = d.findings.filter((f) => f.status === "unclear");
  const covered = unclear.map((f) => f.evidence);
  const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
  const vague = d.states.flatMap((s) => s.vague).filter((v) => !covered.some((c) => overlaps(c, v.evidence)));
  const absent = d.states.filter((s) => s.status === "missing" || s.status === "unreviewed");

  return (
    <section className="sec">
      <SectionHead number="03" title={t("secFound")} note={t("secFoundNote")} />

      <div className="group-label">{t("groupConfirmed")} <span>{confirmed.length}</span></div>
      {confirmed.length ? confirmed.map((f) => (
        <FindingCard key={f.id} status="confirmed" testId="finding-confirmed"
          title={stateOf(f.fieldId)?.def.label[lang] ?? f.fieldId} quote={f.evidence.quote} explanation={t("whyConfirmed")}
          span={f.evidence} onHighlight={onHighlight} active={isActive(f.evidence)} />
      )) : <p className="no-data">{t("noConfirmed")}</p>}

      <div className="group-label">{t("groupUnclear")} <span>{unclear.length + vague.length}</span></div>
      {unclear.map((f) => (
        <FindingCard key={f.id} status="unclear" testId="finding-unclear"
          title={stateOf(f.fieldId)?.def.label[lang] ?? f.fieldId} quote={f.evidence.quote} explanation={t("whyUnclear")}
          span={f.evidence} onHighlight={onHighlight} active={isActive(f.evidence)} />
      ))}
      {vague.map((v) => (
        <VagueCard key={v.id} v={v} state={stateOf(v.fieldId)} lang={lang}
          onHighlight={onHighlight} active={isActive(v.evidence)} />
      ))}
      {!unclear.length && !vague.length && <p className="no-data">{t("noUnclear")}</p>}

      <div className="group-label">{t("groupMissing")} <span>{absent.length}</span></div>
      {absent.length ? absent.map((s) => (
        <FindingCard key={s.def.id} status="missing" testId="finding-missing"
          title={s.def.label[lang]} explanation={s.def.why[lang]} />
      )) : <p className="no-data">{t("noMissing")}</p>}
    </section>
  );
}

function VagueCard({ v, state, lang, onHighlight, active }: {
  v: VagueTerm;
  state?: FieldState;
  lang: Lang;
  onHighlight: SelectSpan;
  active: boolean;
}) {
  const { t } = useT();
  return (
    <FindingCard status="unclear" testId="vague-term"
      title={state?.def.label[lang] ?? v.fieldId} quote={v.evidence.quote} explanation={t("whyVague")}
      span={v.evidence} onHighlight={onHighlight} active={active} />
  );
}

function Questions({ session, d, update }: { session: Session; d: Derived; update: Update }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [asked, setAsked] = useState<Record<string, boolean>>({});
  const states = new Map(d.states.map((s) => [s.def.id, s]));
  const ranked = new Map(d.ranked.map((r) => [r.state.def.id, r]));
  const clarifications = Object.entries(session.review.clarifications);

  return (
    <section className="sec">
      <SectionHead number="04" title={t("secQ")} note={t("secQNote")} />
      {!d.questions.length && <p className="card no-data">{t("noQuestions")}</p>}
      {d.questions.map((q) => {
        const state = states.get(q.fieldId);
        const downstream = ranked.get(q.fieldId)?.downstream.map((id) => states.get(id)?.def.label[lang] ?? id) ?? [];
        const priority = state?.critical ? "priP1" : q.priority >= 8 ? "priP2" : "priP3";
        return (
          <div className="q-item" key={q.fieldId} data-testid="question">
            <input type="checkbox" className="q-check" aria-label={t("markAsked")}
              checked={!!asked[q.fieldId]} onChange={(e) => setAsked((s) => ({ ...s, [q.fieldId]: e.target.checked }))} />
            <div className="q-body">
              <div className="q-meta">
                <span className={`pri pri--${priority === "priP1" ? "p1" : priority === "priP2" ? "p2" : "p3"}`}>{t(priority)}</span>
                <span className="dep">{downstream.length ? `${t("unlocks")}: ${downstream.join(", ")}` : `${t("decisionLabel")}: ${q.decision}`}</span>
              </div>
              <div className="q-edit-row">
                <textarea
                  className="q-text"
                  aria-label={t("qEdit").replace("{n}", String(q.rank))}
                  rows={2}
                  value={q.text}
                  onChange={(e) => update((s) => ({ ...s, questionEdits: { ...s.questionEdits, [q.fieldId]: e.target.value } }))}
                />
                {session.questionEdits[q.fieldId] !== undefined && <EditedBadge />}
              </div>
              <p className="q-reason" data-testid="question-reason">
                <span>{t("qRationale")}</span> {q.reason}
              </p>
              {open === q.fieldId ? (
                <div className="clarify-form">
                  <textarea className="clarify-input" rows={2} maxLength={1000} value={draft} placeholder={t("qClarifyPlaceholder")} aria-label={t("qClarifyOpen")}
                    onChange={(e) => setDraft(e.target.value)} autoFocus />
                  <div className="clarify-actions">
                    <button type="button" className="btn-ghost" disabled={!draft.trim()} onClick={() => {
                      const text = draft.trim();
                      update((s) => ({ ...s, review: { ...s.review, clarifications: { ...s.review.clarifications, [q.fieldId]: { text } } } }));
                      setDraft(""); setOpen(null);
                    }}>{t("qClarifySave")}</button>
                    <button type="button" className="link-btn" onClick={() => { setOpen(null); setDraft(""); }}>{t("qClarifyCancel")}</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="link-btn" onClick={() => { setOpen(q.fieldId); setDraft(""); }}>{t("qClarifyOpen")}</button>
              )}
            </div>
          </div>
        );
      })}

      {clarifications.map(([fieldId, c]) => (
        <div className="clarify" key={fieldId} data-testid="clarification">
          <span className="tag tag--clarify">{t("clarifyTag")}</span>
          <p>{c.text}</p>
          <div className="clarify-foot">
            <span>{states.get(fieldId)?.def.label[lang] ?? fieldId}</span>
            <button type="button" className="link-btn" onClick={() => update((s) => {
              const clarifications = { ...s.review.clarifications };
              delete clarifications[fieldId];
              return { ...s, review: { ...s.review, clarifications } };
            })}>{t("clarifyRemove")}</button>
          </div>
        </div>
      ))}
    </section>
  );
}

function Brief({ session, d, update }: { session: Session; d: Derived; update: Update }) {
  const { t, lang } = useT();
  const states = d.states;
  const categories = (ids: string[]) => states.filter((s) => ids.includes(s.def.category) && s.status !== "na");
  const valueFor = (ids: string[]) => {
    const own = categories(ids);
    const confirmed = own.flatMap((s) => s.findings.filter((f) => f.status === "confirmed").map((f) => f.statement));
    const clarified = own.filter((s) => s.clarification).map((s) => s.clarification!);
    const open = own.filter((s) => s.status === "missing" || s.status === "unclear" || s.status === "unreviewed");
    const parts = [...new Set([...confirmed, ...clarified])];
    if (open.length) parts.push(`${t("tbc")}: ${open.map((s) => s.def.label[lang]).join(", ")}`);
    return parts.length ? parts.join("; ") : t("tbc");
  };
  const fields: { id: string; label: string; fallback: string }[] = [
    { id: "type", label: t("bfType"), fallback: t(profileKey(session.analysis.profile)) },
    { id: "scope", label: t("bfScope"), fallback: valueFor(["deliverables", "pages"]) },
    { id: "func", label: t("bfFunc"), fallback: valueFor(["features"]) },
    { id: "deadline", label: t("bfDeadline"), fallback: valueFor(["timeline"]) },
    { id: "content", label: t("bfContent"), fallback: valueFor(["content_ownership"]) },
    { id: "accept", label: t("bfAccept"), fallback: valueFor(["acceptance"]) },
  ];

  const items = d.checklist.map((item) => ({ item, checked: !!session.items[item.id]?.checked }));
  const statusLabel = (status: ChecklistItem["status"]) => t(statusKey(status));

  return (
    <section className="sec">
      <SectionHead number="05" title={t("secBrief")} note={t("secBriefNote")} />
      <div className="brief-card">
        {fields.map((f) => {
          const edited = session.briefEdits[f.id] !== undefined;
          return (
            <div className="field" key={f.id}>
              <span className="field-label">{f.label}</span>
              <div className="field-value-wrap">
                <textarea
                  className={`field-value field-input${edited ? " is-edited" : ""}`}
                  data-testid={`brief-${f.id}`}
                  aria-label={f.label}
                  rows={1}
                  value={session.briefEdits[f.id] ?? f.fallback}
                  onChange={(e) => update((s) => ({ ...s, briefEdits: { ...s.briefEdits, [f.id]: e.target.value } }))}
                />
                {edited && <EditedBadge />}
              </div>
            </div>
          );
        })}

        <div className="deliverables">
          <h4>{t("delivTitle")}</h4>
          {items.map(({ item, checked }) => (
            <label className="dl-item" key={item.id}>
              <input type="checkbox" checked={checked} onChange={(e) => update((s) => ({
                ...s, items: { ...s.items, [item.id]: { checked: e.target.checked } },
              }))} />
              <span>{item.title}</span>
              <span className="st">{statusLabel(item.status)}</span>
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}

const TECH_FIELDS: {
  key: keyof Pick<TechStackConfig, "frontend" | "backend" | "database" | "auth" | "deployment">;
  labelKey: Key;
  listId: string;
  options: string[];
}[] = [
  {
    key: "frontend", labelKey: "techFrontend", listId: "tech-frontend-options",
    options: ["Next.js (React, TypeScript)", "React + Vite", "Vue 3 + Nuxt", "SvelteKit", "Astro", "WordPress", "Plain HTML/CSS"],
  },
  {
    key: "backend", labelKey: "techBackend", listId: "tech-backend-options",
    options: ["Next.js Route Handlers (Node.js)", "Node.js + Express", "NestJS", "Laravel (PHP)", "Django (Python)", "Go (Fiber)", "Supabase Edge Functions"],
  },
  {
    key: "database", labelKey: "techDatabase", listId: "tech-database-options",
    options: ["PostgreSQL", "Supabase (PostgreSQL)", "MySQL", "SQLite", "MongoDB", "Firebase Firestore"],
  },
  {
    key: "auth", labelKey: "techAuth", listId: "tech-auth-options",
    options: ["None", "NextAuth / Auth.js", "Clerk", "Supabase Auth", "Firebase Auth", "Custom JWT sessions", "Auth0"],
  },
  {
    key: "deployment", labelKey: "techDeployment", listId: "tech-deployment-options",
    options: ["Vercel", "Netlify", "Railway", "Fly.io", "AWS", "Google Cloud", "VPS (Docker)"],
  },
];

const INTEGRATION_OPTIONS = ["Midtrans", "Stripe", "Xendit", "WhatsApp", "Email", "Google Maps", "Analytics", "Custom API"];

function TechStackLock({ session, update, generating, error, hasBundle, onGenerate }: {
  session: Session;
  update: Update;
  generating: boolean;
  error: boolean;
  hasBundle: boolean;
  onGenerate: () => void;
}) {
  const { t } = useT();
  const stack = session.techStack;
  const toggleIntegration = (name: string, checked: boolean) => update((s) => {
    const set = new Set(s.techStack.integrations);
    if (checked) set.add(name); else set.delete(name);
    return { ...s, techStack: { ...s.techStack, integrations: [...set] } };
  });

  return (
    <section className="sec" data-testid="tech-stack">
      <SectionHead number="06" title={t("techStackTitle")} note={t("techStackNote")} />
      <div className="tech-card">
        <div className="tech-grid">
          {TECH_FIELDS.map((f) => (
            <div className="tech-field" key={f.key}>
              <label className="field-label" htmlFor={`tech-${f.key}`}>{t(f.labelKey)}</label>
              <input
                id={`tech-${f.key}`}
                className="tech-input"
                list={f.listId}
                value={stack[f.key]}
                maxLength={120}
                onChange={(e) => update((s) => ({ ...s, techStack: { ...s.techStack, [f.key]: e.target.value } }))}
              />
              <datalist id={f.listId}>
                {f.options.map((opt) => <option key={opt} value={opt} />)}
              </datalist>
            </div>
          ))}
        </div>

        <fieldset className="tech-integrations">
          <legend>{t("techIntegrations")}</legend>
          <p className="hint">{t("techIntegrationsHint")}</p>
          <div className="int-pills">
            {INTEGRATION_OPTIONS.map((name) => {
              const checked = stack.integrations.includes(name);
              return (
                <label className={`int-pill${checked ? " is-checked" : ""}`} key={name}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => toggleIntegration(name, e.target.checked)}
                  />
                  <span>{name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error && <p className="notice spec-error" role="alert">{t("specError")}</p>}

        <div className="spec-cta">
          <button type="button" className="btn-primary" onClick={onGenerate} disabled={generating}>
            <span>{generating ? t("specGenerating") : hasBundle ? t("specRegenerate") : t("specGenerate")}</span>
            <span className="arr">→</span>
          </button>
          <p className="hint">{t("specGenerateHint")}</p>
        </div>
      </div>
    </section>
  );
}

function statusKey(status: ChecklistItem["status"]): Key {
  return status === "confirmed" ? "delivStatusConfirmed"
    : status === "clarified" ? "delivStatusClarified"
    : status === "unclear" ? "delivStatusUnclear"
    : status === "unreviewed" ? "delivStatusUnreviewed"
    : status === "missing" ? "delivStatusMissing"
    : "delivStatusTbc";
}

function buildBriefText(session: Session, d: Derived, lang: Lang) {
  const { t } = textFor(lang);
  const states = d.states;
  const valueFor = (ids: string[]) => {
    const own = states.filter((s) => ids.includes(s.def.category) && s.status !== "na");
    const confirmed = own.flatMap((s) => s.findings.filter((f) => f.status === "confirmed").map((f) => f.statement));
    const clarified = own.filter((s) => s.clarification).map((s) => s.clarification!);
    const open = own.filter((s) => s.status === "missing" || s.status === "unclear" || s.status === "unreviewed");
    const parts = [...new Set([...confirmed, ...clarified])];
    if (open.length) parts.push(`${t("tbc")}: ${own.filter((s) => open.includes(s)).map((s) => s.def.label[lang]).join(", ")}`);
    return parts.length ? parts.join("; ") : t("tbc");
  };
  const fields: [Key, string][] = [
    ["bfType", session.briefEdits.type ?? t(profileKey(session.analysis.profile))],
    ["bfScope", session.briefEdits.scope ?? valueFor(["deliverables", "pages"])],
    ["bfFunc", session.briefEdits.func ?? valueFor(["features"])],
    ["bfDeadline", session.briefEdits.deadline ?? valueFor(["timeline"])],
    ["bfContent", session.briefEdits.content ?? valueFor(["content_ownership"])],
    ["bfAccept", session.briefEdits.accept ?? valueFor(["acceptance"])],
  ];
  const lines = fields.map(([key, value]) => `${t(key)}: ${value}`);
  lines.push("", t("delivTitle"));
  for (const item of d.checklist) {
    const checked = session.items[item.id]?.checked ? "x" : " ";
    lines.push(`[${checked}] ${item.title} — ${t(statusKey(item.status))}`);
  }
  return lines.join("\n");
}

/** Small accessor for copy formatting outside React render. */
function textFor(lang: Lang) {
  const dict = lang === "id" ? DICT.id : DICT.en;
  return { t: (key: Key) => dict[key] };
}
