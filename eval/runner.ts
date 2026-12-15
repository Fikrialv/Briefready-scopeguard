/**
 * ScopeGuard v2.0 evaluation runner.
 *
 * Runs eval/cases.json through:
 *   1. the real ScopeGuard server pipeline (Stage 1 evidence extraction + semantic verification,
 *      deterministic Stage 2 field-state derivation), and
 *   2. the plain single-call LLM baseline (eval/baseline.ts).
 *
 * Writes field-level precision, recall and macro-F1 to eval/results/summary.json.
 *
 * Usage:
 *   npm run eval                     # all 40 cases
 *   npm run eval -- dev              # development split only
 *   npm run eval -- heldout          # held-out split only
 *   npm run eval -- all --out eval/results/summary.json
 *
 * Env:
 *   GROQ_API_KEY (or .env.local)     required for live runs
 *   EVAL_DELAY_MS                    pause between cases (default 15000)
 *   EVAL_CALL_DELAY_MS               pause between calls inside a case (default min(2000, EVAL_DELAY_MS))
 *   EVAL_RETRY_MS                    base backoff for transient failures (default 20000)
 *   EVAL_RETRIES                     retries per failing call (default 2)
 *   EVAL_CASE                        comma-separated case ids for quick probes
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import Module from "node:module";
import { dirname, resolve } from "node:path";
import { manualAnalysis } from "../src/lib/domain/classify";
import { isValidSpan } from "../src/lib/domain/evidence";
import { fieldStates } from "../src/lib/domain/state";
import { emptyReview, type Analysis, type Lang, type Profile } from "../src/lib/domain/types";
import { classifyWithBaseline, BASELINE_PROMPT_VERSION, baselineModelName } from "./baseline";
import { fieldMetrics, type FieldMetrics, type Label } from "./metrics";

// "server-only" is a Next.js build guard; outside Next it must resolve to nothing.
const moduleLoader = Module as unknown as {
  _load: (request: string, ...rest: unknown[]) => unknown;
  __scopeGuardEvalPatched?: boolean;
};
if (!moduleLoader.__scopeGuardEvalPatched) {
  const load = moduleLoader._load;
  moduleLoader._load = function (this: unknown, request: string, ...rest: unknown[]) {
    return request === "server-only" ? {} : load.call(this, request, ...rest);
  };
  moduleLoader.__scopeGuardEvalPatched = true;
}

export interface EvalCase {
  id: string;
  split: string;
  type: string;
  profile: Profile;
  language: Lang;
  text: string;
  confirmed: string[];
  unclear: string[];
  vague: string[];
  forbidden: string;
}

export interface Dataset {
  version: string;
  labelStatus: string;
  cases: EvalCase[];
}

export interface SystemSummary {
  cases: number;
  failed: number;
  precision: number;
  recall: number;
  macroF1: number;
  accuracy: number;
  fieldsEvaluated: number;
  perLabel: FieldMetrics["perLabel"];
  bySplit: Record<string, FieldMetrics>;
  averageLatencyMs: number | null;
  failures: { id: string; error: string }[];
}

export interface ScopeGuardSummary extends SystemSummary {
  evidenceExactRate: number | null;
  vagueRecall: number | null;
  confirmedFieldsNotInLabels: number;
  forbiddenConfirmedStatements: number;
  rejectedFindings: number;
}

export interface EvalSummary {
  schemaVersion: "eval-summary-2.0";
  generatedAt: string;
  split: string;
  model: string;
  baselineModel: string;
  promptVersion: string | null;
  baselinePromptVersion: string;
  dataset: {
    version: string;
    labelStatus: string;
    totalCases: number;
    evaluatedCases: number;
    bySplit: Record<string, number>;
  };
  scopeGuard: ScopeGuardSummary;
  baseline: SystemSummary;
  delta: { precision: number; recall: number; macroF1: number; accuracy: number };
  notes: string[];
  rows: CaseRow[];
}

export interface CaseRow {
  id: string;
  split: string;
  type: string;
  profile: Profile;
  language: Lang;
  status: "ok" | "failed";
  scopeGuard?: { predicted: Record<string, Label>; expected: Record<string, Label>; latencyMs: number };
  baseline?: { predicted: Record<string, Label>; expected: Record<string, Label>; latencyMs: number };
  error?: string;
}

export interface RunOptions {
  cases: EvalCase[];
  split: string;
  datasetVersion?: string;
  datasetLabelStatus?: string;
  outPath?: string;
  delayMs?: number;
  callDelayMs?: number;
  retries?: number;
  retryMs?: number;
  log?: (line: string) => void;
  onlyCaseIds?: string[];
  now?: () => Date;
}

/** Load KEY=VALUE pairs from .env.local without overriding variables already present in the environment. */
export function loadLocalEnv(file = resolve(process.cwd(), ".env.local")): void {
  if (!existsSync(file)) return;
  for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "");
    }
    process.env[key] = value;
  }
}

export function loadDataset(file = resolve(process.cwd(), "eval/cases.json")): Dataset {
  return JSON.parse(readFileSync(file, "utf8")) as Dataset;
}

const sleep = (ms: number) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function errorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; detail?: { status?: unknown }; message?: unknown };
    if (typeof e.code === "string") return e.code;
    if (typeof e.message === "string") return e.message.slice(0, 160);
  }
  return "unknown_error";
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; detail?: { status?: unknown; category?: unknown }; message?: unknown };
    if (typeof e.code === "string") {
      const status = typeof e.detail?.status === "number" ? ` http=${e.detail.status}` : "";
      const category = typeof e.detail?.category === "string" ? ` ${e.detail.category}` : "";
      return `${e.code}${status}${category}`;
    }
    if (typeof e.message === "string") return e.message.slice(0, 200);
  }
  return "unknown_error";
}

function isTransient(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; detail?: { status?: unknown } };
  if (e.code === "quota" || e.code === "timeout" || e.code === "invalid_response") return true;
  return e.code === "provider_error" && typeof e.detail?.status === "number" && e.detail.status >= 500;
}

async function withRetries<T>(
  label: string,
  run: () => Promise<T>,
  opts: { retries: number; retryMs: number; log: (line: string) => void },
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= opts.retries || !isTransient(error)) throw error;
      const wait = opts.retryMs * (attempt + 1);
      opts.log(`  ${label} transient failure (${errorMessage(error)}); retry ${attempt + 1}/${opts.retries} in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }
}

/** Field universe is derived deterministically from the source and profile, independent of either system. */
export function evaluatedFieldIds(c: Pick<EvalCase, "id" | "text" | "profile" | "language">): string[] {
  const manual = manualAnalysis(`eval-${c.id}`, c.text, c.profile, c.language);
  return fieldStates(manual, emptyReview())
    .filter((state) => state.status !== "na")
    .map((state) => state.def.id);
}

export function expectedLabels(c: EvalCase, fieldIds: string[]): Record<string, Label> {
  return Object.fromEntries(fieldIds.map((id) => [
    id,
    c.confirmed.includes(id) ? "confirmed" : c.unclear.includes(id) ? "unclear" : "missing",
  ]));
}

function predictedLabels(analysis: Analysis, fieldIds: string[]): Record<string, Label> {
  const states = new Map(fieldStates(analysis, emptyReview()).map((s) => [s.def.id, s.status]));
  return Object.fromEntries(fieldIds.map((id) => {
    const status = states.get(id);
    const label: Label = status === "confirmed" || status === "clarified" ? "confirmed" : status === "unclear" ? "unclear" : "missing";
    return [id, label];
  }));
}

function toPairs(expected: Record<string, Label>, predicted: Record<string, Label>, fieldIds: string[]): [Label, Label][] {
  return fieldIds.map((id) => [expected[id], predicted[id] ?? "missing"]);
}

function subsetMetrics(byId: Map<string, [Label, Label][]>, ids: string[]): FieldMetrics {
  return fieldMetrics(ids.flatMap((id) => byId.get(id) ?? []));
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export async function runEvaluation(options: RunOptions): Promise<EvalSummary> {
  const { cases, split } = options;
  const log = options.log ?? ((line: string) => console.log(line));
  const delayMs = options.delayMs ?? Number(process.env.EVAL_DELAY_MS ?? 15_000);
  const callDelayMs = options.callDelayMs ?? Math.min(2_000, Number.isFinite(delayMs) ? delayMs : 2_000);
  const retries = options.retries ?? Number(process.env.EVAL_RETRIES ?? 2);
  const retryMs = options.retryMs ?? Number(process.env.EVAL_RETRY_MS ?? 20_000);
  const onlyIds = options.onlyCaseIds?.length
    ? new Set(options.onlyCaseIds)
    : process.env.EVAL_CASE
      ? new Set(process.env.EVAL_CASE.split(",").map((id) => id.trim()).filter(Boolean))
      : null;

  const selected = cases.filter((c) => (split === "all" || c.split === split) && (!onlyIds || onlyIds.has(c.id)));
  if (!selected.length) throw new Error(`No eval cases matched split="${split}"`);

  const { analyze, modelName, verifyEnabled } = await import("../src/lib/server/pipeline");
  const { PROMPT_VERSION } = await import("../src/lib/server/prompt");
  const model = modelName();
  const baselineModel = baselineModelName();

  const scopePairs = new Map<string, [Label, Label][]>();
  const baselinePairs = new Map<string, [Label, Label][]>();
  const rows: CaseRow[] = [];

  let scopeLatencies: number[] = [];
  let baselineLatencies: number[] = [];
  let evidence = 0;
  let exactEvidence = 0;
  let vagueHit = 0;
  let vagueAll = 0;
  let forbidden = 0;
  let unsupported = 0;
  let rejectedCount = 0;

  const retryOpts = { retries, retryMs, log };

  for (let index = 0; index < selected.length; index++) {
    const c = selected[index];
    const fieldIds = evaluatedFieldIds(c);
    const expected = expectedLabels(c, fieldIds);
    const row: CaseRow = { id: c.id, split: c.split, type: c.type, profile: c.profile, language: c.language, status: "failed" };

    const scopeResult = await (async () => {
      const started = Date.now();
      try {
        const analysis = await withRetries(`[${c.id}] scopeGuard`, async () => {
          const result = await analyze(c.text, c.profile, c.language);
          // The pipeline swallows a quota failure of the semantic verifier and marks findings unverified.
          // For a fair evaluation, treat that degraded analysis as transient and retry the whole case.
          if (verifyEnabled() && result.limitations.includes("semantic_check_unavailable")) {
            throw Object.assign(new Error("semantic verification skipped (provider quota)"), { code: "quota" });
          }
          return result;
        }, retryOpts);
        return { analysis, latencyMs: Date.now() - started };
      } catch (error) {
        return { error: errorMessage(error) };
      }
    })();

    if (delayMs > 0 && callDelayMs > 0) await sleep(callDelayMs);

    const baselineResult = await (async () => {
      const started = Date.now();
      try {
        const predicted = await withRetries(
          `[${c.id}] baseline`,
          () => classifyWithBaseline({ text: c.text, profile: c.profile, language: c.language }, { model: baselineModel, fieldIds }),
          retryOpts,
        );
        return { predicted, latencyMs: Date.now() - started };
      } catch (error) {
        return { error: errorMessage(error) };
      }
    })();

    if ("error" in scopeResult || "error" in baselineResult) {
      const parts: string[] = [];
      if ("error" in scopeResult) parts.push(`scopeGuard=${scopeResult.error}`);
      if ("error" in baselineResult) parts.push(`baseline=${baselineResult.error}`);
      row.error = parts.join("; ");
      rows.push(row);
      log(`${c.id} FAILED ${row.error}`);
    } else {
      const { analysis, latencyMs: scopeLatency } = scopeResult;
      const { predicted: baselinePredicted, latencyMs: baselineLatency } = baselineResult;
      const scopePredicted = predictedLabels(analysis, fieldIds);
      const scopePairsForCase = toPairs(expected, scopePredicted, fieldIds);
      const baselinePairsForCase = toPairs(expected, baselinePredicted, fieldIds);

      scopePairs.set(c.id, scopePairsForCase);
      baselinePairs.set(c.id, baselinePairsForCase);
      scopeLatencies.push(scopeLatency);
      baselineLatencies.push(baselineLatency);

      for (const finding of analysis.findings) {
        evidence++;
        if (isValidSpan(c.text, finding.evidence)) exactEvidence++;
      }
      const foundVague = analysis.vagueTerms.map((v) => v.evidence.quote.toLowerCase());
      vagueAll += c.vague.length;
      vagueHit += c.vague.filter((v) => foundVague.some((found) => found.includes(v.toLowerCase()))).length;
      const confirmedFindings = analysis.findings.filter((f) => f.status === "confirmed");
      const invented = c.forbidden ? confirmedFindings.filter((f) => new RegExp(c.forbidden, "i").test(f.statement)) : [];
      const states = fieldStates(analysis, emptyReview());
      const extra = states.filter((s) => s.status === "confirmed" && !c.confirmed.includes(s.def.id)).map((s) => s.def.id);
      forbidden += invented.length;
      unsupported += extra.length;
      rejectedCount += analysis.rejected.length;

      row.status = "ok";
      row.scopeGuard = { predicted: scopePredicted, expected, latencyMs: scopeLatency };
      row.baseline = { predicted: baselinePredicted, expected, latencyMs: baselineLatency };
      rows.push(row);
      log(`${c.id} ok scope=${scopePairsForCase.filter(([e, p]) => e === p).length}/${fieldIds.length} baseline=${baselinePairsForCase.filter(([e, p]) => e === p).length}/${fieldIds.length}`);
    }

    if (index < selected.length - 1 && delayMs > 0) await sleep(delayMs);
  }

  const okRows = rows.filter((r) => r.status === "ok");
  const okIds = okRows.map((r) => r.id);
  const failedRows = rows.filter((r) => r.status === "failed");
  const splitNames = [...new Set(selected.map((c) => c.split))];

  const scopePairsAll = okIds.flatMap((id) => scopePairs.get(id) ?? []);
  const baselinePairsAll = okIds.flatMap((id) => baselinePairs.get(id) ?? []);
  const scopeMetrics = fieldMetrics(scopePairsAll);
  const baselineMetrics = fieldMetrics(baselinePairsAll);

  const casesById = new Map(selected.map((c) => [c.id, c]));
  const bySplit = <T>(build: (ids: string[]) => T): Record<string, T> => Object.fromEntries(
    splitNames.map((name) => [name, build(okIds.filter((id) => casesById.get(id)?.split === name))]),
  );

  const scopeBySplit = bySplit((ids) => subsetMetrics(scopePairs, ids));
  const baselineBySplit = bySplit((ids) => subsetMetrics(baselinePairs, ids));
  const scopeFailures = failedRows
    .filter((r) => r.error?.includes("scopeGuard="))
    .map((r) => ({ id: r.id, error: r.error ?? "failed" }));
  const baselineFailures = failedRows
    .filter((r) => r.error?.includes("baseline="))
    .map((r) => ({ id: r.id, error: r.error ?? "failed" }));

  const scopeGuard: ScopeGuardSummary = {
    cases: okRows.length,
    failed: scopeFailures.length,
    precision: scopeMetrics.precision,
    recall: scopeMetrics.recall,
    macroF1: scopeMetrics.macroF1,
    accuracy: scopeMetrics.accuracy,
    fieldsEvaluated: scopeMetrics.total,
    perLabel: scopeMetrics.perLabel,
    bySplit: scopeBySplit,
    averageLatencyMs: average(scopeLatencies),
    failures: scopeFailures,
    evidenceExactRate: evidence ? exactEvidence / evidence : null,
    vagueRecall: vagueAll ? vagueHit / vagueAll : null,
    confirmedFieldsNotInLabels: unsupported,
    forbiddenConfirmedStatements: forbidden,
    rejectedFindings: rejectedCount,
  };

  const baseline: SystemSummary = {
    cases: okRows.length,
    failed: baselineFailures.length,
    precision: baselineMetrics.precision,
    recall: baselineMetrics.recall,
    macroF1: baselineMetrics.macroF1,
    accuracy: baselineMetrics.accuracy,
    fieldsEvaluated: baselineMetrics.total,
    perLabel: baselineMetrics.perLabel,
    bySplit: baselineBySplit,
    averageLatencyMs: average(baselineLatencies),
    failures: baselineFailures,
  };

  const bySplitCounts: Record<string, number> = {};
  for (const c of selected) bySplitCounts[c.split] = (bySplitCounts[c.split] ?? 0) + 1;

  const summary: EvalSummary = {
    schemaVersion: "eval-summary-2.0",
    generatedAt: (options.now ?? (() => new Date()))().toISOString(),
    split,
    model,
    baselineModel,
    promptVersion: PROMPT_VERSION ?? null,
    baselinePromptVersion: BASELINE_PROMPT_VERSION,
    dataset: {
      version: options.datasetVersion ?? "",
      labelStatus: options.datasetLabelStatus ?? "",
      totalCases: selected.length,
      evaluatedCases: okRows.length,
      bySplit: bySplitCounts,
    },
    scopeGuard,
    baseline,
    delta: {
      precision: scopeMetrics.precision - baselineMetrics.precision,
      recall: scopeMetrics.recall - baselineMetrics.recall,
      macroF1: scopeMetrics.macroF1 - baselineMetrics.macroF1,
      accuracy: scopeMetrics.accuracy - baselineMetrics.accuracy,
    },
    notes: [
      "Field-level proxy: each field is scored confirmed/unclear/missing against synthetic labels.",
      "Labels in eval/cases.json were AI-drafted and have not been human-reconciled; the held-out split is not independent.",
      "ScopeGuard metrics come from the real /api pipeline functions (extraction + semantic verification + deterministic derivation).",
      "Baseline metrics come from one plain LLM call classifying every field with no quote grounding, verifier or derived rules.",
    ],
    rows,
  };

  if (options.outPath) {
    const target = resolve(process.cwd(), options.outPath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(summary, null, 2) + "\n");
    log(`Saved ${target}`);
  }

  return summary;
}

interface CliOptions {
  split: string;
  outPath: string;
  caseIds?: string[];
}

function parseCli(argv: string[]): CliOptions {
  const options: CliOptions = { split: "all", outPath: "eval/results/summary.json" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out") {
      options.outPath = argv[++i] ?? options.outPath;
    } else if (arg === "--case") {
      options.caseIds = (argv[++i] ?? "").split(",").map((id) => id.trim()).filter(Boolean);
    } else if (arg === "--delay") {
      process.env.EVAL_DELAY_MS = argv[++i] ?? "0";
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.split = arg;
    }
  }
  if (!["all", "dev", "heldout"].includes(options.split)) {
    throw new Error(`Unknown split "${options.split}" (expected dev, heldout or all)`);
  }
  return options;
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  loadLocalEnv();
  const options = parseCli(argv);
  const dataset = loadDataset();
  const started = Date.now();
  const summary = await runEvaluation({
    cases: dataset.cases,
    split: options.split,
    datasetVersion: dataset.version,
    datasetLabelStatus: dataset.labelStatus,
    outPath: options.outPath,
    onlyCaseIds: options.caseIds,
  });
  const target = resolve(process.cwd(), options.outPath);

  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
  console.log(`\nSplit: ${summary.split} (${summary.dataset.evaluatedCases}/${summary.dataset.totalCases} cases, ${Math.round((Date.now() - started) / 1000)}s)`);
  console.log(`ScopeGuard  precision=${pct(summary.scopeGuard.precision)} recall=${pct(summary.scopeGuard.recall)} macroF1=${pct(summary.scopeGuard.macroF1)} failed=${summary.scopeGuard.failed}`);
  console.log(`Baseline    precision=${pct(summary.baseline.precision)} recall=${pct(summary.baseline.recall)} macroF1=${pct(summary.baseline.macroF1)} failed=${summary.baseline.failed}`);
  console.log(`Saved ${target}`);
}

const invokedPath = process.argv[1]?.replace(/\\/g, "/") ?? "";
if (/\/(?:eval\/)?runner\.(?:ts|mts|js|mjs)$/.test(invokedPath)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
