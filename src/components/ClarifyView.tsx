"use client";
import { useState } from "react";
import { UNRESOLVED } from "@/lib/domain/state";
import type { ReviewInput } from "@/lib/domain/types";
import type { Derived, Session } from "./session";
import { CopyButton, useT } from "./ui";

function Answer({ fieldId, onSave }: { fieldId: string; onSave: (fieldId: string, text: string) => void }) {
  const { t } = useT();
  const [text, setText] = useState("");
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm font-semibold text-brand">{t("saveAnswer")}</summary>
      <label htmlFor={`a-${fieldId}`} className="label mt-2">{t("answerLabel")}</label>
      <textarea id={`a-${fieldId}`} className="input" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="btn mt-2" disabled={!text.trim()} onClick={() => { onSave(fieldId, text.trim()); setText(""); }}>{t("saveAnswer")}</button>
    </details>
  );
}

export function ClarifyView({ session, d, mutate, update }: {
  session: Session; d: Derived; mutate: (fn: (r: ReviewInput) => ReviewInput) => void; update: (fn: (s: Session) => Session) => void;
}) {
  const { t, lang } = useT();
  const [other, setOther] = useState("");
  const save = (fieldId: string, text: string) => mutate((r) => ({ ...r, clarifications: { ...r.clarifications, [fieldId]: { text } } }));
  const shown = new Set(d.questions.map((q) => q.fieldId));
  const rest = d.states.filter((s) => UNRESOLVED.includes(s.status) && !shown.has(s.def.id));
  const recorded = Object.entries(session.review.clarifications);

  return (
    <section id="questions-section" aria-labelledby="questions-heading" className="space-y-4 border-t border-line pt-6">
      <header>
        <h2 id="questions-heading" className="h2">{t("topQuestions")}</h2>
        <p className="hint">{t("topQuestionsHelp")}</p>
      </header>
      {!d.questions.length ? <p className="card">{t("noQuestions")}</p> : (
        <>
          <div className="flex flex-wrap gap-2">
            <CopyButton primary disabled={!session.reviewed} label={t("copyQuestions")} text={() => d.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n")} />
          </div>
          <ol className="space-y-3">
            {d.questions.map((q) => (
              <li key={q.fieldId} className="card" data-testid="question">
                <p className="text-xs font-bold tracking-wide text-muted uppercase">#{q.rank} · {q.decision} · {t("priority")} {q.priority}</p>
                <textarea aria-label={`${t("question")} ${q.rank}`} className="input mt-2 field-sizing-content" rows={2} value={q.text}
                  onChange={(e) => update((s) => ({ ...s, questionEdits: { ...s.questionEdits, [q.fieldId]: e.target.value } }))} />
                <p className="hint mt-1"><span className="font-semibold">{t("reasonLabel")}: </span>{q.reason}</p>
                <div className="mt-2 flex flex-wrap gap-2"><CopyButton quiet disabled={!session.reviewed} label={t("copy")} text={() => q.text} /></div>
                <Answer fieldId={q.fieldId} onSave={save} />
              </li>
            ))}
          </ol>
        </>
      )}

      {rest.length > 0 && (
        <section className="card">
          <label htmlFor="other" className="label">{t("allOpen")}</label>
          <select id="other" className="input" value={other} onChange={(e) => setOther(e.target.value)}>
            <option value="">—</option>
            {rest.map((s) => <option key={s.def.id} value={s.def.id}>{s.def.label[lang]}</option>)}
          </select>
          {rest.some((s) => s.def.id === other) && <Answer key={other} fieldId={other} onSave={(f, x) => { save(f, x); setOther(""); }} />}
        </section>
      )}

      {recorded.length > 0 && (
        <section>
          <h3 className="text-base font-bold tracking-tight">{t("clarifications")}</h3>
          <p className="hint">{t("clarificationsHelp")}</p>
          <ul className="mt-2 space-y-2">
            {recorded.map(([id, c]) => (
              <li key={id} className="card flex flex-wrap items-start justify-between gap-2" data-testid="clarification">
                <div className="min-w-0"><p className="font-semibold">{d.states.find((s) => s.def.id === id)?.def.label[lang]}</p><p className="break-words">{c.text}</p></div>
                <button type="button" className="btn" onClick={() => mutate((r) => { const next = { ...r.clarifications }; delete next[id]; return { ...r, clarifications: next }; })}>{t("undo")}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
