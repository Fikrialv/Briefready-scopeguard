"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { fieldsFor } from "@/lib/domain/catalog";
import { resolveSpan } from "@/lib/domain/evidence";
import type { Analysis, Finding, Span } from "@/lib/domain/types";
import { useT } from "./ui";

/** Splits the unchanged source at highlight boundaries; concatenated segments equal the source. */
function segments(source: string, spans: Span[]) {
  const cuts = [...new Set([0, source.length, ...spans.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => ({ start, end: cuts[i + 1], text: source.slice(start, cuts[i + 1]) }));
}

export function SourcePanel({ analysis, spans, active, onAdd }: {
  analysis: Analysis; spans: Span[]; active: Span | null; onAdd: (f: Omit<Finding, "id">) => void;
}) {
  const { t, lang } = useT();
  const box = useRef<HTMLDivElement>(null);
  const fields = useMemo(() => fieldsFor(analysis.profile), [analysis.profile]);
  const [open, setOpen] = useState(true);
  const [phrase, setPhrase] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [field, setField] = useState(fields[0].id);
  const [notFound, setNotFound] = useState(false);
  const parts = segments(analysis.sourceText, active ? [...spans, active] : spans);
  const within = (p: { start: number; end: number }, s: Span) => p.start >= s.start && p.end <= s.end;

  useEffect(() => {
    if (!active) return;
    setOpen(true);
    requestAnimationFrame(() => box.current?.querySelector('mark[data-active="true"]')?.scrollIntoView({ block: "nearest" }));
  }, [active]);

  function captureSelection() {
    const sel = window.getSelection();
    if (!sel?.rangeCount || !box.current) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed || !box.current.contains(range.commonAncestorContainer)) return;
    const before = document.createRange();
    before.selectNodeContents(box.current);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length;
    const raw = range.toString();
    const quote = raw.trim();
    setPhrase(quote);
    setAt(start + raw.indexOf(quote));
    setNotFound(false);
  }

  function add(status: "confirmed" | "unclear") {
    const def = fields.find((f) => f.id === field)!;
    const selected = at !== null && analysis.sourceText.slice(at, at + phrase.length) === phrase ? { quote: phrase, start: at, end: at + phrase.length } : null;
    const span = phrase.trim() ? selected ?? resolveSpan(analysis.sourceText, phrase)?.span : null;
    if (!span) return setNotFound(true);
    // The statement is the client's own words, so nothing is added to them.
    onAdd({ fieldId: def.id, category: def.category, statement: span.quote, status, evidence: span, note: "", flags: [], provenance: "manual" });
    setPhrase(""); setAt(null); setNotFound(false);
  }

  return (
    <details className="card" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="h2 cursor-pointer">{t("original")}</summary>
      <p className="hint mt-1">{t("originalNote")}</p>
      <div ref={box} data-testid="source-text" tabIndex={0} aria-label={t("original")} onMouseUp={captureSelection} onKeyUp={captureSelection} onTouchEnd={captureSelection}
        className="mt-3 max-h-[45vh] overflow-auto rounded-lg border border-line bg-[#fbfcfc] p-3 leading-7 break-words whitespace-pre-wrap">
        {parts.map((p) =>
          spans.some((s) => within(p, s)) || (active && within(p, active))
            ? <mark key={p.start} className="src" data-active={!!active && within(p, active)}>{p.text}</mark>
            : <span key={p.start}>{p.text}</span>,
        )}
      </div>

      <details className="mt-3" open={analysis.mode === "manual" || undefined}>
        <summary className="cursor-pointer text-sm font-semibold text-brand">{t("addFromSource")}</summary>
        <div className="mt-3 space-y-3">
          <div>
            <label htmlFor="phrase" className="label">{t("phrase")}</label>
            <input id="phrase" className="input" value={phrase} onChange={(e) => { setPhrase(e.target.value); setAt(null); setNotFound(false); }} />
            {notFound && <p role="alert" className="mt-1 text-sm text-red-700">{t("phraseNotFound")}</p>}
          </div>
          <div>
            <label htmlFor="field" className="label">{t("decisionField")}</label>
            <select id="field" className="input" value={field} onChange={(e) => setField(e.target.value)}>
              {fields.map((f) => <option key={f.id} value={f.id}>{f.label[lang]}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => add("confirmed")}>{t("addConfirmed")}</button>
            <button type="button" className="btn" onClick={() => add("unclear")}>{t("addUnclear")}</button>
          </div>
        </div>
      </details>
    </details>
  );
}
