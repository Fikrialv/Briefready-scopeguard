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

/** Message content may be a plain string or an array of content parts. */
function contentText(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (!Array.isArray(raw)) return "";
  return raw
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
        return (part as { text: string }).text;
      }
      return "";
    })
    .join("");
}

/** Returns the first balanced {...} or [...] block, ignoring braces inside strings. */
function balancedJsonFrom(text: string, start: number): string | null {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") {
      if (stack.pop() !== ch) return null;
      if (!stack.length) return text.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * Models occasionally wrap JSON in a Markdown fence or add a sentence before/after it.
 * Collect every plausible JSON value so the caller can pick the one that matches its schema.
 */
export function extractJsonCandidates(raw: unknown): unknown[] {
  const text = contentText(raw).replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  const texts: string[] = [text];
  for (const match of text.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) texts.push(match[1].trim());
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "{" && text[i] !== "[") continue;
    const balanced = balancedJsonFrom(text, i);
    if (!balanced) continue;
    texts.push(balanced);
    i += balanced.length - 1;
  }
  // Last resort: a trailing comma before a closing bracket is a common single-token mistake.
  texts.push(...texts.filter(Boolean).map((c) => c.replace(/,\s*([}\]])/g, "$1")));

  const values: unknown[] = [];
  const seen = new Set<string>();
  for (const candidate of texts) {
    try {
      const value: unknown = JSON.parse(candidate);
      const key = JSON.stringify(value);
      if (!seen.has(key)) {
        seen.add(key);
        values.push(value);
      }
    } catch {
      // Try the next candidate.
    }
  }
  return values;
}

export function extractJson(raw: unknown): unknown | undefined {
  return extractJsonCandidates(raw)[0];
}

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

interface ProviderEndpoint {
  apiKey: string;
  baseUrl: string;
  model: string;
}

const GROQ_DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";

/** Primary failures where a configured fallback provider should take over. */
export function shouldUseFallback(err: ProviderError): boolean {
  if (err.code === "quota" || err.code === "timeout") return true;
  return err.code === "provider_error" && [502, 503, 504].includes(err.detail?.status ?? 0);
}

/**
 * Auto-fallback configuration. Only active when FALLBACK_API_KEY is set.
 * Optional FALLBACK_BASE_URL and FALLBACK_MODEL default to Groq's endpoint / primary model.
 */
function fallbackEndpoint(primaryModel: string): ProviderEndpoint | null {
  const apiKey = process.env.FALLBACK_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: (process.env.FALLBACK_BASE_URL?.trim() || GROQ_DEFAULT_BASE_URL).replace(/\/$/, ""),
    model: process.env.FALLBACK_MODEL?.trim() || primaryModel,
  };
}

async function callProvider<T>(
  opts: { system: string; prompt: string; schema: z.ZodType<T>; timeoutMs: number },
  endpoint: ProviderEndpoint,
): Promise<T> {
  const signal = AbortSignal.timeout(opts.timeoutMs);
  const requestBody: Record<string, unknown> = {
    model: endpoint.model,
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
  if (isGptOssModel(endpoint.model)) {
    // Low reasoning effort prevents gpt-oss models from exhausting completion tokens or TPM limits before emitting JSON.
    requestBody.reasoning_effort = "low";
  }

  let response: Response;
  try {
    response = await fetch(`${endpoint.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${endpoint.apiKey}`, "Content-Type": "application/json" },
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

  const candidates = extractJsonCandidates(choice?.message?.content);
  if (!candidates.length) {
    throw new ProviderError("invalid_response", true, {
      category: choice?.finish_reason === "length" ? "truncated_response" : "invalid_model_json",
      message: choice?.finish_reason ? `finish_reason=${String(choice.finish_reason)}` : undefined,
    });
  }

  let issueSummary: string | undefined;
  for (const json of candidates) {
    const parsed = opts.schema.safeParse(json);
    if (parsed.success) return parsed.data;
    issueSummary ??= parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "root"}:${i.code}`).join(", ");
  }
  throw new ProviderError("invalid_response", true, {
    category: choice?.finish_reason === "length" ? "truncated_response" : "schema_mismatch",
    message: issueSummary,
  });
}

/** One structured Groq call with optional automatic fallback. No tools are declared. */
export async function generateJson<T>(
  opts: { system: string; prompt: string; schema: z.ZodType<T>; model: string; timeoutMs: number },
): Promise<T> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new ProviderError("config_missing", false, { category: "missing_api_key" });
  const baseUrl = (process.env.GROQ_BASE_URL || GROQ_DEFAULT_BASE_URL).trim().replace(/\/$/, "");
  const primary: ProviderEndpoint = { apiKey, baseUrl, model: opts.model };
  try {
    return await callProvider(opts, primary);
  } catch (err) {
    if (!(err instanceof ProviderError) || !shouldUseFallback(err)) throw err;
    const fallback = fallbackEndpoint(opts.model);
    if (!fallback) throw err;
    // One attempt against the configured fallback provider; its error is surfaced if it also fails.
    return callProvider(opts, fallback);
  }
}
