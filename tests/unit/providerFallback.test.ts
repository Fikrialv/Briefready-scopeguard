import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { generateJson, ProviderError, shouldUseFallback } from "@/lib/server/provider";

const Schema = z.object({ ok: z.boolean() });
const okResponse = () => ({
  ok: true, status: 200,
  json: async () => ({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ ok: true }) } }] }),
  text: async () => "",
}) as unknown as Response;
const errorResponse = (status: number) => ({
  ok: false, status,
  json: async () => ({}),
  text: async () => JSON.stringify({ error: { message: "provider failure", code: status === 429 ? "rate_limit_exceeded" : undefined } }),
}) as unknown as Response;

const ENV_KEYS = ["GROQ_API_KEY", "GROQ_BASE_URL", "FALLBACK_API_KEY", "FALLBACK_BASE_URL", "FALLBACK_MODEL"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

function restoreEnv() {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}

afterEach(() => {
  restoreEnv();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function configureFallback() {
  process.env.GROQ_API_KEY = "primary-key";
  process.env.GROQ_BASE_URL = "https://primary.test";
  process.env.FALLBACK_API_KEY = "fallback-key";
  process.env.FALLBACK_BASE_URL = "https://fallback.test";
  process.env.FALLBACK_MODEL = "fallback-model";
}

const opts = { system: "sys", prompt: "prompt", schema: Schema, model: "primary-model", timeoutMs: 1000 };

describe("provider automatic fallback", () => {
  it.each([429, 502, 503, 504])("falls back to FALLBACK_* on primary HTTP %s", async (status) => {
    configureFallback();
    const calls: { url: string; auth: string; model: string }[] = [];
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      calls.push({ url: String(input), auth: headers.Authorization, model: JSON.parse(String(init?.body)).model });
      return calls.length === 1 ? errorResponse(status) : okResponse();
    });
    vi.stubGlobal("fetch", mock);

    await expect(generateJson(opts)).resolves.toEqual({ ok: true });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ url: "https://primary.test/chat/completions", auth: "Bearer primary-key", model: "primary-model" });
    expect(calls[1]).toMatchObject({ url: "https://fallback.test/chat/completions", auth: "Bearer fallback-key", model: "fallback-model" });
  });

  it("does not fall back on HTTP 500 or when fallback is not configured", async () => {
    configureFallback();
    vi.stubGlobal("fetch", vi.fn(async () => errorResponse(500)));
    await expect(generateJson(opts)).rejects.toMatchObject({ code: "provider_error" });

    restoreEnv();
    process.env.GROQ_API_KEY = "primary-key";
    process.env.GROQ_BASE_URL = "https://primary.test";
    const mock = vi.fn(async () => errorResponse(429));
    vi.stubGlobal("fetch", mock);
    await expect(generateJson(opts)).rejects.toBeInstanceOf(ProviderError);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("classifies which provider errors trigger fallback", () => {
    expect(shouldUseFallback(new ProviderError("quota"))).toBe(true);
    expect(shouldUseFallback(new ProviderError("timeout"))).toBe(true);
    expect(shouldUseFallback(new ProviderError("provider_error", true, { category: "x", status: 502 }))).toBe(true);
    expect(shouldUseFallback(new ProviderError("provider_error", true, { category: "x", status: 503 }))).toBe(true);
    expect(shouldUseFallback(new ProviderError("provider_error", true, { category: "x", status: 504 }))).toBe(true);
    expect(shouldUseFallback(new ProviderError("provider_error", true, { category: "x", status: 500 }))).toBe(false);
    expect(shouldUseFallback(new ProviderError("config_invalid"))).toBe(false);
  });
});
