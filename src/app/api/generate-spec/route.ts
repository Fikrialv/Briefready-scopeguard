import { NextResponse } from "next/server";
import { SpecEnrichmentSchema } from "@/lib/domain/modelSchema";
import { buildDeterministicSpecBundle, deriveReview, normaliseTechStack } from "@/lib/domain/specRules";
import { formatProviderError, generateJson, ProviderError } from "@/lib/server/provider";
import { modelName } from "@/lib/server/pipeline";
import { STAGE3_SYSTEM, specSynthesisPrompt } from "@/lib/server/prompt";
import { allowRequest } from "@/lib/server/rateLimit";
import { parseSpecRequest } from "@/lib/server/specRequest";
import { validateSpecEnrichment } from "@/lib/server/specSynthesis";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 250_000;
const SPEC_TIMEOUT_MS = () => Number(process.env.SPEC_TIMEOUT_MS) || 35_000;
const SPEC_LIMIT = () => Number(process.env.SPEC_RATE_LIMIT_PER_MINUTE) || 4;

const fail = (code: string, status: number) =>
  NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json")) return fail("bad_request", 415);
  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return fail("input_too_long", 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail("bad_request", 400); }

  const parsed = parseSpecRequest(body);
  if (!parsed.ok) return fail(parsed.code, 400);

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!(await allowRequest(`spec:${ip}`, SPEC_LIMIT()))) return fail("rate_limited", 429);

  const { analysis, review, techStack, language } = parsed.data;
  const derived = deriveReview(analysis, review, language);
  const deterministic = buildDeterministicSpecBundle(derived, normaliseTechStack(techStack));

  // Offline / no-key path: deterministic fallback still produces all 8 Markdown files.
  if (!process.env.GROQ_API_KEY?.trim()) {
    return NextResponse.json({ bundle: deterministic }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const model = modelName();
    const enriched = await generateJson({
      model,
      timeoutMs: SPEC_TIMEOUT_MS(),
      schema: SpecEnrichmentSchema,
      system: STAGE3_SYSTEM,
      prompt: specSynthesisPrompt({
        profile: derived.profile,
        language,
        techStack: normaliseTechStack(techStack),
        skeleton: deterministic.artifacts.map(({ filename, title, content }) => ({ filename, title, content })),
      }),
    });
    const validated = validateSpecEnrichment(deterministic, enriched, derived, model);
    if (!validated) {
      console.warn("spec enrichment rejected: guardrail");
      return NextResponse.json({ bundle: deterministic }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ bundle: validated }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const summary = e instanceof ProviderError ? formatProviderError(e) : "internal";
    console.warn(`spec enrichment fallback: ${summary}`);
    // Never fail generation: provider error / rate limit / timeout returns the deterministic bundle.
    return NextResponse.json({ bundle: deterministic }, { headers: { "Cache-Control": "no-store" } });
  }
}
