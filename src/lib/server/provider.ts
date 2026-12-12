import "server-only";
import { z } from "zod";

export type ProviderCode = "config_missing" | "config_invalid" | "timeout" | "quota" | "provider_error" | "invalid_response" | "refused";

export interface ProviderErrorDetail {
  category: string;
  status?: number;
  providerCode?: string;
  providerType?: string;
  message?: string;
}

export class ProviderError extends Error {
  constructor(
    public code: ProviderCode,
    public retryable = false,
    public detail?: ProviderErrorDetail,
  ) {
    super(code);
  }
}

/** Formats a ProviderError into a safe, single-line log string without user text or API keys. */
export function formatProviderError(err: ProviderError): string {
  const d = err.detail;
  if (!d) return err.code;
  const parts = [d.category];
  if (d.status !== undefined) parts.push(`http=${d.status}`);
  if (d.providerCode) parts.push(`provider_code=${d.providerCode}`);
  if (d.message) parts.push(`msg=${JSON.stringify(d.message)}`);
  return `${err.code} [${parts.join(" ")}]`;
}

const DROP = new Set(["$schema", "maxLength", "minLength", "maxItems", "minItems", "minimum", "maximum"]);
function providerSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(providerSchema);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(Object.entries(node).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, providerSchema(v)]));
}

const MAX_COMPLETION_TOKENS = 8192;
const isGptOssModel = (model: string) => /^(openai\/)?gpt-oss/i.test(model);

function sanitizeMessage(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/gsk_[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, 240) : undefined;
}

function classifyHttpError(status: number, rawBody: string): { code: ProviderCode; retryable: boolean; detail: ProviderErrorDetail } {
  let errObj: { message?: unknown; type?: unknown; code?: unknown } | undefined;
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: unknown; type?: unknown; code?: unknown } };
    if (parsed && typeof parsed.error === "object" && parsed.error !== null) errObj = parsed.error;
  } catch {
    // Non-JSON error body from upstream/proxy; fall back to status classification.
  }

  const providerCode = typeof errObj?.code === "string" ? errObj.code : undefined;
  const providerType = typeof errObj?.type === "string" ? errObj.type : undefined;
  const message = sanitizeMessage(errObj?.message) ?? sanitizeMessage(rawBody);
  const baseDetail: ProviderErrorDetail = { category: "provider_http_error", status, providerCode, providerType, message };

  if (status === 429 || providerCode === "rate_limit_exceeded" || providerCode === "insufficient_quota") {
    return { code: "quota", retryable: false, detail: { ...baseDetail, category: "rate_limit" } };
  }

  if (status === 401 || status === 403 || providerCode === "invalid_api_key" || providerType === "authentication_error") {
    return { code: "config_invalid", retryable: false, detail: { ...baseDetail, category: "invalid_api_key" } };
  }

  const modelProblem =
    status === 404 ||
    providerCode === "model_not_found" ||
    providerCode === "model_decommissioned" ||
    (!!message && /model.*(not found|does not exist|not supported|decommissioned|invalid)|does not support.*json_schema/i.test(message));
  if (modelProblem) {
    return { code: "config_invalid", retryable: false, detail: { ...baseDetail, category: "unsupported_model" } };
  }

  if (status === 400 && providerCode === "json_validate_failed") {
    return { code: "invalid_response", retryable: true, detail: { ...baseDetail, category: "json_validate_failed" } };
  }

  if (status === 400 || status === 422) {
    return { code: "provider_error", retryable: false, detail: { ...baseDetail, category: "invalid_request_payload" } };
  }

  if (status >= 500) {
    return { code: "provider_error", retryable: true, detail: { ...baseDetail, category: "provider_server_error" } };
  }

  return { code: "provider_error", retryable: false, detail: baseDetail };
}

/** One structured Groq call. No tools are declared, so the model cannot act on anything it reads. */
export async function generateJson<T>(
  opts: { system: string; prompt: string; schema: z.ZodType<T>; model: string; timeoutMs: number },
): Promise<T> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new ProviderError("config_missing", false, { category: "missing_api_key" });
  const baseUrl = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").trim().replace(/\/$/, "");
  const signal = AbortSignal.timeout(opts.timeoutMs);

  const requestBody: Record<string, unknown> = {
    model: opts.model,
    temperature: 0,
    max_completion_tokens: MAX_COMPLETION_TOKENS,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.prompt },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "briefready_analysis",
        strict: true,
        schema: providerSchema(z.toJSONSchema(opts.schema)),
      },
    },
  };
  if (isGptOssModel(opts.model)) {
    // Low reasoning effort prevents gpt-oss models from exhausting completion tokens or TPM limits before emitting JSON.
    requestBody.reasoning_effort = "low";
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal,
      body: JSON.stringify(requestBody),
    });
  } catch (err) {
    if (signal.aborted) {
      throw new ProviderError("timeout", true, { category: "timeout", message: `Timed out after ${opts.timeoutMs}ms` });
    }
    const causeCode = (err as { cause?: { code?: unknown } })?.cause?.code;
    const msg = sanitizeMessage(typeof causeCode === "string" ? causeCode : (err as Error)?.message);
    throw new ProviderError("provider_error", true, { category: "network_error", message: msg });
  }

  if (!response.ok) {
    const rawError = await response.text().catch(() => "");
    const classified = classifyHttpError(response.status, rawError);
    throw new ProviderError(classified.code, classified.retryable, classified.detail);
  }

  let payload: any;
  try { payload = await response.json(); }
  catch { throw new ProviderError("invalid_response", true, { category: "malformed_provider_json" }); }

  const choice = payload?.choices?.[0];
  if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) {
    throw new ProviderError("refused", false, {
      category: "content_refused",
      message: sanitizeMessage(choice?.message?.refusal) ?? `finish_reason=${choice?.finish_reason}`,
    });
  }

  let json: unknown;
  try {
    json = JSON.parse(choice?.message?.content ?? "");
  } catch {
    throw new ProviderError("invalid_response", true, {
      category: choice?.finish_reason === "length" ? "truncated_response" : "invalid_model_json",
      message: choice?.finish_reason ? `finish_reason=${String(choice.finish_reason)}` : undefined,
    });
  }
  const parsed = opts.schema.safeParse(json);
  if (!parsed.success) {
    const issueSummary = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "root"}:${i.code}`).join(", ");
    throw new ProviderError("invalid_response", true, { category: "schema_mismatch", message: issueSummary });
  }
  return parsed.data;
}
