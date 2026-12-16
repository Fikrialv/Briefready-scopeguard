import { describe, expect, it } from "vitest";
import { extractJson, extractJsonCandidates } from "@/lib/server/provider";

const first = (raw: unknown) => extractJsonCandidates(raw)[0];

describe("model JSON recovery", () => {
  it("reads plain JSON", () => {
    expect(first('{"ok":true}')).toEqual({ ok: true });
  });

  it("reads JSON inside a Markdown fence", () => {
    expect(first('```json\n{"ok":true}\n```')).toEqual({ ok: true });
  });

  it("reads JSON surrounded by prose", () => {
    expect(first('Here is the result:\n{"ok":true}\nHope this helps.')).toEqual({ ok: true });
  });

  it("ignores bracket-like prose before the real JSON object", () => {
    expect(first('See [note] first.\n{"ok":true}')).toEqual({ ok: true });
  });

  it("accepts message content split into parts", () => {
    expect(first([{ type: "text", text: '{"ok":' }, { type: "text", text: "true}" }])).toEqual({ ok: true });
  });

  it("recovers a trailing comma before a closing bracket", () => {
    expect(first('{"ok":true,}')).toEqual({ ok: true });
  });

  it("returns nothing for text that is not JSON", () => {
    expect(extractJson("{ this is not json")).toBeUndefined();
    expect(extractJsonCandidates("no structured output here")).toEqual([]);
  });
});
