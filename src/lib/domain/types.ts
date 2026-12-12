export type Profile = "web" | "uiux" | "general";
export type Lang = "en" | "id";

export type Category =
  | "objective" | "deliverables" | "pages" | "features" | "constraints" | "timeline"
  | "budget" | "responsibilities" | "content_ownership" | "acceptance" | "technical";

/** Weight groups used by the readiness score. */
export type Group =
  | "objective" | "scope" | "functional" | "timeline" | "budget"
  | "responsibilities" | "acceptance" | "constraints";

export interface Span {
  quote: string;
  /** UTF-16 code-unit offsets into the unchanged source: source.slice(start, end) === quote */
  start: number;
  end: number;
}

export type Flag =
  | "negation" | "condition" | "hedge" | "alternative" | "conflict" | "vague"
  | "unverified" | "partial_support" | "repeated_phrase" | "exclusion";

export type Provenance = "original" | "manual";

export interface Finding {
  id: string;
  fieldId: string;
  category: Category;
  statement: string;
  status: "confirmed" | "unclear";
  evidence: Span;
  note: string;
  flags: Flag[];
  conflictKey?: string;
  /** "original": found by the analysis. "manual": the user selected the source text. */
  provenance: Provenance;
}

export type RejectReason =
  | "quote_not_found" | "unknown_field" | "number_not_in_quote" | "concept_not_in_source"
  | "negation_lost" | "not_supported";

export interface RejectedFinding {
  id: string;
  fieldId: string;
  statement: string;
  claimedQuote: string;
  reason: RejectReason;
}

export interface VagueTerm {
  id: string;
  fieldId: string;
  evidence: Span;
  why: string;
  unresolved: string;
  question: string;
  /** "model": contextual detection. "rule": word-list backstop, not context-checked by the model. */
  detectedBy: "model" | "rule";
}

export interface Analysis {
  requestId: string;
  profile: Profile;
  language: Lang;
  sourceText: string;
  mode: "ai" | "manual";
  findings: Finding[];
  rejected: RejectedFinding[];
  vagueTerms: VagueTerm[];
  /** Model/context view of whether a field applies. The user can override. */
  applicability: Record<string, { applicable: boolean; reason: string }>;
  questionDrafts: Record<string, string>;
  limitations: Limitation[];
  model: string;
}

export type Limitation = "no_requirements" | "semantic_check_unavailable" | "manual_mode";

export type FieldStatus = "confirmed" | "unclear" | "missing" | "clarified" | "na" | "unreviewed";

export interface Clarification { text: string; }

export interface ReviewInput {
  clarifications: Record<string, Clarification>;
  /** true = user says the field applies; false = reviewed "not applicable" */
  applicabilityOverride: Record<string, boolean>;
  dismissed: Record<string, true>;
  manualFindings: Finding[];
  /** Fields the user checked by hand and found absent (manual mode). */
  markedMissing: Record<string, true>;
}

export const emptyReview = (): ReviewInput => ({
  clarifications: {}, applicabilityOverride: {}, dismissed: {}, manualFindings: [], markedMissing: {},
});
