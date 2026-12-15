import { DEPENDENCIES, GROUP_LABELS, fieldsFor } from "./catalog";
import { buildChecklist, topQuestions, type ChecklistItem, type Question } from "./outputs";
import { readiness, type Readiness } from "./readiness";
import { risks, type Risk } from "./risk";
import { activeFindings, fieldStates, type FieldState } from "./state";
import {
  defaultTechStack,
  type Analysis, type Lang, type Profile, type ReviewInput, type SpecArtifact,
  type SpecBundle, type TechStackConfig,
} from "./types";

/**
 * Pure deterministic spec synthesis (Stage 3 skeleton).
 *
 * Stage 3 AI Role: Bounded Solutions Architect. The LLM may only enrich concrete
 * architecture detail inside this skeleton. It must preserve every [CONFIRMED] and
 * [CLARIFIED] fact verbatim and tag every inferred engineering detail [TECH-DEFAULT].
 */

export interface DerivedReview {
  profile: Profile;
  language: Lang;
  sourceText: string;
  hasContent: boolean;
  states: FieldState[];
  findings: Analysis["findings"];
  readiness: Readiness;
  risks: Risk[];
  questions: Question[];
  checklist: ChecklistItem[];
}

/** Deterministic Stage 2 derivation shared by the browser and the spec API. */
export function deriveReview(analysis: Analysis, review: ReviewInput, language: Lang = analysis.language): DerivedReview {
  const same = language === analysis.language;
  const view: Analysis = {
    ...analysis,
    language,
    questionDrafts: same ? analysis.questionDrafts : {},
    vagueTerms: same ? analysis.vagueTerms : analysis.vagueTerms.map((v) => ({ ...v, question: "" })),
  };
  const states = fieldStates(view, review);
  const findings = activeFindings(view, review);
  const hasContent = findings.length > 0 || Object.keys(review.clarifications).length > 0;
  const q = topQuestions(view, states);
  return {
    profile: view.profile,
    language,
    sourceText: view.sourceText,
    hasContent,
    states,
    findings,
    readiness: readiness(states, view.profile, hasContent && !states.some((s) => s.status === "unreviewed")),
    risks: risks(states, view.profile, hasContent),
    questions: q.questions,
    checklist: buildChecklist(view, review, states),
  };
}

export const SPEC_FILENAMES = [
  "AGENTS.md",
  "00-SCOPE-AND-RISKS.md",
  "01-MOCKUP-AND-FLOW.md",
  "02-DATABASE-SCHEMA.md",
  "03-BACKEND-API.md",
  "04-FRONTEND-SPEC.md",
  "05-INTEGRATION-AND-SECURITY.md",
  "06-DEPLOY-AND-OPS.md",
] as const;

export type SpecFilename = (typeof SPEC_FILENAMES)[number];

export const SPEC_META: Record<SpecFilename, { title: string; category: string }> = {
  "AGENTS.md": { title: "Agent Guide & AI Role Architecture", category: "agent-guide" },
  "00-SCOPE-AND-RISKS.md": { title: "Scope, Risks & Decisions", category: "scope" },
  "01-MOCKUP-AND-FLOW.md": { title: "Mockup & User Flow", category: "design" },
  "02-DATABASE-SCHEMA.md": { title: "Database Schema & ERD", category: "database" },
  "03-BACKEND-API.md": { title: "Backend API Contracts", category: "api" },
  "04-FRONTEND-SPEC.md": { title: "Frontend Specification", category: "frontend" },
  "05-INTEGRATION-AND-SECURITY.md": { title: "Integrations & Security", category: "security" },
  "06-DEPLOY-AND-OPS.md": { title: "Deployment & Operations", category: "ops" },
};

const PROFILE_LABEL: Record<Profile, string> = {
  web: "Web Development",
  uiux: "UI/UX Design",
  general: "General Project",
};

const COMPONENT_PROFILES: Record<Profile, string> = {
  web: "Web application",
  uiux: "UI/UX design engagement",
  general: "Digital project",
};

/** Normalise arbitrary client input into a complete, trimmed tech stack config. */
export function normaliseTechStack(input?: Partial<TechStackConfig> | null): TechStackConfig {
  const base = defaultTechStack();
  const pick = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : fallback);
  const integrations = Array.isArray(input?.integrations)
    ? [...new Set(input!.integrations.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean))].slice(0, 20)
    : [];
  return {
    frontend: pick(input?.frontend, base.frontend),
    backend: pick(input?.backend, base.backend),
    database: pick(input?.database, base.database),
    auth: pick(input?.auth, base.auth),
    integrations,
    deployment: pick(input?.deployment, base.deployment),
  };
}

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
const tag = (tagName: "CONFIRMED" | "CLARIFIED" | "TECH-DEFAULT", text: string) => `- [${tagName}] ${oneLine(text)}`;
const tech = (text: string) => tag("TECH-DEFAULT", text);
const confirmed = (text: string) => tag("CONFIRMED", text);
const clarified = (text: string) => tag("CLARIFIED", text);

function labelsOf(ids: string[], review: DerivedReview): string[] {
  return ids.map((id) => {
    const s = review.states.find((x) => x.def.id === id);
    return s ? s.def.label[review.language] : id;
  });
}

function stateLabel(s: FieldState, review: DerivedReview) {
  return s.def.label[review.language];
}

interface FactLine {
  line: string;
  statement: string;
  tagName: "CONFIRMED" | "CLARIFIED";
  fieldId: string;
  category: FieldState["def"]["category"];
  group: FieldState["def"]["group"];
  exclusion: boolean;
}

function collectFacts(review: DerivedReview): FactLine[] {
  const out: FactLine[] = [];
  const seen = new Set<string>();
  const push = (fact: FactLine) => {
    if (seen.has(fact.line)) return;
    seen.add(fact.line);
    out.push(fact);
  };
  for (const s of review.states) {
    if (s.status === "na") continue;
    if (s.clarification?.trim()) {
      push({
        line: clarified(`${stateLabel(s, review)}: ${s.clarification}`),
        statement: s.clarification,
        tagName: "CLARIFIED",
        fieldId: s.def.id,
        category: s.def.category,
        group: s.def.group,
        exclusion: false,
      });
    }
    for (const f of s.findings.filter((x) => x.status === "confirmed")) {
      push({
        line: confirmed(f.statement),
        statement: f.statement,
        tagName: "CONFIRMED",
        fieldId: s.def.id,
        category: s.def.category,
        group: s.def.group,
        exclusion: f.flags.includes("exclusion"),
      });
    }
  }
  return out;
}

function factsWhere(facts: FactLine[], predicate: (f: FactLine) => boolean): string[] {
  return facts.filter(predicate).map((f) => f.line);
}

function block(lines: string[]): string[] {
  return lines.length ? lines : [tech("No confirmed or clarified requirement for this section yet — clarify with the client before building.")];
}

function techStackLines(ts: TechStackConfig): string[] {
  return [
    clarified(`Tech stack lock (user-selected) — frontend: ${ts.frontend}`),
    clarified(`Tech stack lock (user-selected) — backend: ${ts.backend}`),
    clarified(`Tech stack lock (user-selected) — database: ${ts.database}`),
    clarified(`Tech stack lock (user-selected) — auth: ${ts.auth}`),
    clarified(`Tech stack lock (user-selected) — deployment: ${ts.deployment}`),
    clarified(`Tech stack lock (user-selected) — integrations: ${ts.integrations.length ? ts.integrations.join(", ") : "none explicitly selected"}`),
  ];
}

interface Capabilities {
  payment: boolean;
  auth: boolean;
  contact: boolean;
  booking: boolean;
  email: boolean;
  blog: boolean;
  whatsapp: boolean;
  api: boolean;
  analytics: boolean;
  maps: boolean;
}

function detectCapabilities(facts: FactLine[], ts: TechStackConfig): Capabilities {
  const positive = [
    ...facts.filter((f) => !f.exclusion).map((f) => f.statement),
    ...ts.integrations,
  ].join("\n");
  const has = (re: RegExp) => re.test(positive);
  const payment = has(/payment|checkout|pembayaran|midtrans|xendit|stripe|paypal|\bbayar\b|\border\b|e-?commerce|toko online|online store/i);
  const auth = has(/log[\s-]?in|sign[\s-]?(in|up)|masuk akun|daftar akun|autentikasi|authenticat|regist(er|ration|rasi)|\baccounts?\b|\bakun\b|members area|member area/i);
  const contact = has(/contact form|contact us|form kontak|hubungi kami|kontak/i);
  const booking = has(/booking|reservation|reservasi|appointment|janji|schedule|penjadwalan|booking/i);
  const email = has(/newsletter|email subscription|subscriber|mailing list|email marketing|notifikasi email|email notification/i);
  const blog = has(/\bblog\b|publish a post|tulisan|artikel|travel stor/i);
  const whatsapp = has(/whats ?app/i);
  const api = has(/integrat|integrasi|\bapi\b|\berp\b|\bcrm\b|third[- ]party|pihak ketiga|webhook/i);
  const analytics = has(/analytics|analitik|tracking|measurement/i);
  const maps = has(/google maps|maps|peta|location|lokasi/i);
  return { payment, auth, contact, booking, email, blog, whatsapp, api, analytics, maps };
}

function capabilityNames(c: Capabilities): string[] {
  const names: string[] = [];
  if (c.payment) names.push("payment");
  if (c.auth) names.push("auth");
  if (c.contact) names.push("contact");
  if (c.booking) names.push("booking");
  if (c.email) names.push("email");
  if (c.blog) names.push("blog");
  if (c.whatsapp) names.push("whatsapp");
  if (c.api) names.push("api-integration");
  if (c.analytics) names.push("analytics");
  if (c.maps) names.push("maps");
  return names;
}

function renderRiskAlerts(review: DerivedReview): string[] {
  if (!review.risks.length) return ["> No active deterministic risk alerts (RISK-01..08) for the current review state."];
  const out: string[] = [];
  for (const r of review.risks) {
    out.push(
      `> **${r.ruleId} (${r.severity}) — ${oneLine(r.title[review.language])}**`,
      `> - ${oneLine(r.explanation[review.language])}`,
      `> - Impact: ${oneLine(r.impact[review.language])}`,
      `> - Ask the client: ${oneLine(r.question[review.language])}`,
      `> - Affected decisions: ${labelsOf(r.fieldIds, review).join(", ")}`,
      "",
    );
  }
  return out;
}

function renderQuestions(review: DerivedReview): string[] {
  if (!review.questions.length) return ["No open decisions remain in the deterministic review."];
  return review.questions.map((q, i) =>
    `${i + 1}. **${oneLine(q.text)}** — ${q.decision} (priority ${q.priority}). ${oneLine(q.reason)}`,
  );
}

function relevantDependencies(review: DerivedReview): [string, string][] {
  const ids = new Set(review.states.map((s) => s.def.id));
  return DEPENDENCIES.filter(([a, b]) => ids.has(a) && ids.has(b));
}

function dependencyLines(review: DerivedReview): string[] {
  return relevantDependencies(review).map(([a, b]) => {
    const la = review.states.find((s) => s.def.id === a)?.def.label[review.language] ?? a;
    const lb = review.states.find((s) => s.def.id === b)?.def.label[review.language] ?? b;
    return tech(`DEPENDENCIES: ${a} → ${b} (resolve "${la}" before "${lb}").`);
  });
}

const mermaidText = (value: string) => oneLine(value).replace(/"/g, "'").replace(/[<>]/g, "").slice(0, 72) || "Item";

function flowchart(review: DerivedReview, caps: Capabilities): string[] {
  const flowFacts = review.states
    .filter((s) => ["deliverables", "pages", "screens", "features", "flows"].includes(s.def.category))
    .flatMap((s) => [
      ...s.findings.filter((f) => f.status === "confirmed" && !f.flags.includes("exclusion")).map((f) => f.statement),
      ...(s.clarification ? [s.clarification] : []),
    ])
    .map(oneLine)
    .filter(Boolean);
  const nodes = [...new Set(flowFacts)].slice(0, 7);
  const lines = ["```mermaid", "flowchart TD", '  U["Visitor / User"]'];
  let prev = "U";
  if (!nodes.length) {
    lines.push('  N0["Clarify scope with client"]');
    lines.push("  U --> N0");
    prev = "N0";
  } else {
    nodes.forEach((node, i) => {
      const id = `N${i + 1}`;
      lines.push(`  ${id}["${mermaidText(node)}"]`);
      lines.push(`  ${prev} --> ${id}`);
      prev = id;
    });
  }
  if (caps.payment) {
    lines.push('  PAY["Payment provider checkout"]');
    lines.push("  PAY --> WH[\"Signed webhook → backend\"]");
    lines.push(`  ${prev} --> PAY`);
    lines.push('  WH --> DONE["Order paid / receipt"]');
    prev = "DONE";
  }
  if (caps.booking) {
    lines.push('  BOOK["Booking / reservation form"]');
    lines.push(`  ${prev} --> BOOK`);
    lines.push('  BOOK --> CONF["Confirmation state"]');
    prev = "CONF";
  }
  if (caps.contact) {
    lines.push('  FORM["Contact form"]');
    lines.push(`  ${prev} --> FORM`);
    lines.push('  FORM --> THANKS["Thank-you + error states"]');
  }
  lines.push("```");
  return lines;
}

function buildAgentsArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[]): string {
  const lines = [
    "# AGENTS.md — BriefReady ScopeGuard v2.0",
    "",
    `Project profile: **${PROFILE_LABEL[review.profile]}** · Language: **${review.language.toUpperCase()}** · Output: 8 modular Markdown specs.`,
    "",
    "## 3-Stage AI Role Architecture",
    "",
    "### Stage 1 AI Role — Forensic Evidence Extractor & Semantic Verifier",
    "Call 1 extracts verbatim client quotes only. The deterministic code computes UTF-16 offsets; the model never supplies offsets.",
    "Call 2 judges whether each quoted span semantically supports its restatement (`supported` / `partial` / `unsupported`).",
    "Strictly forbidden: estimating prices or durations, inventing missing items, computing scores, priorities, readiness or offsets.",
    "A matching quote alone is never enough: unsupported, partial, unverified or failed-verification items stay Unclear or are rejected.",
    "",
    "### Stage 2 AI Role — None — Zero AI",
    "100% deterministic TypeScript derivation via `derive()` / `fieldStates()` / `readiness()` / `risks()` / `rankDecisions()`.",
    "Human clarification is recorded separately from client evidence and marked `[CLARIFIED]`.",
    "The user locks the technology stack before Stage 3; it is never inferred from the client message.",
    "",
    "### Stage 3 AI Role — Bounded Solutions Architect",
    "The model is a structured technical synthesizer only, filling concrete architecture details inside the deterministic skeleton from `specRules.ts`.",
    "Every `[CONFIRMED]` and `[CLARIFIED]` fact must be preserved verbatim in the returned file.",
    "Every inferred engineering detail must be tagged `[TECH-DEFAULT]`; no untagged requirement or decision is allowed.",
    "Deterministic fallback (`buildDeterministicSpecBundle`) guarantees generation never fails when the provider errors or rate-limits.",
    "",
    "## Provenance Tags",
    "| Tag | Meaning |",
    "|---|---|",
    "| `[CONFIRMED]` | Supported by the client's exact words and verified. |",
    "| `[CLARIFIED]` | Explicitly supplied by the user (clarification or tech-stack lock); not client-approved. |",
    "| `[TECH-DEFAULT]` | Inferred engineering default; verify before production. |",
    "",
    "## Project Snapshot",
    ...block(techStackLines(ts)),
    ...block(facts.filter((f) => !f.exclusion).slice(0, 12).map((f) => f.line)),
    "",
    "## File Map",
    "| File | Purpose |",
    "|---|---|",
    ...SPEC_FILENAMES.map((f) => `| \`${f}\` | ${SPEC_META[f].title} |`),
    "",
    "## Guardrails",
    tech("Never promote an unresolved decision to scope; keep open risks visible in 00-SCOPE-AND-RISKS.md."),
    tech("Never expose server secrets to the browser; document required secrets in 05-INTEGRATION-AND-SECURITY.md and 06-DEPLOY-AND-OPS.md."),
    tech("Keep the original client message immutable and keep clarifications separate from evidence."),
    "",
  ];
  return lines.join("\n");
}

function buildScopeArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[], caps: Capabilities): string {
  const lines = [
    "# 00 — Scope, Risks & Decisions",
    "",
    `Profile: **${PROFILE_LABEL[review.profile]}**`,
    `Readiness (deterministic rules, not AI): **${review.readiness.status}**${review.readiness.score === null ? "" : ` · score ${Math.floor(review.readiness.score)}/100`}.`,
    `Capabilities detected from confirmed scope: ${capabilityNames(caps).length ? capabilityNames(caps).join(", ") : "none beyond the core deliverable"}.`,
    "",
    "## Confirmed & Clarified Scope",
  ];
  const included = facts.filter((f) => !f.exclusion);
  if (included.length) {
    const byCategory = new Map<string, FactLine[]>();
    for (const f of included) {
      const list = byCategory.get(f.category) ?? [];
      list.push(f);
      byCategory.set(f.category, list);
    }
    for (const [group, list] of byCategory) lines.push(`### ${group}`, ...list.map((f) => f.line), "");
  } else {
    lines.push(tech("No confirmed scope yet — ask the clarification questions before quoting or building."), "");
  }
  lines.push("## Explicit Exclusions");
  const exclusions = facts.filter((f) => f.exclusion);
  lines.push(...(exclusions.length ? exclusions.map((f) => f.line) : [tech("No explicit exclusion recorded in confirmed client wording.")]));
  lines.push(
    "",
    "## Risk Alerts (deterministic RISK-01..08)",
    ...renderRiskAlerts(review),
    "## Questions Ranked by Deterministic Priority",
    ...renderQuestions(review),
    "",
    "## Tech Stack Lock (Stage 2)",
    ...techStackLines(ts),
    "",
    "## Decision Dependencies (from catalog DEPENDENCIES)",
    ...dependencyLines(review),
    "",
    "## 3-Stage AI Role Architecture",
    "1. **Stage 1 — Forensic Evidence Extractor & Semantic Verifier:** verbatim quotes + semantic support only; no prices, durations, missing items, scores or offsets.",
    "2. **Stage 2 — None — Zero AI:** deterministic TypeScript derivation, human clarification, and user tech-stack lock.",
    "3. **Stage 3 — Bounded Solutions Architect:** fills architecture details inside the deterministic skeleton, preserves `[CONFIRMED]`/`[CLARIFIED]` verbatim, and tags inferred details `[TECH-DEFAULT]`.",
    "",
  );
  return lines.join("\n");
}

function buildFlowArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[]): string {
  const flowFacts = factsWhere(facts, (f) =>
    ["objective", "deliverables", "pages", "screens", "features", "flows", "constraints"].includes(f.category) && !f.exclusion,
  );
  const lines = [
    "# 01 — Mockup & Flow",
    "",
    `Project type: **${COMPONENT_PROFILES[review.profile]}**`,
    clarified(`Tech stack lock (user-selected) — frontend: ${ts.frontend}`),
    "",
    "## Confirmed Scope Inputs",
    ...block(flowFacts),
    "",
    "## Primary User Flow",
    ...flowchart(review, detectCapabilities(facts, ts)),
    "",
    "## Screens & States",
    tech(`Design responsive layouts for the locked frontend stack (${ts.frontend}), mobile-first with 360px minimum width.`),
    tech("Provide loading, empty, error and success states for every data-driven view."),
    tech("Use semantic landmarks, visible focus rings, keyboard-operable controls and WCAG 2.1 AA contrast."),
    tech("Keep copy in the review language unless the client explicitly requests localization."),
    ...(review.profile === "uiux"
      ? [tech("Deliver wireframes/prototype artifacts with named frames matching each confirmed screen or flow.")]
      : [tech("Map each confirmed page or feature to a route and a clear call-to-action.")]),
    "",
    "## Content & Asset Rules",
    ...block(factsWhere(facts, (f) => ["content_ownership", "responsibilities"].includes(f.category))),
    "",
  ];
  return lines.join("\n");
}

interface TableDef {
  name: string;
  columns: string[];
  reason: string;
}

function tablesFor(caps: Capabilities, ts: TechStackConfig): TableDef[] {
  const tables: TableDef[] = [];
  if (caps.auth) {
    tables.push({
      name: "users",
      reason: "Auth capability requires persisted user identities.",
      columns: ["id UUID PRIMARY KEY", "email TEXT UNIQUE NOT NULL", "password_hash TEXT", "role TEXT NOT NULL DEFAULT 'member'", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
    tables.push({
      name: "sessions",
      reason: "Server-side session revocation for auth.",
      columns: ["id UUID PRIMARY KEY", "user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE", "expires_at TIMESTAMPTZ NOT NULL", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.payment) {
    tables.push({
      name: "orders",
      reason: "Payment integration injects an order record; amounts are computed server-side.",
      columns: ["id UUID PRIMARY KEY", "customer_ref TEXT", "currency TEXT NOT NULL DEFAULT 'IDR'", "amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0)", "status TEXT NOT NULL DEFAULT 'pending'", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
    tables.push({
      name: "payment_transactions",
      reason: "Payment integration injects a transaction table with provider idempotency.",
      columns: ["id UUID PRIMARY KEY", "order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT", "provider TEXT NOT NULL", "provider_txn_id TEXT UNIQUE", "idempotency_key TEXT UNIQUE NOT NULL", "status TEXT NOT NULL DEFAULT 'pending'", "amount_minor BIGINT NOT NULL", "raw_payload JSONB", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()", "updated_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.contact) {
    tables.push({
      name: "contact_messages",
      reason: "Contact form submissions are stored or forwarded safely.",
      columns: ["id UUID PRIMARY KEY", "name TEXT NOT NULL", "email TEXT NOT NULL", "message TEXT NOT NULL", "status TEXT NOT NULL DEFAULT 'new'", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.booking) {
    tables.push({
      name: "bookings",
      reason: "Booking/reservation flow requires conflict-safe time slots.",
      columns: ["id UUID PRIMARY KEY", "customer_name TEXT NOT NULL", "customer_email TEXT NOT NULL", "slot_start TIMESTAMPTZ NOT NULL", "slot_end TIMESTAMPTZ NOT NULL", "status TEXT NOT NULL DEFAULT 'requested'", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.email) {
    tables.push({
      name: "subscribers",
      reason: "Newsletter signup requires consent and unsubscribe state.",
      columns: ["id UUID PRIMARY KEY", "email TEXT UNIQUE NOT NULL", "status TEXT NOT NULL DEFAULT 'pending'", "consented_at TIMESTAMPTZ", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.blog) {
    tables.push({
      name: "posts",
      reason: "Blog publishing capability requires authored posts and assets.",
      columns: ["id UUID PRIMARY KEY", "title TEXT NOT NULL", "slug TEXT UNIQUE NOT NULL", "body TEXT NOT NULL", "published_at TIMESTAMPTZ", "author_id UUID", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.whatsapp) {
    tables.push({
      name: "conversation_messages",
      reason: "WhatsApp automation requires inbound/outbound message audit records.",
      columns: ["id UUID PRIMARY KEY", "wa_message_id TEXT UNIQUE", "direction TEXT NOT NULL", "from_phone TEXT NOT NULL", "body TEXT", "status TEXT NOT NULL", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.api) {
    tables.push({
      name: "integration_sync_logs",
      reason: "Third-party integration requires retryable sync/audit records.",
      columns: ["id UUID PRIMARY KEY", "provider TEXT NOT NULL", "direction TEXT NOT NULL", "external_id TEXT", "status TEXT NOT NULL", "payload JSONB", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (caps.analytics) {
    tables.push({
      name: "analytics_events",
      reason: "Analytics capability stores privacy-minimised event counters.",
      columns: ["id BIGSERIAL PRIMARY KEY", "event_name TEXT NOT NULL", "path TEXT NOT NULL", "occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  if (!tables.length) {
    tables.push({
      name: "content_pages",
      reason: `Baseline CMS-free content storage for ${ts.database} when no transactional workflow is confirmed.`,
      columns: ["id UUID PRIMARY KEY", "slug TEXT UNIQUE NOT NULL", "title TEXT NOT NULL", "content JSONB NOT NULL", "updated_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
    });
  }
  tables.push({
    name: "audit_events",
    reason: "Baseline security audit trail for privileged and webhook actions.",
    columns: ["id UUID PRIMARY KEY", "actor_ref TEXT", "action TEXT NOT NULL", "entity_type TEXT NOT NULL", "entity_id TEXT", "metadata JSONB", "created_at TIMESTAMPTZ NOT NULL DEFAULT now()"],
  });
  return tables;
}

function buildDatabaseArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[], caps: Capabilities): string {
  const tables = tablesFor(caps, ts);
  const lines = [
    "# 02 — Database Schema & ERD",
    "",
    clarified(`Tech stack lock (user-selected) — database: ${ts.database}`),
    tech(`Use ${ts.database} with versioned migrations; apply schema changes through CI before app deployment.`),
    "",
    "## Confirmed Data-Related Scope",
    ...block(factsWhere(facts, (f) => ["deliverables", "features", "integrations", "pages", "technical"].includes(f.category))),
    "",
    "## Entity Relationship Diagram",
    "```mermaid",
    "erDiagram",
    ...tables.flatMap((t) => [
      `  ${t.name} {`,
      ...t.columns.map((c) => {
        const parts = c.split(/\s+/);
        const type = parts[1]?.replace(/[(),]/g, "") || "TEXT";
        return `    ${type} ${parts[0]}`;
      }),
      "  }",
    ]),
    ...(caps.auth ? ["  users ||--o{ sessions : owns"] : []),
    ...(caps.payment ? ["  orders ||--o{ payment_transactions : has"] : []),
    ...(caps.blog && caps.auth ? ["  users ||--o{ posts : authors"] : []),
    "```",
    "",
    "## Tables",
    ...tables.map((t) => tech(`${t.name}: ${t.reason}`)),
    "",
    "## SQL DDL",
    "```sql",
    "-- [TECH-DEFAULT] Baseline DDL; adapt types to the locked database engine.",
    ...tables.flatMap((t) => [
      `CREATE TABLE ${t.name} (`,
      `  ${t.columns.join(",\n  ")}`,
      ");",
      "",
    ]),
    "```",
    "",
    "## Data Rules",
    tech("Validate all writes at the server boundary; never trust client-side totals or status transitions."),
    tech(caps.payment
      ? "Payment webhook handler must upsert payment_transactions by provider_txn_id and idempotency_key inside one transaction."
      : "Keep personal data minimal; add explicit consent and retention metadata before storing any PII."),
    tech("Add indexes on foreign keys and lookup columns used by confirmed flows; use UTC timestamps everywhere."),
    "",
  ];
  return lines.join("\n");
}

function apiEndpointsFor(caps: Capabilities): { method: string; path: string; body: string; contract: string[] }[] {
  const eps: { method: string; path: string; body: string; contract: string[] }[] = [
    {
      method: "GET", path: "/api/health", body: "-",
      contract: [
        "Response 200: `{ \"status\": \"ok\" }`",
        "No authentication; no secrets in response.",
      ],
    },
  ];
  if (caps.contact) {
    eps.push({
      method: "POST", path: "/api/contact", body: "`{ name, email, message }`",
      contract: ["Validate with Zod (email format, max lengths).", "Response 200: `{ ok: true }`; 400: `{ error: \"bad_request\" }`; 429: `{ error: \"rate_limited\" }`."],
    });
  }
  if (caps.booking) {
    eps.push({
      method: "GET", path: "/api/bookings?from=&to=", body: "-",
      contract: ["Return available/requested slots without exposing other customers' PII.", "Response 200: `{ slots: [{ id, start, end, status }] }`."],
    });
    eps.push({
      method: "POST", path: "/api/bookings", body: "`{ name, email, slotStart, slotEnd }`",
      contract: ["Validate time range; prevent double-booking with a database transaction/constraint.", "Response 201: `{ booking: { id, status } }`; 409: `{ error: \"slot_taken\" }`."],
    });
  }
  if (caps.auth) {
    eps.push({
      method: "POST", path: "/api/auth/login", body: "`{ email, password }`",
      contract: ["Verify password hash with constant-time compare; rotate session cookie (HttpOnly, Secure, SameSite=Lax).", "Response 200: `{ user: { id, email, role } }`; 401: `{ error: \"invalid_credentials\" }`."],
    });
    eps.push({
      method: "POST", path: "/api/auth/logout", body: "-",
      contract: ["Revoke server-side session and clear cookie.", "Response 200: `{ ok: true }`."],
    });
  }
  if (caps.payment) {
    eps.push({
      method: "POST", path: "/api/checkout", body: "`{ orderId, items? }`",
      contract: [
        "Recompute price server-side from trusted data; never accept client amount.",
        "Create/reuse idempotent pending transaction and return provider checkout URL/token.",
        "Response 201: `{ checkoutUrl, transactionId }`; 400/409 on invalid order state.",
      ],
    });
    eps.push({
      method: "POST", path: "/api/webhooks/payment", body: "raw provider payload + signature header",
      contract: [
        "Read raw body for signature verification; verify HMAC signature before JSON parsing or DB writes.",
        "Use constant-time comparison and reject invalid/missing signatures with 401.",
        "Persist event idempotently by provider event/transaction id; return 200 after commit; 5xx triggers provider retry.",
      ],
    });
  }
  if (caps.email) {
    eps.push({
      method: "POST", path: "/api/newsletter/subscribe", body: "`{ email }`",
      contract: ["Validate email; store pending consent and send double opt-in if required.", "Response 200: `{ ok: true }`; 409: `{ error: \"already_subscribed\" }`."],
    });
  }
  if (caps.blog) {
    eps.push({
      method: "GET", path: "/api/posts?published=true", body: "-",
      contract: ["Return published posts only for public clients.", "Response 200: `{ posts: [{ id, title, slug, publishedAt }] }`."],
    });
    if (caps.auth) {
      eps.push({
        method: "POST", path: "/api/posts", body: "`{ title, slug, body }`",
        contract: ["Require authenticated author role; validate and sanitize Markdown/HTML.", "Response 201: `{ post }`; 401/403 on auth failure."],
      });
    }
  }
  if (caps.whatsapp) {
    eps.push({
      method: "POST", path: "/api/webhooks/whatsapp", body: "provider webhook payload",
      contract: ["Verify webhook challenge/signature token; enqueue idempotently by message id.", "Response 200 immediately after durable enqueue."],
    });
  }
  if (caps.api) {
    eps.push({
      method: "POST", path: "/api/integrations/sync", body: "`{ provider, since? }`",
      contract: ["Require admin/server secret; log outcome in integration_sync_logs.", "Response 202: `{ jobId }`; 502 with safe error code when upstream fails."],
    });
  }
  if (caps.analytics) {
    eps.push({
      method: "POST", path: "/api/events", body: "`{ name, path }`",
      contract: ["Allowlist event names; omit PII; rate-limit by IP.", "Response 204 on accepted event."],
    });
  }
  return eps;
}

function buildBackendArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[], caps: Capabilities): string {
  const endpoints = apiEndpointsFor(caps);
  const lines = [
    "# 03 — Backend API Contracts",
    "",
    clarified(`Tech stack lock (user-selected) — backend: ${ts.backend}`),
    clarified(`Tech stack lock (user-selected) — auth: ${ts.auth}`),
    tech("Use Zod validation on every request body/query; return JSON errors as `{ error: string }` with no stack traces or secrets."),
    "",
    "## Confirmed Backend-Relevant Scope",
    ...block(factsWhere(facts, (f) => ["features", "integrations", "technical", "deliverables", "acceptance"].includes(f.category))),
    "",
    "## Endpoints",
  ];
  for (const ep of endpoints) {
    lines.push(
      `### \`${ep.method} ${ep.path}\``,
      tech(`${ep.method} ${ep.path} — request body: ${ep.body}.`),
      ...ep.contract.map((c) => tech(c)),
      "",
    );
  }
  lines.push(
    "## Cross-Cutting Server Rules",
    tech("Enforce per-IP/per-session rate limits on every mutating and AI-backed route."),
    tech("Log error codes and safe diagnostics only; never log request bodies, API keys or model output."),
    tech("Return `Cache-Control: no-store` on authenticated or user-specific responses."),
    ...(caps.payment
      ? [tech("Payment flow dependency from DEPENDENCIES (features → integrations → apiAccess → deadline): checkout, webhook, DB transaction table and env secrets must ship together.")]
      : []),
    "",
  );
  return lines.join("\n");
}

function buildFrontendArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[], caps: Capabilities): string {
  const lines = [
    "# 04 — Frontend Specification",
    "",
    clarified(`Tech stack lock (user-selected) — frontend: ${ts.frontend}`),
    clarified(`Tech stack lock (user-selected) — auth: ${ts.auth}`),
    tech("Build server-rendered/static shells with client interactivity only where the confirmed flow requires it; keep all secrets server-side."),
    "",
    "## Confirmed User-Facing Scope",
    ...block(factsWhere(facts, (f) => ["objective", "deliverables", "pages", "screens", "features", "flows", "constraints", "content_ownership", "acceptance"].includes(f.category))),
    "",
    "## Pages & Components",
    ...reviewResultLines(review),
    tech("Create reusable layout, form-field and status-banner components; keep copy in the EN/ID dictionary where both languages are needed."),
    "",
    "## Forms & Validation",
    tech("Validate on the client for immediate feedback and repeat validation on the server as the source of truth."),
    tech("Disable duplicate submits while pending; show inline field errors and a non-blocking error summary with recovery actions."),
    ...(caps.auth ? [tech("Never store auth tokens in localStorage; rely on HttpOnly cookies and redirect unauthenticated users from protected routes.")] : []),
    ...(caps.payment
      ? [tech("Checkout UI calls `POST /api/checkout`, redirects to the provider-hosted page, and renders pending/success/failed from backend status only.")]
      : []),
    "",
    "## Accessibility & Quality",
    tech("Meet WCAG 2.1 AA: semantic landmarks, labelled inputs, keyboard reachability, visible focus and sufficient contrast."),
    tech("Respect `prefers-reduced-motion`, support 360px viewports without horizontal overflow, and test with the project's automated accessibility checks."),
    "",
  ];
  return lines.join("\n");
}

function reviewResultLines(review: DerivedReview): string[] {
  const routed = review.states.filter((s) => ["pages", "screens", "flows"].includes(s.def.category) && s.status !== "na");
  const out: string[] = [];
  for (const s of routed) {
    for (const f of s.findings.filter((x) => x.status === "confirmed" && !x.flags.includes("exclusion"))) out.push(confirmed(f.statement));
    if (s.clarification) out.push(clarified(`${stateLabel(s, review)}: ${s.clarification}`));
  }
  if (!out.length) return [tech("Derive routes from the confirmed scope in 00-SCOPE-AND-RISKS.md; no page count is confirmed yet.")];
  return [...new Set(out)];
}

function buildSecurityArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[], caps: Capabilities): string {
  const envVars: string[] = ["DATABASE_URL (secret)", "APP_BASE_URL"];
  if (caps.auth) envVars.push("AUTH_SESSION_SECRET (secret, ≥32 random bytes)");
  if (caps.payment) envVars.push(
    "PAYMENT_PROVIDER_SERVER_KEY (secret)",
    "PAYMENT_WEBHOOK_SECRET (secret)",
    "NEXT_PUBLIC_PAYMENT_CLIENT_KEY (public, only if hosted checkout requires it)",
  );
  if (caps.email) envVars.push("EMAIL_PROVIDER_API_KEY (secret)");
  if (caps.whatsapp) envVars.push("WHATSAPP_VERIFY_TOKEN (secret)", "WHATSAPP_ACCESS_TOKEN (secret)");
  if (caps.api) envVars.push("INTEGRATION_API_KEY (secret, per provider)", "INTEGRATION_WEBHOOK_SECRET (secret, per provider)");
  if (caps.maps) envVars.push("NEXT_PUBLIC_MAPS_API_KEY (restricted public key)");
  if (ts.integrations.length) envVars.push(...ts.integrations.map((i) => `${i.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY (secret)`));

  const lines = [
    "# 05 — Integrations & Security",
    "",
    clarified(`Tech stack lock (user-selected) — integrations: ${ts.integrations.length ? ts.integrations.join(", ") : "none explicitly selected"}`),
    "",
    "## Confirmed Integration Scope",
    ...block(factsWhere(facts, (f) => ["integrations", "features", "technical", "responsibilities"].includes(f.category))),
    "",
    "## Detected Capabilities & Cross-File Dependencies",
    tech(`Capabilities requiring architecture treatment: ${capabilityNames(caps).length ? capabilityNames(caps).join(", ") : "baseline only"}.`),
    tech("Cross-file dependencies are traced from catalog DEPENDENCIES: features → integrations → apiAccess → deadline; resolving an upstream decision updates every injected file consistently."),
    ...(caps.payment
      ? [
        tech("Payment injection — 02-DATABASE-SCHEMA.md: `orders` + `payment_transactions` with unique `provider_txn_id` and `idempotency_key`."),
        tech("Payment injection — 03-BACKEND-API.md: `POST /api/checkout` (server-priced) + `POST /api/webhooks/payment`."),
        tech("Payment injection — 04-FRONTEND-SPEC.md: official hosted checkout redirect; UI never trusts client amount or unsandboxed status."),
        tech("Payment injection — 06-DEPLOY-AND-OPS.md: configure webhook URL and rotate provider secrets per environment."),
      ]
      : []),
    ...(caps.api
      ? [tech("Integration access prerequisite: confirm API documentation, credentials owner and sandbox availability before build (RISK-06 when unresolved).")]
      : []),
    "",
    "## Webhook Verification & Payment Security",
    ...(caps.payment
      ? [
        tech("Verify every payment webhook: signature verification uses HMAC-SHA256 over the raw request body with a constant-time comparison before parsing or mutating state."),
        tech("Reject missing/invalid signatures with 401; store event/transaction IDs with a unique constraint; process idempotently in a DB transaction."),
        tech("Never log full webhook payloads or secrets; redact PII and provider tokens."),
      ]
      : [tech("If a webhook is added later, verify its signature over the raw body with constant-time comparison before processing.")]),
    "",
    "## Environment Variables & Secrets",
    ...envVars.map((v) => tech(`Env: ${v}.`)),
    tech("Keep secrets server-side in the deployment provider's encrypted env store; commit only `.env.example` placeholders."),
    "",
    "## Security Checklist",
    tech("Validate and length-limit every input with Zod; enforce authorization on every protected handler."),
    tech("Apply rate limiting to public write endpoints and AI-backed routes; fail closed on unexpected provider errors."),
    tech("Set security headers (CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) and HTTPS-only cookies."),
    tech("Hash passwords with Argon2id/bcrypt when auth is enabled; never store plaintext credentials."),
    tech("Keep dependencies patched and run typecheck, unit tests and build in CI before deploy."),
    tech("Do not send client messages, secrets or PII to logs or analytics."),
    "",
  ];
  return lines.join("\n");
}

function buildDeployArtifact(review: DerivedReview, ts: TechStackConfig, facts: FactLine[], caps: Capabilities): string {
  const envVars: string[] = ["DATABASE_URL (secret)", "APP_BASE_URL"];
  if (caps.auth) envVars.push("AUTH_SESSION_SECRET (secret)");
  if (caps.payment) envVars.push("PAYMENT_PROVIDER_SERVER_KEY (secret)", "PAYMENT_WEBHOOK_SECRET (secret)");
  if (caps.email) envVars.push("EMAIL_PROVIDER_API_KEY (secret)");
  if (caps.whatsapp) envVars.push("WHATSAPP_VERIFY_TOKEN (secret)", "WHATSAPP_ACCESS_TOKEN (secret)");
  if (caps.api) envVars.push("INTEGRATION_API_KEY (secret)", "INTEGRATION_WEBHOOK_SECRET (secret)");
  if (caps.maps) envVars.push("NEXT_PUBLIC_MAPS_API_KEY (public, restricted)");
  if (ts.integrations.length) envVars.push(...ts.integrations.map((i) => `${i.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY (secret)`));

  const lines = [
    "# 06 — Deploy & Ops",
    "",
    clarified(`Tech stack lock (user-selected) — deployment: ${ts.deployment}`),
    clarified(`Tech stack lock (user-selected) — database: ${ts.database}`),
    tech(`Deploy to ${ts.deployment} with separate preview and production environments; never share production secrets with previews.`),
    "",
    "## Confirmed Delivery & Responsibility Scope",
    ...block(factsWhere(facts, (f) => ["timeline", "responsibilities", "budget", "acceptance", "deadline"].includes(f.category))),
    "",
    "## Environment Variables Checklist",
    ...envVars.map((v) => tech(`Configure ${v} per environment in ${ts.deployment}.`)),
    tech("Add every required key to `.env.example` with placeholder values only; fail start-up or health check if required secrets are missing."),
    "",
    "## Build & Verification Pipeline",
    tech("Install with lockfile (`npm ci`), then run typecheck, unit tests and production build before promoting."),
    tech("Run database migrations as a release step before switching traffic; keep migrations backward-compatible for rollback."),
    tech("Verify `/api/health` returns 200 after deploy and check server logs contain no secrets or client text."),
    ...(caps.payment
      ? [tech(`Register the production webhook URL with the payment provider and confirm signature verification with a test event (secrets: PAYMENT_WEBHOOK_SECRET).`)]
      : []),
    ...(caps.whatsapp ? [tech("Configure the WhatsApp webhook callback URL and verify token in the provider console.")] : []),
    "",
    "## Operations & Monitoring",
    tech("Configure error tracking/alerts with PII redaction and uptime checks on `/api/health`."),
    tech("Schedule encrypted database backups with tested restore steps; define retention for PII and audit logs."),
    tech("Document rollback: redeploy previous build, revert only backward-compatible migrations, rotate compromised secrets immediately."),
    tech("Review active risk alerts in `00-SCOPE-AND-RISKS.md` before each release and close open clarifications first."),
    "",
  ];
  return lines.join("\n");
}

export function countTechDefaults(content: string): number {
  return (content.match(/\[TECH-DEFAULT\]/g) ?? []).length;
}

function artifact(filename: SpecFilename, content: string): SpecArtifact {
  return {
    filename,
    title: SPEC_META[filename].title,
    category: SPEC_META[filename].category,
    content,
    unverifiedCount: countTechDefaults(content),
  };
}

/** Build all 8 Markdown artifacts purely deterministically (offline fallback for Stage 3). */
export function buildDeterministicSpecBundle(
  review: DerivedReview,
  techStackInput?: Partial<TechStackConfig> | null,
): SpecBundle {
  const ts = normaliseTechStack(techStackInput);
  const facts = collectFacts(review);
  const caps = detectCapabilities(facts, ts);
  const artifacts: SpecArtifact[] = [
    artifact("AGENTS.md", buildAgentsArtifact(review, ts, facts)),
    artifact("00-SCOPE-AND-RISKS.md", buildScopeArtifact(review, ts, facts, caps)),
    artifact("01-MOCKUP-AND-FLOW.md", buildFlowArtifact(review, ts, facts)),
    artifact("02-DATABASE-SCHEMA.md", buildDatabaseArtifact(review, ts, facts, caps)),
    artifact("03-BACKEND-API.md", buildBackendArtifact(review, ts, facts, caps)),
    artifact("04-FRONTEND-SPEC.md", buildFrontendArtifact(review, ts, facts, caps)),
    artifact("05-INTEGRATION-AND-SECURITY.md", buildSecurityArtifact(review, ts, facts, caps)),
    artifact("06-DEPLOY-AND-OPS.md", buildDeployArtifact(review, ts, facts, caps)),
  ];
  return {
    artifacts,
    unverifiedCount: artifacts.reduce((n, a) => n + a.unverifiedCount, 0),
    generator: "deterministic",
  };
}

/** Profile-aware field list helper used by the API validation tests. */
export function profileFieldIds(profile: Profile): string[] {
  return fieldsFor(profile).map((f) => f.id);
}

export { GROUP_LABELS };
