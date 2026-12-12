import "server-only";
import { randomUUID } from "node:crypto";
import { DEFAULT_MODEL } from "@/lib/config";
import { applyVerdicts, assemble, validateRequirements } from "@/lib/domain/classify";
import { ExtractionSchema, VerdictsSchema, type Verdicts } from "@/lib/domain/modelSchema";
import { sentenceAround } from "@/lib/domain/text";
import type { Analysis, Lang, Profile } from "@/lib/domain/types";
import { formatProviderError, generateJson, ProviderError } from "./provider";
import { extractionSystem, VERIFY_SYSTEM } from "./prompt";

const TOTAL_BUDGET_MS = () => Number(process.env.ANALYSIS_BUDGET_MS) || 55_000;
const CALL_TIMEOUT_MS = () => Number(process.env.ANALYSIS_TIMEOUT_MS) || 30_000;

export const modelName = () => process.env.GROQ_MODEL?.trim() || DEFAULT_MODEL;
export const verifyEnabled = () => process.env.GROQ_VERIFY !== "false";

export async function analyze(source: string, profile: Profile, language: Lang): Promise<Analysis> {
  const started = Date.now();
  const remaining = () => TOTAL_BUDGET_MS() - (Date.now() - started);
  const model = modelName();

  /** At most one retry, only for transient failures, inside the overall time budget. */
  async function bounded<T>(run: (timeoutMs: number) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await run(Math.max(1, Math.min(CALL_TIMEOUT_MS(), remaining())));
      } catch (e) {
        if (!(e instanceof ProviderError) || !e.retryable || attempt >= 2 || remaining() < 5_000) throw e;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  // Random delimiter: text inside the request cannot close the data block.
  const tag = `request-${randomUUID().slice(0, 8)}`;
  const extraction = await bounded((timeoutMs) => generateJson({
    model, timeoutMs, schema: ExtractionSchema, system: extractionSystem(profile, language),
    prompt: `<${tag}>\n${source}\n</${tag}>`,
  }));

  const input = { requestId: randomUUID(), source, profile, language, model, extraction };
  const draft = validateRequirements(input);

  let verdicts: Verdicts | null = null;
  let verifierFailed = !verifyEnabled();
  if (draft.findings.length && verifyEnabled()) {
    const items = draft.findings.map((f) => ({
      id: f.id, statement: f.statement, quote: f.evidence.quote,
      sentence: sentenceAround(source, f.evidence.start, f.evidence.end).trim(),
    }));
    try {
      verdicts = await bounded((timeoutMs) => generateJson({
        model, timeoutMs, schema: VerdictsSchema, system: VERIFY_SYSTEM, prompt: JSON.stringify({ items }),
      }));
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      console.warn(`verify skipped: ${formatProviderError(e)}`);
      verifierFailed = true; // Extraction survives, but nothing is promoted to Confirmed.
    }
  }

  const checked = draft.findings.length ? applyVerdicts(draft, verdicts) : draft;
  return assemble(input, checked, verifierFailed && draft.findings.length > 0);
}
