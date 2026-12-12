import { fieldsFor, type FieldDef } from "./catalog";
import { INTEGRATION_TERMS, spanIsNegated } from "./text";
import type { Analysis, FieldStatus, Finding, ReviewInput, VagueTerm } from "./types";

export interface FieldState {
  def: FieldDef;
  status: FieldStatus;
  findings: Finding[];
  vague: VagueTerm[];
  critical: boolean;
  conflict: boolean;
  clarification?: string;
  naReason?: "not_mentioned" | "model" | "user";
}

export const UNRESOLVED: FieldStatus[] = ["unclear", "missing", "unreviewed"];

export function activeFindings(a: Analysis, r: ReviewInput): Finding[] {
  return [...a.findings, ...r.manualFindings].filter((f) => !r.dismissed[f.id]);
}

function mentionsIntegration(source: string): boolean {
  return [...source.matchAll(INTEGRATION_TERMS)].some((m) => !spanIsNegated(source, m.index, m.index + m[0].length));
}

export function fieldStates(a: Analysis, r: ReviewInput): FieldState[] {
  const findings = activeFindings(a, r);
  const integrationMentioned =
    mentionsIntegration(a.sourceText) ||
    findings.some((f) => f.fieldId === "integrations" && !f.flags.includes("exclusion"));
  const integrationRequested =
    r.applicabilityOverride.integrations !== false &&
    (integrationMentioned || r.applicabilityOverride.integrations === true || !!r.clarifications.integrations);

  return fieldsFor(a.profile).map((def) => {
    const own = findings.filter((f) => f.fieldId === def.id);
    const vague = a.vagueTerms.filter((v) => v.fieldId === def.id && !r.dismissed[v.id]);
    const clarification = r.clarifications[def.id]?.text;
    const conflict = own.some((f) => f.flags.includes("conflict"));
    const base = { def, findings: own, vague, conflict, clarification, critical: def.critical };

    // Applicability: user decision first, then context. Fields with evidence are always applicable.
    const override = r.applicabilityOverride[def.id];
    let naReason: FieldState["naReason"];
    if (override === false) naReason = "user";
    else if (override !== true && !own.length && !vague.length && !clarification) {
      if (def.appliesWhen && !integrationRequested) naReason = "not_mentioned";
      // The model may only exclude non-critical fields.
      else if (!def.critical && a.applicability[def.id]?.applicable === false) naReason = "model";
    }
    if (naReason) return { ...base, status: "na" as const, naReason };

    let status: FieldStatus;
    if (clarification) status = "clarified";
    else if (conflict || own.some((f) => f.status === "unclear")) status = "unclear";
    else if (own.length) status = "confirmed"; // a stated date stays Confirmed even next to "ASAP"
    else if (vague.length) status = "unclear";
    else if (a.mode === "manual" && !r.markedMissing[def.id]) status = "unreviewed";
    else status = "missing";
    return { ...base, status };
  });
}
