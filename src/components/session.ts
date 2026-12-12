import type { ChecklistItem } from "@/lib/domain/outputs";
import { buildBrief, buildChecklist, topQuestions } from "@/lib/domain/outputs";
import { readiness } from "@/lib/domain/readiness";
import { risks } from "@/lib/domain/risk";
import { activeFindings, fieldStates } from "@/lib/domain/state";
import { emptyReview, type Analysis, type Lang, type ReviewInput } from "@/lib/domain/types";

export interface ManualItem { id: string; title: string; description: string; }

/** Everything for one analysis. Lives in React memory only. */
export interface Session {
  analysis: Analysis;
  at: number;
  review: ReviewInput;
  brief: { text: string; base: string } | null;
  items: Record<string, { checked?: boolean; title?: string; description?: string; removed?: boolean }>;
  manualItems: ManualItem[];
  questionEdits: Record<string, string>;
  reviewed: boolean;
}

export const newSession = (analysis: Analysis): Session => ({
  analysis, at: Date.now(), review: emptyReview(), brief: null, items: {}, manualItems: [], questionEdits: {}, reviewed: false,
});

export function derive(s: Session, lang: Lang) {
  const same = lang === s.analysis.language;
  // Interface language drives headings and templates; AI-written text stays as generated.
  const view: Analysis = {
    ...s.analysis, language: lang,
    questionDrafts: same ? s.analysis.questionDrafts : {},
    vagueTerms: same ? s.analysis.vagueTerms : s.analysis.vagueTerms.map((v) => ({ ...v, question: "" })),
  };
  const states = fieldStates(view, s.review);
  const findings = activeFindings(view, s.review);
  const hasContent = findings.length > 0 || Object.keys(s.review.clarifications).length > 0;
  const q = topQuestions(view, states);
  return {
    states, findings,
    readiness: readiness(states, view.profile, hasContent && !states.some((x) => x.status === "unreviewed")),
    risks: risks(states, view.profile, hasContent),
    questions: q.questions.map((x) => ({ ...x, text: s.questionEdits[x.fieldId] ?? x.text })),
    ranked: q.ranked,
    graphError: q.graphError,
    brief: buildBrief(view, s.review, states),
    checklist: buildChecklist(view, s.review, states),
  };
}
export type Derived = ReturnType<typeof derive>;

export function visibleItems(s: Session, items: ChecklistItem[]) {
  return items
    .filter((i) => !s.items[i.id]?.removed)
    .map((i) => ({ ...i, ...s.items[i.id], title: s.items[i.id]?.title ?? i.title, description: s.items[i.id]?.description ?? i.description, checked: !!s.items[i.id]?.checked }));
}
