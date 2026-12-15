import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/generate-spec/route";
import { buildDeterministicSpecBundle, deriveReview, normaliseTechStack, SPEC_FILENAMES } from "@/lib/domain/specRules";
import { emptyReview } from "@/lib/domain/types";
import { ext, req } from "../fake/scenarios";
import { run } from "./helpers";

const text = "Build a five-page website for a dental clinic with an appointment form.";
const r = run(text, ext([
  req("deliverables", "A website", "website"),
  req("pages", "Five pages", "five-page"),
  req("features", "Appointment form", "appointment form"),
]));
const techStack = normaliseTechStack();

const payload = () => JSON.parse(JSON.stringify({
  analysis: r.analysis,
  review: emptyReview(),
  techStack,
  language: "en",
}));

let ipCounter = 1;
const post = (body: unknown) =>
  POST(new Request("http://x/api/generate-spec", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `10.9.0.${ipCounter++}` },
    body: JSON.stringify(body),
  }));

const ENV_KEYS = ["GROQ_API_KEY", "GROQ_MODEL", "FALLBACK_API_KEY"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/generate-spec", () => {
  it("returns the deterministic 8-file bundle without an API key", async () => {
    delete process.env.GROQ_API_KEY;
    const res = await post(payload());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const { bundle } = await res.json();
    expect(bundle.generator).toBe("deterministic");
    expect(bundle.artifacts.map((a: { filename: string }) => a.filename)).toEqual([...SPEC_FILENAMES]);
    expect(bundle.artifacts[1].content).toContain("- [CONFIRMED] Five pages");
  });

  it("falls back to the deterministic bundle when the provider is rate-limited", async () => {
    process.env.GROQ_API_KEY = "test-key";
    delete process.env.FALLBACK_API_KEY;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false, status: 429,
      text: async () => JSON.stringify({ error: { message: "rate", code: "rate_limit_exceeded" } }),
      json: async () => ({}),
    }) as unknown as Response));
    const res = await post(payload());
    expect(res.status).toBe(200);
    const { bundle } = await res.json();
    expect(bundle.generator).toBe("deterministic");
    expect(warn.mock.calls.flat().join(" ")).toContain("spec enrichment fallback");
  });

  it("accepts guarded LLM enrichment that preserves all confirmed facts and tags new details", async () => {
    process.env.GROQ_API_KEY = "test-key";
    process.env.GROQ_MODEL = "test-model";
    const deterministic = buildDeterministicSpecBundle(deriveReview(r.analysis, emptyReview()), techStack);
    const enriched = deterministic.artifacts.map((a) => ({
      filename: a.filename,
      content: a.filename === "03-BACKEND-API.md"
        ? `${a.content}\n- [TECH-DEFAULT] Enriched architecture note.\n`
        : a.content,
    }));
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ artifacts: enriched }) } }] }),
    }) as unknown as Response));
    const res = await post(payload());
    expect(res.status).toBe(200);
    const { bundle } = await res.json();
    expect(bundle.generator).toBe("ai");
    expect(bundle.model).toBe("test-model");
    expect(bundle.artifacts.find((a: { filename: string }) => a.filename === "03-BACKEND-API.md").content).toContain("Enriched architecture note");
  });

  it("rejects enrichment that invents a new [CONFIRMED] claim or drops a fact", async () => {
    process.env.GROQ_API_KEY = "test-key";
    process.env.GROQ_MODEL = "test-model";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const deterministic = buildDeterministicSpecBundle(deriveReview(r.analysis, emptyReview()), techStack);
    const tampered = deterministic.artifacts.map((a) => ({
      filename: a.filename,
      content: a.filename === "00-SCOPE-AND-RISKS.md"
        ? `${a.content}\n- [CONFIRMED] Invented admin login.\n`
        : a.content,
    }));
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ artifacts: tampered }) } }] }),
    }) as unknown as Response));
    const res = await post(payload());
    expect(res.status).toBe(200);
    const { bundle } = await res.json();
    expect(bundle.generator).toBe("deterministic");
    expect(bundle.artifacts[1].content).not.toContain("Invented admin login");
    expect(warn.mock.calls.flat().join(" ")).toContain("guardrail");
  });

  it("validates the request with Zod and verifies evidence spans", async () => {
    const bad = payload();
    bad.techStack = { frontend: "" };
    expect((await post(bad)).status).toBe(400);

    const tampered = payload();
    tampered.analysis.findings[0].evidence.quote = "not in source";
    const res = await post(tampered);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_request" });
  });

  it("rate limits spec generation per IP", async () => {
    delete process.env.GROQ_API_KEY;
    const statuses = [];
    for (let i = 0; i < 5; i++) {
      const res = await POST(new Request("http://x/api/generate-spec", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": "10.77.77.77" },
        body: JSON.stringify(payload()),
      }));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 4)).toEqual([200, 200, 200, 200]);
    expect(statuses[4]).toBe(429);
  });
});
