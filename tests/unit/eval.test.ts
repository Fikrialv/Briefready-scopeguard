import { describe, expect, it } from "vitest";
import { baselinePrompt, mapBaselineOutput, BASELINE_PROMPT_VERSION } from "../../eval/baseline";
import { fieldMetrics, macroF1 } from "../../eval/metrics";
import { evaluatedFieldIds, expectedLabels, type EvalCase } from "../../eval/runner";
import type { Profile } from "@/lib/domain/types";

describe("evaluation metrics", () => {
  it("computes per-label and macro precision, recall and F1", () => {
    const metrics = fieldMetrics([
      ["confirmed", "confirmed"],
      ["confirmed", "confirmed"],
      ["unclear", "unclear"],
      ["missing", "missing"],
      ["missing", "missing"],
      ["missing", "unclear"],
    ]);
    expect(metrics.total).toBe(6);
    expect(metrics.accuracy).toBeCloseTo(5 / 6, 6);
    const confirmed = metrics.perLabel.find((p) => p.label === "confirmed")!;
    const unclear = metrics.perLabel.find((p) => p.label === "unclear")!;
    const missing = metrics.perLabel.find((p) => p.label === "missing")!;
    expect(confirmed.precision).toBe(1);
    expect(confirmed.recall).toBe(1);
    expect(confirmed.f1).toBe(1);
    expect(unclear.precision).toBe(0.5);
    expect(unclear.recall).toBe(1);
    expect(unclear.f1).toBeCloseTo(2 / 3, 6);
    expect(missing.precision).toBe(1);
    expect(missing.recall).toBeCloseTo(2 / 3, 6);
    expect(missing.f1).toBeCloseTo(0.8, 6);
    expect(metrics.macroF1).toBeCloseTo((1 + 2 / 3 + 0.8) / 3, 6);
    expect(metrics.precision).toBeCloseTo((1 + 0.5 + 1) / 3, 6);
    expect(metrics.recall).toBeCloseTo((1 + 1 + 2 / 3) / 3, 6);
    expect(macroF1([["confirmed", "confirmed"], ["unclear", "unclear"], ["missing", "missing"]]).macro).toBe(1);
  });
});

describe("plain-LLM baseline helpers", () => {
  it("builds a single-pass prompt with the field catalog and client message as data", () => {
    const system = baselinePrompt("hello");
    expect(system).toContain("<client_message>");
    expect(system).toContain("hello");
    expect(BASELINE_PROMPT_VERSION).toBe("plain-llm-baseline-1.0");
  });

  it("normalises output: unknown ids dropped, absent fields missing, statuses preserved", () => {
    const profile: Profile = "web";
    const predictions = mapBaselineOutput({
      fields: [
        { fieldId: "deliverables", status: "confirmed" },
        { fieldId: "deadline", status: "unclear" },
        { fieldId: "not-a-field", status: "confirmed" },
      ],
    }, profile);
    expect(predictions.deliverables).toBe("confirmed");
    expect(predictions.deadline).toBe("unclear");
    expect(predictions.pages).toBe("missing");
    expect(predictions["not-a-field"]).toBeUndefined();
  });
});

describe("evaluation case preparation", () => {
  const base: EvalCase = {
    id: "T01",
    split: "dev",
    type: "normal",
    profile: "web",
    language: "en",
    text: "Please build a five-page website. We will provide all text and photos. Launch by March 10, 2027.",
    confirmed: ["deliverables", "pages", "contentOwner", "deadline"],
    unclear: [],
    vague: [],
    forbidden: "",
  };

  it("derives the applicable field universe from source and profile", () => {
    const ids = evaluatedFieldIds(base);
    expect(ids).toContain("deliverables");
    expect(ids).toContain("deadline");
    // Integration fields do not apply to a request that never asks for an integration.
    expect(ids).not.toContain("integrations");
    expect(ids).not.toContain("apiAccess");
  });

  it("maps labels to confirmed/unclear/missing and defaults everything else to missing", () => {
    const ids = ["deliverables", "pages", "style", "deadline"];
    const labels = expectedLabels({ ...base, unclear: ["style"] }, ids);
    expect(labels).toEqual({ deliverables: "confirmed", pages: "confirmed", style: "unclear", deadline: "confirmed" });
    const withMissing = expectedLabels(base, [...ids, "budget"]);
    expect(withMissing.budget).toBe("missing");
  });
});
