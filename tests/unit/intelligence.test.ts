import { describe, expect, it } from "vitest";
import { fieldsFor } from "@/lib/domain/catalog";
import { GraphError, rankDecisions, validateGraph } from "@/lib/domain/ranking";
import { readiness } from "@/lib/domain/readiness";
import { risks } from "@/lib/domain/risk";
import type { FieldState } from "@/lib/domain/state";
import type { FieldStatus, Profile } from "@/lib/domain/types";
import { VAGUE, SCENARIOS, ext, req } from "../fake/scenarios";
import { run } from "./helpers";

const states = (status: (id: string) => FieldStatus, profile: Profile = "web"): FieldState[] =>
  fieldsFor(profile).map((def) => ({ def, status: status(def.id), findings: [], vague: [], critical: def.critical, conflict: false }));

describe("I2 readiness", () => {
  it("19. an open critical field blocks even a high score", () => {
    const r = readiness(states((id) => (id === "acceptance" ? "unclear" : "confirmed")), "web", true);
    expect(r.score!).toBeGreaterThan(80);
    expect(r.status).toBe("blocked");
  });
  it("uses the proposal weights (worked example gives 50)", () => {
    const perGroup: Record<string, FieldStatus> = { objective: "confirmed", scope: "unclear", functional: "unclear", timeline: "unclear", budget: "missing", responsibilities: "confirmed", acceptance: "missing", constraints: "confirmed" };
    const all = states(() => "missing").map((s) => ({ ...s, status: perGroup[s.def.group] }));
    expect(readiness(all, "web", true).score).toBeCloseTo(50);
  });
  it("applies the 80 boundary to the unrounded score", () => {
    const only = (groups: string[]) => readiness(states(() => "missing").map((s) => ({ ...s, critical: false, status: (groups.includes(s.def.group) ? "confirmed" : "missing") as FieldStatus })), "web", true);
    expect(only(["objective", "scope", "functional", "timeline", "budget", "responsibilities"]).status).toBe("ready"); // 80
    expect(only(["objective", "scope", "functional", "timeline", "budget", "acceptance", "constraints"]).status).toBe("ready"); // 90
    expect(only(["objective", "scope", "functional", "timeline", "acceptance"]).status).toBe("needs_clarification"); // 75
  });
  it("is Not assessed with nothing applicable or no content, and heuristic outside web", () => {
    expect(readiness(states(() => "na"), "web", true).status).toBe("not_assessed");
    expect(readiness(states(() => "missing"), "web", false).score).toBeNull();
    expect(readiness(states(() => "confirmed", "uiux"), "uiux", true).heuristic).toBe(true);
  });
});

describe("I3 ranking", () => {
  const open = states((id) => (["integrations", "apiAccess"].includes(id) ? "na" : "missing"));
  it("matches priority = 3×critical + impact + min(3, reach)", () => {
    const ranked = rankDecisions(open);
    const pages = ranked.find((r) => r.state.def.id === "pages")!;
    expect([pages.critical, pages.impact, pages.reach, pages.priority]).toEqual([1, 9, 3, 15]);
    const style = ranked.find((r) => r.state.def.id === "style")!;
    expect(style.priority).toBe(3);
  });
  it("is deterministic regardless of input order", () => {
    const ids = (s: FieldState[]) => rankDecisions(s).map((r) => r.state.def.id);
    expect(ids([...open].reverse())).toEqual(ids(open));
  });
  it("20. rejects cycles and unknown references", () => {
    expect(() => validateGraph(new Set(["a", "b"]), [["a", "b"], ["b", "a"]])).toThrow(GraphError);
    expect(() => validateGraph(new Set(["a"]), [["a", "zz"]])).toThrow(GraphError);
    expect(() => rankDecisions(open, [["pages", "nope"]])).toThrow(GraphError);
  });
  it("the shipped graph is valid for every profile", () => {
    for (const p of ["web", "uiux", "general"] as const) expect(() => rankDecisions(states(() => "missing", p))).not.toThrow();
  });
});

describe("I1 risk rules", () => {
  it("fires on unresolved decisions with an id and question", () => {
    const r = run(VAGUE, SCENARIOS[VAGUE]);
    const ids = risks(r.states, "web", true).map((x) => x.ruleId);
    expect(ids).toEqual(["RISK-01", "RISK-02", "RISK-03", "RISK-04", "RISK-05", "RISK-08"]);
  });
  it("raises the API rule only for a requested integration", () => {
    const rules = (text: string) => risks(run(text, ext([req("deliverables", "A website", "website")])).states, "web", true).map((x) => x.ruleId);
    expect(rules("A website connected to our ERP.")).toContain("RISK-06");
    expect(rules("A website for a bakery.")).not.toContain("RISK-06");
  });
  it("raises the conflict rule for conditions", () => {
    const r = run("If budget allows, add chat.", ext([req("features", "Chat if the budget allows", "If budget allows, add chat")]));
    expect(risks(r.states, "web", true).map((x) => x.ruleId)).toContain("RISK-07");
  });
});
