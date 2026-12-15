import {
  SPEC_FILENAMES, SPEC_META, countTechDefaults, type DerivedReview, type SpecFilename,
} from "@/lib/domain/specRules";
import type { SpecArtifact, SpecBundle } from "@/lib/domain/types";
import type { SpecEnrichment } from "@/lib/domain/modelSchema";
import { STAGE1_ROLE, STAGE2_ROLE, STAGE3_ROLE } from "./prompt";

function factLines(content: string): string[] {
  return content.split("\n").map((l) => l.trim()).filter((l) => /\[(CONFIRMED|CLARIFIED)\]/.test(l));
}

function untaggedBullets(content: string): string[] {
  let inCode = false;
  const out: string[] = [];
  for (const line of content.split("\n")) {
    if (line.trim().startsWith("```")) { inCode = !inCode; continue; }
    if (inCode) continue;
    if (/^\s*[-*]\s+/.test(line) && !/\[(CONFIRMED|CLARIFIED|TECH-DEFAULT)\]/.test(line)) out.push(line);
  }
  return out;
}

function sameMultiset(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}

/**
 * Deterministic post-check for Stage 3 LLM enrichment.
 * Rejects any output that drops/rewords confirmed or clarified facts, adds new
 * "confirmed" claims, or leaves requirement/decision bullets untagged.
 */
export function validateSpecEnrichment(
  skeleton: SpecBundle,
  enrichment: SpecEnrichment,
  review: DerivedReview,
  model: string,
): SpecBundle | null {
  if (enrichment.artifacts.length !== SPEC_FILENAMES.length) return null;
  const byName = new Map<string, string>();
  for (const a of enrichment.artifacts) {
    if (!(SPEC_FILENAMES as readonly string[]).includes(a.filename)) return null;
    if (byName.has(a.filename)) return null;
    byName.set(a.filename, a.content);
  }
  if (byName.size !== SPEC_FILENAMES.length) return null;

  const skeletonByName = new Map(skeleton.artifacts.map((a) => [a.filename, a.content]));
  const artifacts: SpecArtifact[] = [];
  for (const filename of SPEC_FILENAMES) {
    const content = byName.get(filename);
    const original = skeletonByName.get(filename);
    if (!content || !original) return null;
    if (!content.trimStart().startsWith("# ")) return null;
    if (!sameMultiset(factLines(original), factLines(content))) return null;
    if (untaggedBullets(content).length) return null;
    if (filename === "00-SCOPE-AND-RISKS.md") {
      if (!review.risks.every((r) => content.includes(r.ruleId))) return null;
    }
    if (filename === "AGENTS.md" || filename === "00-SCOPE-AND-RISKS.md") {
      if (!content.includes(STAGE1_ROLE) || !content.includes(STAGE2_ROLE) || !content.includes(STAGE3_ROLE)) return null;
    }
    artifacts.push({
      filename: filename as SpecFilename,
      title: SPEC_META[filename as SpecFilename].title,
      category: SPEC_META[filename as SpecFilename].category,
      content,
      unverifiedCount: countTechDefaults(content),
    });
  }
  return {
    artifacts,
    unverifiedCount: artifacts.reduce((n, a) => n + a.unverifiedCount, 0),
    generator: "ai",
    model,
  };
}
