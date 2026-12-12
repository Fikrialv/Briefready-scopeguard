import { z } from "zod";
import { MAX_INPUT } from "@/lib/config";

export const RequestSchema = z.object({
  text: z.string(),
  profile: z.enum(["web", "uiux", "general"]),
  language: z.enum(["en", "id"]),
  consent: z.literal(true),
});

export type InputError = "bad_request" | "bad_profile" | "consent_required" | "input_empty" | "input_too_long";

export function parseRequest(body: unknown): { ok: true; data: z.infer<typeof RequestSchema> } | { ok: false; code: InputError } {
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return { ok: false, code: path === "profile" ? "bad_profile" : path === "consent" ? "consent_required" : "bad_request" };
  }
  if (!parsed.data.text.trim()) return { ok: false, code: "input_empty" };
  if (parsed.data.text.length > MAX_INPUT) return { ok: false, code: "input_too_long" };
  return { ok: true, data: parsed.data };
}
