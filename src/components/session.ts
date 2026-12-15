import { buildChecklist, topQuestions } from "@/lib/domain/outputs";
import { readiness } from "@/lib/domain/readiness";
import { risks } from "@/lib/domain/risk";
import { activeFindings, fieldStates } from "@/lib/domain/state";
import { defaultTechStack, emptyReview, type Analysis, type Lang, type ReviewInput, type TechStackConfig } from "@/lib/domain/types";

/** Everything for one analysis. Lives in React memory only. */
export interface Session {
  analysis: Analysis;
  at: number;
  durationMs: number | null;
  review: ReviewInput;
  questionEdits: Record<string, string>;
  briefEdits: Record<string, string>;
  items: Record<string, { checked?: boolean }>;
  techStack: TechStackConfig;
}

export const newSession = (analysis: Analysis, durationMs: number | null): Session => ({
  analysis, at: Date.now(), durationMs, review: emptyReview(),
  questionEdits: {}, briefEdits: {}, items: {}, techStack: defaultTechStack(),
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
    checklist: buildChecklist(view, s.review, states),
  };
}
export type Derived = ReturnType<typeof derive>;
