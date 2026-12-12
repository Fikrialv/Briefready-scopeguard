"use client";
import { Eye } from "lucide-react";
import type { FieldState } from "@/lib/domain/state";
import type { Finding, ReviewInput, Span, VagueTerm } from "@/lib/domain/types";
import type { Key } from "@/lib/i18n";
import type { Derived, Session } from "./session";
import { Notice, StatusBadge, useT } from "./ui";

type Mutate = (fn: (r: ReviewInput) => ReviewInput) => void;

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
      <h3 className="h2">{title} <span className="text-muted">({count})</span></h3>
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

  return (
    <div className="space-y-6">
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
    </div>
  );
}
