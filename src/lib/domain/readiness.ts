import { WEIGHTS } from "./catalog";
import { UNRESOLVED, type FieldState } from "./state";
import type { Group, Profile } from "./types";

export const READINESS_VERSION = "readiness-1.0";

export type ReadinessStatus = "ready" | "needs_clarification" | "blocked" | "not_assessed";

export interface Readiness {
  status: ReadinessStatus;
  /** Unrounded 0..100, or null when not assessed. Documentation coverage, not success likelihood. */
  score: number | null;
  groups: { group: Group; weight: number; score: number; fields: number }[];
  blockers: FieldState[];
  heuristic: boolean;
}

export function readiness(states: FieldState[], profile: Profile, hasContent: boolean): Readiness {
  const applicable = states.filter((s) => s.status !== "na");
  const heuristic = profile !== "web";
  if (!hasContent || !applicable.length) return { status: "not_assessed", score: null, groups: [], blockers: [], heuristic };

  const value = (s: FieldState) => (s.status === "confirmed" || s.status === "clarified" ? 1 : s.status === "unclear" ? 0.5 : 0);
  const groups = (Object.keys(WEIGHTS) as Group[]).flatMap((group) => {
    const own = applicable.filter((s) => s.def.group === group);
    if (!own.length) return [];
    return [{ group, weight: WEIGHTS[group], score: own.reduce((n, s) => n + value(s), 0) / own.length, fields: own.length }];
  });
  const total = groups.reduce((n, g) => n + g.weight, 0);
  const score = (100 * groups.reduce((n, g) => n + g.weight * g.score, 0)) / total;
  const blockers = applicable.filter((s) => s.critical && UNRESOLVED.includes(s.status));
  const status = blockers.length ? "blocked" : score >= 80 ? "ready" : "needs_clarification";
  return { status, score, groups, blockers, heuristic };
}
