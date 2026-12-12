"use client";
import { AlertTriangle, CheckCircle2, CircleDashed, Eye, HelpCircle, OctagonX } from "lucide-react";
import { GROUP_LABELS } from "@/lib/domain/catalog";
import { RANKING_VERSION } from "@/lib/domain/ranking";
import { READINESS_VERSION } from "@/lib/domain/readiness";
import { RISK_VERSION } from "@/lib/domain/risk";
import type { FieldState } from "@/lib/domain/state";
import type { Finding, ReviewInput, Span, VagueTerm } from "@/lib/domain/types";
import type { Key } from "@/lib/i18n";
import type { Derived, Session } from "./session";
import { Notice, StatusBadge, useT } from "./ui";

type Mutate = (fn: (r: ReviewInput) => ReviewInput) => void;

const READINESS_LOOK = {
  ready: [CheckCircle2, "text-green-800 bg-green-50 border-green-700/30"],
  needs_clarification: [HelpCircle, "text-amber-900 bg-amber-50 border-amber-700/30"],
  blocked: [OctagonX, "text-red-800 bg-red-50 border-red-700/30"],
  not_assessed: [CircleDashed, "text-muted bg-canvas border-line"],
} as const;

function Quote({ span, onShow }: { span: Span; onShow: (s: Span) => void }) {
  const { t } = useT();
  return (
    <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
      <blockquote className="min-w-0 border-l-2 border-[#d9a514] pl-2 text-sm break-words text-muted">“{span.quote}”</blockquote>
      <button type="button" className="btn btn-quiet" onClick={() => onShow(span)} aria-label={`${t("showSource")}: ${span.quote}`}>
        <Eye aria-hidden className="size-3.5" />{t("showSource")}
      </button>
    </div>
  );
}

function FindingCard({ f, label, onShow, mutate }: { f: Finding; label: string; onShow: (s: Span) => void; mutate: Mutate }) {
  const { t } = useT();
  return (
    <li className="card" data-testid={`finding-${f.status}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold tracking-wide text-muted uppercase">{label}</p>
        <div className="flex flex-wrap gap-1">
          {f.provenance === "manual" && <StatusBadge status="manual" />}
          <StatusBadge status={f.status} />
        </div>
      </div>
      <p className="mt-1 font-semibold break-words">{f.statement}</p>
      {f.flags.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1">
          {f.flags.map((x) => <li key={x} className="rounded border border-line bg-canvas px-1.5 py-0.5 text-xs">{t(`flag_${x}` as Key)}</li>)}
        </ul>
      )}
      {f.note && <p className="hint mt-1">{f.note}</p>}
      <Quote span={f.evidence} onShow={onShow} />
      <button type="button" className="btn btn-quiet mt-1 !text-muted" onClick={() => mutate((r) => ({ ...r, dismissed: { ...r.dismissed, [f.id]: true } }))}>{t("remove")}</button>
    </li>
  );
}

function VagueCard({ v, label, onShow, mutate }: { v: VagueTerm; label: string; onShow: (s: Span) => void; mutate: Mutate }) {
  const { t } = useT();
  return (
    <li className="card" data-testid="vague-term">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">“{v.evidence.quote}”</p>
        <span className="rounded border border-line bg-canvas px-1.5 py-0.5 text-xs">{label} · {t(v.detectedBy === "model" ? "vagueModel" : "vagueRule")}</span>
      </div>
      <dl className="mt-2 space-y-1 text-sm">
        <div><dt className="sr-only">{t("whyMatters")}</dt><dd>{v.why}</dd></div>
        <div><dt className="inline font-semibold">{t("unresolvedDecision")}: </dt><dd className="inline">{v.unresolved}</dd></div>
        <div><dt className="inline font-semibold">{t("question")}: </dt><dd className="inline">{v.question}</dd></div>
      </dl>
      <Quote span={v.evidence} onShow={onShow} />
      <button type="button" className="btn btn-quiet mt-1 !text-muted" onClick={() => mutate((r) => ({ ...r, dismissed: { ...r.dismissed, [v.id]: true } }))}>{t("remove")}</button>
    </li>
  );
}

function FieldRow({ s, mutate }: { s: FieldState; mutate: Mutate }) {
  const { t, lang } = useT();
  const set = (value: boolean) => mutate((r) => ({ ...r, applicabilityOverride: { ...r.applicabilityOverride, [s.def.id]: value } }));
  return (
    <li className="card" data-testid={`field-${s.status}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{s.def.label[lang]}</p>
        <StatusBadge status={s.status} />
      </div>
      <p className="hint mt-1">{s.status === "na" ? t(`na_${s.naReason}` as Key) : s.def.why[lang]}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {s.status === "na"
          ? <button type="button" className="btn btn-quiet" onClick={() => set(true)}>{t("markApplicable")}</button>
          : <button type="button" className="btn btn-quiet" onClick={() => set(false)}>{t("markNa")}</button>}
        {s.status === "unreviewed" && (
          <button type="button" className="btn btn-quiet" onClick={() => mutate((r) => ({ ...r, markedMissing: { ...r.markedMissing, [s.def.id]: true } }))}>{t("markMissing")}</button>
        )}
      </div>
    </li>
  );
}

function Section({ title, help, count, children }: { title: string; help?: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <section>
      <h3 className="text-base font-bold tracking-tight">{title} <span className="text-muted">({count})</span></h3>
      {help && <p className="hint">{help}</p>}
      <ul className="mt-2 space-y-2">{children}</ul>
    </section>
  );
}

export function ReviewView({ session, d, onShow, mutate }: { session: Session; d: Derived; onShow: (s: Span) => void; mutate: Mutate }) {
  const { t, lang } = useT();
  const { analysis, review } = session;
  const label = (id: string) => d.states.find((s) => s.def.id === id)?.def.label[lang] ?? id;
  const confirmed = d.findings.filter((f) => f.status === "confirmed");
  const unclear = d.findings.filter((f) => f.status === "unclear");
  const absent = d.states.filter((s) => s.status === "missing" || s.status === "unreviewed");
  const na = d.states.filter((s) => s.status === "na");
  const vague = analysis.vagueTerms.filter((v) => !review.dismissed[v.id]);
  const removed = [...analysis.findings, ...review.manualFindings, ...analysis.vagueTerms].filter((x) => review.dismissed[x.id]);
  const r = d.readiness;
  const [ReadinessIcon, readinessTone] = READINESS_LOOK[r.status];

  return (
    <section id="what-we-found-section" aria-labelledby="what-we-found-heading" className="space-y-5">
      <h2 id="what-we-found-heading" className="h2">{t("whatWeFound")}</h2>

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold tracking-tight">{t("readiness")}</h3>
            <p className="hint">{t("scoreNote")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {r.score !== null && (
              <p className="text-2xl font-extrabold tabular-nums" data-testid="score">
                {Math.floor(r.score)}
                <span className="text-sm font-semibold text-muted">/100</span>
              </p>
            )}
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold ${readinessTone}`} data-testid="readiness-status">
              <ReadinessIcon aria-hidden className="size-4" />
              {t(`status_${r.status}`)}
            </span>
          </div>
        </div>

        {r.blockers.length > 0 && (
          <p className="text-sm">
            <span className="font-semibold text-red-800">{t("blockers")}: </span>
            <span>{r.blockers.map((b) => b.def.label[lang]).join(", ")}</span>
          </p>
        )}

        {d.risks.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-bold tracking-wide text-muted uppercase">{t("risks")} ({d.risks.length})</p>
            <ul className="space-y-1.5" aria-label={t("risks")}>
              {d.risks.slice(0, 3).map((x, i) => (
                <li key={x.ruleId} className="flex items-start gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm" data-testid="risk">
                  <AlertTriangle aria-hidden className={`mt-0.5 size-4 shrink-0 ${x.severity === "high" ? "text-red-800" : "text-amber-900"}`} />
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">{i + 1}. {x.title[lang]}</span>
                    <span className="text-muted"> — {x.impact[lang]}</span>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-muted">{t(`sev_${x.severity}`)}</span>
                </li>
              ))}
              {d.risks.length > 3 && (
                <li className="hint">+{d.risks.length - 3} {t("risks").toLowerCase()}</li>
              )}
            </ul>
          </div>
        ) : (
          <p className="hint">{t("noRisks")}</p>
        )}

        <details className="border-t border-line pt-2.5">
          <summary className="cursor-pointer text-sm font-semibold text-brand">{t("summaryDetails")}</summary>
          <div className="mt-3 space-y-4 text-sm">
            {r.heuristic && <p className="hint">{t("heuristic")}</p>}
            {r.groups.length > 0 && (
              <div>
                <p className="font-semibold">{t("readiness")} <span className="text-xs font-normal text-muted">({READINESS_VERSION})</span></p>
                <table className="mt-1.5 w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted">
                      <th className="py-1 font-semibold" />
                      <th className="font-semibold">{t("weight")}</th>
                      <th className="font-semibold">{t("coverage")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.groups.map((g) => (
                      <tr key={g.group} className="border-t border-line">
                        <th scope="row" className="py-1.5 pr-2 text-left font-medium">{GROUP_LABELS[g.group][lang]}</th>
                        <td className="tabular-nums">{g.weight}</td>
                        <td className="tabular-nums">{Math.floor(g.score * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {d.risks.length > 0 && (
              <div>
                <p className="font-semibold">{t("risks")} <span className="text-xs font-normal text-muted">({RISK_VERSION})</span></p>
                <ul className="mt-1.5 space-y-1.5">
                  {d.risks.map((x, i) => (
                    <li key={x.ruleId} className="rounded-lg border border-line p-2.5">
                      <p className="font-semibold">{i + 1}. {x.title[lang]} · {t(`sev_${x.severity}`)}</p>
                      <p className="text-muted">{x.explanation[lang]}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <p className="font-semibold">{t("ranking")} <span className="text-xs font-normal text-muted">({RANKING_VERSION})</span></p>
              <p className="hint">{t("rankingHelp")}</p>
              {d.graphError && <Notice tone="warn">{t("graphError")}</Notice>}
              <ol className="mt-1.5 divide-y divide-line">
                {!d.graphError && d.ranked.slice(0, 6).map((x) => (
                  <li key={x.state.def.id} className="py-1.5" data-testid="ranked">
                    <p className="flex justify-between gap-2 font-medium">
                      <span>{x.state.def.label[lang]}</span>
                      <span className="tabular-nums">{t("priority")} {x.priority}</span>
                    </p>
                    <p className="text-xs text-muted">
                      3×{x.critical} {t("critical")} + {x.impact} {t("impact")} + {x.reach} {t("reach")}
                      {x.downstream.length > 0 && <> → {x.downstream.map((id) => d.states.find((s) => s.def.id === id)?.def.label[lang]).join(", ")}</>}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </details>
      </div>

      {analysis.limitations.map((l) => <Notice key={l} tone="warn">{t(`lim_${l}`)}</Notice>)}
      {lang !== analysis.language && analysis.mode === "ai" && <Notice>{t("langNote")}</Notice>}

      <Section title={t("confirmed")} help={t("confirmedHelp")} count={confirmed.length}>
        {confirmed.map((f) => <FindingCard key={f.id} f={f} label={label(f.fieldId)} onShow={onShow} mutate={mutate} />)}
      </Section>
      <Section title={t("unclear")} help={t("unclearHelp")} count={unclear.length}>
        {unclear.map((f) => <FindingCard key={f.id} f={f} label={label(f.fieldId)} onShow={onShow} mutate={mutate} />)}
      </Section>
      <Section title={t("vagueTitle")} count={vague.length}>
        {vague.map((v) => <VagueCard key={v.id} v={v} label={label(v.fieldId)} onShow={onShow} mutate={mutate} />)}
      </Section>
      <Section title={t("missingTitle")} help={t("missingHelp")} count={absent.length}>
        {absent.map((s) => <FieldRow key={s.def.id} s={s} mutate={mutate} />)}
      </Section>
      <Section title={t("needsManual")} help={t("needsManualHelp")} count={analysis.rejected.length}>
        {analysis.rejected.map((r) => (
          <li key={r.id} className="card border-dashed" data-testid="rejected">
            <p className="font-semibold break-words">{r.statement}</p>
            <p className="hint break-words">“{r.claimedQuote}”</p>
            <p className="text-sm text-red-800">{t(`reason_${r.reason}`)}</p>
          </li>
        ))}
      </Section>
      <Section title={t("naTitle")} count={na.length}>{na.map((s) => <FieldRow key={s.def.id} s={s} mutate={mutate} />)}</Section>
      <Section title={t("removed")} count={removed.length}>
        {removed.map((x) => (
          <li key={x.id} className="card flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words">{"statement" in x ? x.statement : `“${x.evidence.quote}”`}</span>
            <button type="button" className="btn" onClick={() => mutate((r) => { const dismissed = { ...r.dismissed }; delete dismissed[x.id]; return { ...r, dismissed }; })}>{t("restore")}</button>
          </li>
        ))}
      </Section>
    </section>
  );
}
