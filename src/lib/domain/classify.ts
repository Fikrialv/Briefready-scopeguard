import { fieldsFor } from "./catalog";
import { isDateRangePair, resolveSpan } from "./evidence";
import * as T from "./text";
import type { Analysis, Finding, Flag, Lang, Limitation, Profile, RejectReason, RejectedFinding, VagueTerm } from "./types";
import { containsVagueTerm, ruleVagueTerms } from "./vague";
import type { Extraction, Verdicts } from "./modelSchema";

interface Input {
  requestId: string; source: string; profile: Profile; language: Lang; model: string;
  extraction: Extraction;
}

export interface Draft { findings: Finding[]; rejected: RejectedFinding[]; }

/** Step 1: deterministic evidence and meaning checks. Output is a candidate list. */
export function validateRequirements({ source, profile, extraction }: Input): Draft {
  const fields = new Map(fieldsFor(profile).map((f) => [f.id, f]));
  const findings: Finding[] = [];
  const rejected: RejectedFinding[] = [];
  const seen = new Set<string>();

  extraction.requirements.forEach((r, i) => {
    const id = `R${i + 1}`;
    const reject = (reason: RejectReason) =>
      rejected.push({ id, fieldId: r.fieldId, statement: r.statement, claimedQuote: r.quote, reason });

    const field = fields.get(r.fieldId);
    if (!field) return reject("unknown_field");
    const found = resolveSpan(source, r.quote, r.occurrence);
    if (!found) return reject("quote_not_found");
    const { span, all } = found;
    const sentence = T.sentenceAround(source, span.start, span.end);

    const quoted = T.numbersIn(span.quote);
    // "1" is skipped: articles ("a", "one", "se-") are routinely rendered as 1.
    if ([...T.numbersIn(r.statement)].some((n) => n !== 1 && !quoted.has(n))) return reject("number_not_in_quote");
    if (T.inventedConcept(r.statement, sentence)) return reject("concept_not_in_source");

    const flags: Flag[] = [];
    const negated = T.spanIsNegated(source, span.start, span.end);
    if (negated && !T.statementHasNegation(r.statement)) return reject("negation_lost");
    if (negated) flags.push("negation", "exclusion");
    if (T.hasCondition(sentence)) flags.push("condition");
    if (T.hasHedge(sentence)) flags.push("hedge");
    // "No login or payments" excludes both; only a positive "A or B" leaves a choice open.
    if (!negated && T.hasAlternative(span.quote)) flags.push("alternative");
    if (containsVagueTerm(r.statement)) flags.push("vague");
    if (r.conflictKey) flags.push("conflict");
    if (all.length > 1) {
      flags.push("repeated_phrase");
      // If the same words mean different things elsewhere, do not pick one silently.
      if (all.some((s) => T.spanIsNegated(source, s.start, s.end) !== negated)) flags.push("conflict");
    }

    const key = `${field.id}|${span.start}|${span.end}|${r.statement.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);

    const downgrade: Flag[] = ["condition", "hedge", "alternative", "vague", "conflict"];
    findings.push({
      id, fieldId: field.id, category: field.category, statement: r.statement, note: r.note,
      evidence: span, flags, conflictKey: r.conflictKey || undefined, provenance: "original",
      status: r.assessment === "explicit" && !flags.some((f) => downgrade.includes(f)) ? "confirmed" : "unclear",
    });
  });

  markValueConflicts(findings, source);
  return { findings, rejected };
}

/** Two different dates or page counts for one field stay unresolved, even if the model missed it. */
function markValueConflicts(findings: Finding[], source = "") {
  const conflict = (group: Finding[], values: (f: Finding) => (string | number)[]) => {
    const distinct = new Set(group.flatMap(values));
    if (distinct.size < 2) return;
    // A single finding that states both ("between 1 May and 3 May") is a range, not a contradiction.
    if (group.some((f) => new Set(values(f)).size === distinct.size)) return;
    for (const f of group.filter((g) => values(g).length)) {
      if (!f.flags.includes("conflict")) f.flags.push("conflict");
      f.status = "unclear";
      f.conflictKey ??= `auto-${f.fieldId}`;
    }
  };
  const positive = findings.filter((f) => !f.flags.includes("exclusion"));
  const deadlines = positive.filter((f) => f.fieldId === "deadline");
  // "mulai 10 Jan ... selesai 20 Feb" / "start Jan 10, finish Feb 20" is one range, not a conflict.
  const dateRange =
    deadlines.length === 2 &&
    deadlines.every((f) => T.datesIn(f.evidence.quote).length === 1) &&
    isDateRangePair(source, deadlines[0].evidence, deadlines[1].evidence);
  if (!dateRange) conflict(deadlines, (f) => T.datesIn(f.evidence.quote));
  conflict(
    positive.filter((f) => ["pages", "screens"].includes(f.fieldId) && /page|screen|halaman|layar/i.test(f.evidence.quote)),
    (f) => [...T.numbersIn(f.evidence.quote)],
  );
}

/** Step 2: apply the semantic verdicts. A matching quote alone is never enough for Confirmed. */
export function applyVerdicts(draft: Draft, verdicts: Verdicts | null): Draft {
  const byId = new Map(verdicts?.verdicts.map((v) => [v.id, v]) ?? []);
  const findings: Finding[] = [];
  const rejected = [...draft.rejected];
  for (const f of draft.findings) {
    const v = byId.get(f.id);
    if (v?.verdict === "unsupported") {
      rejected.push({ id: f.id, fieldId: f.fieldId, statement: f.statement, claimedQuote: f.evidence.quote, reason: "not_supported" });
    } else if (!v) {
      findings.push({ ...f, status: "unclear", flags: [...f.flags, "unverified"] });
    } else if (v.verdict === "partial") {
      findings.push({ ...f, status: "unclear", flags: [...f.flags, "partial_support"], note: v.reason || f.note });
    } else {
      findings.push(f);
    }
  }
  return { findings, rejected };
}

/** Step 3: assemble the trusted analysis. Missing fields are derived later, never taken from the model. */
export function assemble(input: Input, draft: Draft, verifierFailed: boolean): Analysis {
  const { source, language, profile, extraction } = input;
  const fieldIds = new Set(fieldsFor(profile).map((f) => f.id));

  const vague: Omit<VagueTerm, "id">[] = [];
  for (const v of extraction.vagueTerms) {
    const found = resolveSpan(source, v.quote, v.occurrence);
    if (!found || !fieldIds.has(v.fieldId)) continue;
    if (vague.some((o) => o.evidence.start === found.span.start && o.evidence.end === found.span.end)) continue;
    vague.push({ fieldId: v.fieldId, evidence: found.span, why: v.why, unresolved: v.unresolved, question: v.question, detectedBy: "model" });
  }
  const dismissed = extraction.dismissedTerms.flatMap((d) => resolveSpan(source, d.quote)?.all ?? []);
  const rules = ruleVagueTerms(source, language, [...vague.map((v) => v.evidence), ...dismissed])
    .filter((v) => fieldIds.has(v.fieldId));
  const vagueTerms = [...vague, ...rules]
    .sort((a, c) => a.evidence.start - c.evidence.start)
    .map((v, i) => ({ ...v, id: `V${i + 1}` }));

  const applicability: Analysis["applicability"] = {};
  const questionDrafts: Record<string, string> = {};
  for (const f of extraction.fields) {
    if (!fieldIds.has(f.fieldId)) continue;
    applicability[f.fieldId] = { applicable: f.applicable, reason: f.reason };
    // A drafted question may not smuggle in a feature the client never mentioned.
    if (f.question && !T.inventedConcept(f.question, source)) questionDrafts[f.fieldId] = f.question;
  }

  const limitations: Limitation[] = [];
  if (!draft.findings.length) limitations.push("no_requirements");
  if (verifierFailed) limitations.push("semantic_check_unavailable");

  return {
    requestId: input.requestId, profile, language, sourceText: source, mode: "ai", model: input.model,
    findings: draft.findings, rejected: draft.rejected, vagueTerms, applicability, questionDrafts, limitations,
  };
}

export function manualAnalysis(requestId: string, source: string, profile: Profile, language: Lang): Analysis {
  const vagueTerms = ruleVagueTerms(source, language, [])
    .filter((v) => fieldsFor(profile).some((f) => f.id === v.fieldId))
    .map((v, i) => ({ ...v, id: `V${i + 1}` }));
  return {
    requestId, profile, language, sourceText: source, mode: "manual", model: "", findings: [], rejected: [],
    vagueTerms, applicability: {}, questionDrafts: {}, limitations: ["manual_mode"],
  };
}
