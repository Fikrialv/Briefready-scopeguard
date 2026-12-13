"use client";
import { useState } from "react";
import type { FieldState } from "@/lib/domain/state";
import type { Lang, Span, VagueTerm } from "@/lib/domain/types";
import type { ChecklistItem } from "@/lib/domain/outputs";
import { DICT, type Key } from "@/lib/i18n";
import type { Derived, Session } from "./session";
import { copyText, EditedBadge, useT } from "./ui";

type Notify = (message: string) => void;
type Update = (fn: (s: Session) => Session) => void;

export function Results({ session, d, onNew, notify, update }: {
  session: Session;
  d: Derived;
  onNew: () => void;
  notify: Notify;
  update: Update;
}) {
  const { lang, t } = useT();
  const { analysis } = session;
  const profile = t(profileKey(analysis.profile));
  const seconds = session.durationMs === null ? null : (session.durationMs / 1000).toFixed(1).replace(".", lang === "id" ? "," : ".");
  const questionsText = () => d.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
  const briefText = () => buildBriefText(session, d, lang);

  const copy = async (text: string, ok: Key) => notify(t((await copyText(text)) ? ok : "toastCopyFail"));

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

      <div className="res-grid">
        <SourcePanel analysis={analysis} />

        <div>
          {analysis.limitations.map((l) => <p key={l} className="notice">{t(`lim_${l}` as Key)}</p>)}

          <Readiness d={d} />
          <Findings d={d} lang={lang} />
          <Questions session={session} d={d} update={update} />
          <Brief session={session} d={d} update={update} />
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

function SourcePanel({ analysis }: { analysis: Session["analysis"] }) {
  const { t } = useT();
  const spans = analysis.vagueTerms.map((v) => v.evidence);
  const within = (p: { start: number; end: number }, s: Span) => p.start >= s.start && p.end <= s.end;
  const parts = segments(analysis.sourceText, spans);
  return (
    <aside className="source-panel">
      <div className="source-card">
        <div className="source-tag">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h7" /></svg>
          <span>{t("srcTag")}</span>
        </div>
        <p className="msg-quote" data-testid="source-text">
          {parts.map((p) => spans.some((s) => within(p, s))
            ? <mark key={p.start} className="vague" title={t("whyVague")}>{p.text}</mark>
            : <span key={p.start}>{p.text}</span>)}
        </p>
        <div className="legend">
          <div className="legend-item"><span className="sw sw--ev" />{t("legendEv")}</div>
          <div className="legend-item"><span className="sw sw--cl" />{t("legendCl")}</div>
          <div className="legend-item"><span className="sw sw--fe" />{t("legendFe")}</div>
        </div>
        <p className="immutable">{t("srcImmutable")}</p>
      </div>
    </aside>
  );
}

function Readiness({ d }: { d: Derived }) {
  const { t } = useT();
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

function FindingCard({ status, title, quote, explanation, testId }: {
  status: "confirmed" | "unclear" | "missing";
  title: string;
  quote?: string;
  explanation: string;
  testId: string;
}) {
  const { t } = useT();
  return (
    <article className={`finding finding--${status}`} data-testid={testId}>
      <div className="finding-top">
        <h4>{title}</h4>
        <span className={`tag tag--${status}`}>{t(status)}</span>
      </div>
      {quote !== undefined && (
        <blockquote className="quote">"{quote}"<cite>{status === "missing" ? t("citeMissing") : status === "unclear" ? t("citeVague") : t("citeExact")}</cite></blockquote>
      )}
      <p>{explanation}</p>
    </article>
  );
}

function Findings({ d, lang }: { d: Derived; lang: Lang }) {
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
      <SectionHead number="02" title={t("secFound")} note={t("secFoundNote")} />

      <div className="group-label">{t("groupConfirmed")} <span>{confirmed.length}</span></div>
      {confirmed.length ? confirmed.map((f) => (
        <FindingCard key={f.id} status="confirmed" testId="finding-confirmed"
          title={stateOf(f.fieldId)?.def.label[lang] ?? f.fieldId} quote={f.evidence.quote} explanation={t("whyConfirmed")} />
      )) : <p className="no-data">{t("noConfirmed")}</p>}

      <div className="group-label">{t("groupUnclear")} <span>{unclear.length + vague.length}</span></div>
      {unclear.map((f) => (
        <FindingCard key={f.id} status="unclear" testId="finding-unclear"
          title={stateOf(f.fieldId)?.def.label[lang] ?? f.fieldId} quote={f.evidence.quote} explanation={t("whyUnclear")} />
      ))}
      {vague.map((v) => <VagueCard key={v.id} v={v} state={stateOf(v.fieldId)} lang={lang} />)}
      {!unclear.length && !vague.length && <p className="no-data">{t("noUnclear")}</p>}

      <div className="group-label">{t("groupMissing")} <span>{absent.length}</span></div>
      {absent.length ? absent.map((s) => (
        <FindingCard key={s.def.id} status="missing" testId="finding-missing"
          title={s.def.label[lang]} explanation={s.def.why[lang]} />
      )) : <p className="no-data">{t("noMissing")}</p>}
    </section>
  );
}

function VagueCard({ v, state, lang }: { v: VagueTerm; state?: FieldState; lang: Lang }) {
  const { t } = useT();
  return (
    <FindingCard status="unclear" testId="vague-term"
      title={state?.def.label[lang] ?? v.fieldId} quote={v.evidence.quote} explanation={t("whyVague")} />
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
      <SectionHead number="03" title={t("secQ")} note={t("secQNote")} />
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
      <SectionHead number="04" title={t("secBrief")} note={t("secBriefNote")} />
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
