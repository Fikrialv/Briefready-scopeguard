import { z } from "zod";

/** Shapes we accept from the model. Unknown keys (offsets, scores, priorities) are stripped. */
const short = z.string().max(600);

export const ExtractionSchema = z.object({
  requirements: z.array(z.object({
    fieldId: z.string().max(40),
    statement: short.min(1),
    // A missing assessment must never be promoted: fall back to "unresolved".
    assessment: z.enum(["explicit", "unresolved"]).catch("unresolved"),
    quote: z.string().min(1).max(1000),
    occurrence: z.number().int().min(1).max(100).catch(1),
    note: short.catch(""),
    conflictKey: z.string().max(40).catch(""),
  })).max(80),
  vagueTerms: z.array(z.object({
    fieldId: z.string().max(40), quote: z.string().min(1).max(200), occurrence: z.number().int().min(1).max(100).catch(1),
    why: short.catch(""), unresolved: short.catch(""), question: short.catch(""),
  })).max(30),
  dismissedTerms: z.array(z.object({ quote: z.string().max(200), reason: short.catch("") })).max(30),
  fields: z.array(z.object({
    fieldId: z.string().max(40), applicable: z.boolean(), reason: short.catch(""), question: short.catch(""),
  })).max(30),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

export const VerdictsSchema = z.object({
  verdicts: z.array(z.object({
    id: z.string().max(10), verdict: z.enum(["supported", "partial", "unsupported"]), reason: short.catch(""),
  })).max(80),
});
export type Verdicts = z.infer<typeof VerdictsSchema>;

/** Stage 3 Bounded Solutions Architect response: full Markdown for each of the 8 deterministic files. */
export const SpecEnrichmentSchema = z.object({
  artifacts: z.array(z.object({
    filename: z.string().max(60),
    content: z.string().min(1).max(40000),
  })).length(8),
});
export type SpecEnrichment = z.infer<typeof SpecEnrichmentSchema>;
