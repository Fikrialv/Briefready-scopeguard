import { describe, expect, it } from "vitest";
import {
  SPEC_FILENAMES, buildDeterministicSpecBundle, countTechDefaults, deriveReview, normaliseTechStack,
} from "@/lib/domain/specRules";
import { emptyReview } from "@/lib/domain/types";
import { RESTAURANT, SCENARIOS, ext, req } from "../fake/scenarios";
import { run } from "./helpers";

const paymentText = "Build an online store with Midtrans payment. Our developer provides API keys.";
const paymentExtraction = ext([
  req("deliverables", "An online store", "online store"),
  req("features", "Midtrans payment", "Midtrans payment"),
  req("integrations", "Midtrans payment", "Midtrans payment"),
]);

function bulletLinesOutsideCode(markdown: string): string[] {
  let inCode = false;
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (line.trim().startsWith("```")) { inCode = !inCode; continue; }
    if (!inCode && line.startsWith("- ")) out.push(line);
  }
  return out;
}

describe("specRules deterministic synthesis", () => {
  const r = run(RESTAURANT, SCENARIOS[RESTAURANT]);
  const review = deriveReview(r.analysis, r.review);
  const bundle = buildDeterministicSpecBundle(review, { frontend: "Next.js", backend: "Node", database: "PostgreSQL", auth: "None", integrations: [], deployment: "Vercel" });

  it("emits the 8 modular Markdown artifacts in order", () => {
    expect(bundle.artifacts.map((a) => a.filename)).toEqual([...SPEC_FILENAMES]);
    expect(bundle.artifacts).toHaveLength(8);
    for (const a of bundle.artifacts) {
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.category.length).toBeGreaterThan(0);
      expect(a.content).toContain("# ");
      expect(a.unverifiedCount).toBe(countTechDefaults(a.content));
    }
    expect(bundle.generator).toBe("deterministic");
    expect(bundle.unverifiedCount).toBe(bundle.artifacts.reduce((n, a) => n + a.unverifiedCount, 0));
  });

  it("documents the 3-stage AI Role Architecture in AGENTS.md and 00-SCOPE-AND-RISKS.md", () => {
    const agents = bundle.artifacts.find((a) => a.filename === "AGENTS.md")!.content;
    const scope = bundle.artifacts.find((a) => a.filename === "00-SCOPE-AND-RISKS.md")!.content;
    for (const doc of [agents, scope]) {
      expect(doc).toContain("Forensic Evidence Extractor & Semantic Verifier");
      expect(doc).toContain("None — Zero AI");
      expect(doc).toContain("Bounded Solutions Architect");
      expect(doc).toContain("[TECH-DEFAULT]");
    }
  });

  it("preserves confirmed facts, clarifications and active RISK alerts with provenance", () => {
    const reviewWithClarification = deriveReview(r.analysis, {
      ...emptyReview(),
      clarifications: { acceptance: { text: "Client approves after a checklist walkthrough" } },
    });
    const b = buildDeterministicSpecBundle(reviewWithClarification, normaliseTechStack());
    const scope = b.artifacts.find((a) => a.filename === "00-SCOPE-AND-RISKS.md")!.content;
    for (const f of r.analysis.findings.filter((x) => x.status === "confirmed")) {
      expect(scope).toContain(`- [CONFIRMED] ${f.statement}`);
    }
    expect(scope).toContain("- [CLARIFIED] Acceptance criteria: Client approves after a checklist walkthrough");
    const riskIds = reviewWithClarification.risks.map((x) => x.ruleId);
    expect(riskIds.length).toBeGreaterThan(0);
    for (const id of riskIds) expect(scope).toContain(id);
  });

  it("tags every requirement/decision bullet with a provenance tag", () => {
    const b = buildDeterministicSpecBundle(deriveReview(run(paymentText, paymentExtraction).analysis, emptyReview()), normaliseTechStack());
    for (const a of b.artifacts) {
      for (const line of bulletLinesOutsideCode(a.content)) {
        expect(line, `${a.filename}: ${line}`).toMatch(/^- \[(CONFIRMED|CLARIFIED|TECH-DEFAULT)\]/);
      }
    }
  });

  it("injects payment cross-file dependencies: DB transaction table, webhook signature, env secrets", () => {
    const pr = run(paymentText, paymentExtraction);
    const b = buildDeterministicSpecBundle(deriveReview(pr.analysis, emptyReview()), normaliseTechStack({ integrations: ["Midtrans"] }));
    const file = (name: string) => b.artifacts.find((a) => a.filename === name)!.content;
    expect(file("02-DATABASE-SCHEMA.md")).toContain("payment_transactions");
    expect(file("02-DATABASE-SCHEMA.md")).toContain("provider_txn_id");
    expect(file("03-BACKEND-API.md")).toContain("/api/webhooks/payment");
    expect(file("05-INTEGRATION-AND-SECURITY.md")).toContain("HMAC");
    expect(file("05-INTEGRATION-AND-SECURITY.md")).toContain("signature verification");
    expect(file("05-INTEGRATION-AND-SECURITY.md")).toContain("PAYMENT_WEBHOOK_SECRET");
    expect(file("06-DEPLOY-AND-OPS.md")).toContain("PAYMENT_PROVIDER_SERVER_KEY");
    expect(file("01-MOCKUP-AND-FLOW.md")).toContain("flowchart TD");
    expect(file("02-DATABASE-SCHEMA.md")).toContain("erDiagram");
  });

  it("does not inject payment architecture for an explicit exclusion", () => {
    const text = "Build a website. No payment gateway needed.";
    const pr = run(text, ext([
      req("deliverables", "A website", "website"),
      req("features", "No payment gateway", "No payment gateway needed"),
    ]));
    const b = buildDeterministicSpecBundle(deriveReview(pr.analysis, emptyReview()), normaliseTechStack());
    const db = b.artifacts.find((a) => a.filename === "02-DATABASE-SCHEMA.md")!.content;
    const sec = b.artifacts.find((a) => a.filename === "05-INTEGRATION-AND-SECURITY.md")!.content;
    expect(db).not.toContain("payment_transactions");
    expect(sec).not.toContain("PAYMENT_WEBHOOK_SECRET");
  });

  it("is deterministic regardless of repeated calls", () => {
    const a = buildDeterministicSpecBundle(review, normaliseTechStack());
    const b = buildDeterministicSpecBundle(review, normaliseTechStack());
    expect(a).toEqual(b);
  });
});
