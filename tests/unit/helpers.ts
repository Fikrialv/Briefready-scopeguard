import { applyVerdicts, assemble, validateRequirements } from "@/lib/domain/classify";
import type { Extraction } from "@/lib/domain/modelSchema";
import { emptyReview, type Lang, type Profile } from "@/lib/domain/types";
import { fieldStates } from "@/lib/domain/state";

/** Runs the deterministic pipeline with a verifier that accepts everything. */
export function run(source: string, extraction: Extraction, profile: Profile = "web", language: Lang = "en") {
  const input = { requestId: "t", source, profile, language, model: "test", extraction };
  const draft = validateRequirements(input);
  const verdicts = { verdicts: draft.findings.map((f) => ({ id: f.id, verdict: "supported" as const, reason: "" })) };
  const analysis = assemble(input, applyVerdicts(draft, verdicts), false);
  const review = emptyReview();
  const states = fieldStates(analysis, review);
  const field = (id: string) => states.find((s) => s.def.id === id)!;
  return { analysis, review, states, field };
}
