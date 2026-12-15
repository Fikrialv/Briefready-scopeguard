import { NextResponse } from "next/server";
import { formatProviderError, ProviderError } from "@/lib/server/provider";
import { analyze } from "@/lib/server/pipeline";
import { allowRequest } from "@/lib/server/rateLimit";
import { parseRequest } from "@/lib/server/request";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64_000;
const STATUS: Record<string, number> = {
  config_missing: 503, config_invalid: 503, timeout: 504, quota: 429, provider_error: 502, invalid_response: 502, refused: 422,
};

const fail = (code: string, status: number) =>
  NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json")) return fail("bad_request", 415);
  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return fail("input_too_long", 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail("bad_request", 400); }

  const parsed = parseRequest(body);
  if (!parsed.ok) return fail(parsed.code, parsed.code === "input_too_long" ? 413 : 400);

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!(await allowRequest(ip))) return fail("rate_limited", 429);

  try {
    const { text, profile, language } = parsed.data;
    const analysis = await analyze(text, profile, language);
    return NextResponse.json({ analysis }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Log codes and safe provider diagnostics only. Request text, API keys, and model output are never logged.
    const summary = e instanceof ProviderError ? formatProviderError(e) : "internal";
    console.error(`analyze failed: ${summary}`);
    const code = e instanceof ProviderError ? e.code : "internal";
    return fail(code, STATUS[code] ?? 500);
  }
}
