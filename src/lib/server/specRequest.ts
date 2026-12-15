import { z } from "zod";
import { isValidSpan } from "@/lib/domain/evidence";
import {
  CATEGORIES, type Analysis, type ReviewInput, type TechStackConfig,
} from "@/lib/domain/types";

const short = z.string().max(1000);

const SpanSchema = z.object({
  quote: z.string().min(1).max(1000),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
});

const FindingSchema = z.object({
  id: z.string().max(80),
  fieldId: z.string().max(40),
  category: z.enum(CATEGORIES),
  statement: z.string().max(1000),
  status: z.enum(["confirmed", "unclear"]),
  evidence: SpanSchema,
  note: z.string().max(1000),
  flags: z.array(z.enum([
    "negation", "condition", "hedge", "alternative", "conflict", "vague",
    "unverified", "partial_support", "repeated_phrase", "exclusion",
  ])).max(20),
  conflictKey: z.string().max(80).optional(),
  provenance: z.enum(["original", "manual"]),
});

const VagueTermSchema = z.object({
  id: z.string().max(80),
  fieldId: z.string().max(40),
  evidence: SpanSchema,
  why: short,
  unresolved: short,
  question: short,
  detectedBy: z.enum(["model", "rule"]),
});

const AnalysisSchema = z.object({
  requestId: z.string().max(100),
  profile: z.enum(["web", "uiux", "general"]),
  language: z.enum(["en", "id"]),
  sourceText: z.string().max(8000),
  mode: z.enum(["ai", "manual"]),
  findings: z.array(FindingSchema).max(200),
  rejected: z.array(z.object({
    id: z.string().max(80),
    fieldId: z.string().max(40),
    statement: z.string().max(1000),
    claimedQuote: z.string().max(1000),
    reason: z.enum(["quote_not_found", "unknown_field", "number_not_in_quote", "concept_not_in_source", "negation_lost", "not_supported"]),
  })).max(200),
  vagueTerms: z.array(VagueTermSchema).max(200),
  applicability: z.record(z.string().max(40), z.object({ applicable: z.boolean(), reason: short })),
  questionDrafts: z.record(z.string().max(40), z.string().max(1000)),
  limitations: z.array(z.enum(["no_requirements", "semantic_check_unavailable", "manual_mode"])).max(10),
  model: z.string().max(120),
});

const ReviewSchema = z.object({
  clarifications: z.record(z.string().max(40), z.object({ text: z.string().max(1000) })),
  applicabilityOverride: z.record(z.string().max(40), z.boolean()),
  dismissed: z.record(z.string().max(80), z.literal(true)),
  manualFindings: z.array(FindingSchema).max(100),
  markedMissing: z.record(z.string().max(40), z.literal(true)),
});

const TechStackSchema = z.object({
  frontend: z.string().min(1).max(120),
  backend: z.string().min(1).max(120),
  database: z.string().min(1).max(120),
  auth: z.string().min(1).max(120),
  integrations: z.array(z.string().min(1).max(80)).max(20),
  deployment: z.string().min(1).max(120),
});

export const SpecRequestSchema = z.object({
  analysis: AnalysisSchema,
  review: ReviewSchema,
  techStack: TechStackSchema,
  language: z.enum(["en", "id"]),
});

export type SpecRequestData = {
  analysis: Analysis;
  review: ReviewInput;
  techStack: TechStackConfig;
  language: "en" | "id";
};

/** Validate the spec request and re-verify every evidence span against the immutable source. */
export function parseSpecRequest(body: unknown): { ok: true; data: SpecRequestData } | { ok: false; code: "bad_request" } {
  const parsed = SpecRequestSchema.safeParse(body);
  if (!parsed.success) return { ok: false, code: "bad_request" };
  const data = parsed.data as SpecRequestData;
  const source = data.analysis.sourceText;
  const allFindings = [...data.analysis.findings, ...data.review.manualFindings];
  if (allFindings.some((f) => !isValidSpan(source, f.evidence))) return { ok: false, code: "bad_request" };
  if (data.analysis.vagueTerms.some((v) => !isValidSpan(source, v.evidence))) return { ok: false, code: "bad_request" };
  return { ok: true, data };
}
