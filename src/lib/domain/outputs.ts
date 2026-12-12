import { rankDecisions, type RankedDecision } from "./ranking";
import { activeFindings, UNRESOLVED, type FieldState } from "./state";
import type { Analysis, Category, Lang, ReviewInput } from "./types";

export interface Question {
  fieldId: string; text: string; decision: string; priority: number; rank: number; reason: string;
}

const normalise = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function topQuestions(a: Analysis, states: FieldState[], limit = 5): { questions: Question[]; ranked: RankedDecision[]; graphError: boolean } {
  let ranked: RankedDecision[];
  let graphError = false;
  try {
    ranked = rankDecisions(states);
  } catch {
    graphError = true; // P0 stays usable: fall back to catalog order, critical first.
    ranked = states.filter((s) => UNRESOLVED.includes(s.status))
      .sort((x, y) => Number(y.critical) - Number(x.critical))
      .map((state) => ({ state, priority: 0, critical: state.critical ? 1 : 0, impact: 0, reach: 0, downstream: [] }));
  }
  const lang = a.language;
  const seen = new Set<string>();
  const questions: Question[] = [];
  // A contradiction is always asked about, even if five other decisions score higher.
  const picked = ranked.slice(0, limit);
  for (const c of ranked.slice(limit).filter((r) => r.state.conflict)) {
    for (let i = picked.length - 1; i >= 0; i--) if (!picked[i].state.conflict) { picked[i] = c; break; }
  }
  picked.sort((x, y) => ranked.indexOf(x) - ranked.indexOf(y));
  for (const r of [...picked, ...ranked.filter((x) => !picked.includes(x))]) {
    if (questions.length >= limit) break;
    const { def, vague, conflict } = r.state;
    const text = (conflict ? conflictQuestion(r.state, lang) : "") || a.questionDrafts[def.id] || vague[0]?.question || def.question[lang];
    if (seen.has(normalise(text))) continue;
    seen.add(normalise(text));
    const bits = [
      r.critical ? (lang === "id" ? "Keputusan kritis." : "Critical decision.") : "",
      def.why[lang],
      r.downstream.length ? (lang === "id" ? `Memengaruhi ${r.downstream.length} keputusan lain yang masih terbuka.` : `Affects ${r.downstream.length} other open decision(s).`) : "",
    ];
    questions.push({ fieldId: def.id, text, decision: def.label[lang], priority: r.priority, rank: questions.length + 1, reason: bits.filter(Boolean).join(" ") });
  }
  return { questions, ranked, graphError };
}

function conflictQuestion(s: FieldState, lang: Lang): string {
  const quotes = [...new Set(s.findings.filter((f) => f.flags.includes("conflict")).map((f) => `“${f.evidence.quote}”`))];
  if (quotes.length < 2) return "";
  return lang === "id"
    ? `Pesan Anda menyebut ${quotes.join(" dan ")}. Mana yang berlaku untuk ${s.def.label.id.toLowerCase()}?`
    : `Your message mentions both ${quotes.join(" and ")}. Which applies to the ${s.def.label.en.toLowerCase()}?`;
}

const TXT = {
  en: { title: "PROJECT BRIEF", draft: "Draft for review — not an agreement.", overview: "Project Overview", objective: "Confirmed Objective",
    deliverables: "Confirmed Deliverables", features: "Functional Requirements", technical: "Technical Constraints", timeline: "Timeline",
    budget: "Budget", responsibilities: "Responsibilities", content: "Content Ownership", acceptance: "Acceptance Criteria",
    unresolved: "Unresolved Decisions", tbc: "To be confirmed", clar: "[Your clarification — not client-approved]",
    manual: "[Marked by you from the original]", profile: { web: "Web development", uiux: "UI/UX design", general: "General digital project" },
    confirmedCount: (n: number, m: number) => `${n} requirement(s) confirmed from the client's wording; ${m} decision(s) still open.`,
    wrote: "client wrote", none: "None recorded." },
  id: { title: "BRIEF PROYEK", draft: "Draf untuk ditinjau — bukan kesepakatan.", overview: "Ringkasan Proyek", objective: "Tujuan Terkonfirmasi",
    deliverables: "Deliverables Terkonfirmasi", features: "Kebutuhan Fungsional", technical: "Batasan Teknis", timeline: "Jadwal",
    budget: "Anggaran", responsibilities: "Tanggung Jawab", content: "Penyedia Konten", acceptance: "Kriteria Penerimaan",
    unresolved: "Keputusan yang Belum Selesai", tbc: "Perlu dikonfirmasi", clar: "[Klarifikasi Anda — belum disetujui klien]",
    manual: "[Ditandai Anda dari teks asli]", profile: { web: "Pengembangan web", uiux: "Desain UI/UX", general: "Proyek digital umum" },
    confirmedCount: (n: number, m: number) => `${n} kebutuhan terkonfirmasi dari kata-kata klien; ${m} keputusan masih terbuka.`,
    wrote: "klien menulis", none: "Tidak ada." },
} as const;

const SECTIONS: [keyof typeof TXT.en, Category[]][] = [
  ["objective", ["objective"]], ["deliverables", ["deliverables", "pages"]], ["features", ["features"]],
  ["technical", ["technical", "constraints"]], ["timeline", ["timeline"]], ["budget", ["budget"]],
  ["responsibilities", ["responsibilities"]], ["content", ["content_ownership"]], ["acceptance", ["acceptance"]],
];

/** Only Confirmed findings and explicit user clarifications are ever written as scope. */
export function buildBrief(a: Analysis, r: ReviewInput, states: FieldState[]): string {
  const t = TXT[a.language];
  const confirmed = activeFindings(a, r).filter((f) => f.status === "confirmed");
  const open = states.filter((s) => UNRESOLVED.includes(s.status));
  const lines = [t.title, t.draft, "", `${t.overview}:`, `${t.profile[a.profile]}. ${t.confirmedCount(confirmed.length, open.length)}`];

  for (const [key, categories] of SECTIONS) {
    const items: string[] = [];
    for (const s of states.filter((x) => categories.includes(x.def.category) && x.status !== "na")) {
      // A clarification supersedes the original wording for that decision.
      if (s.clarification) items.push(`- ${s.def.label[a.language]}: ${s.clarification} ${t.clar}`);
      else for (const f of confirmed.filter((c) => c.fieldId === s.def.id))
        items.push(`- ${f.statement}${f.provenance === "manual" ? ` ${t.manual}` : ""}`);
    }
    const stillOpen = open.some((s) => categories.includes(s.def.category));
    if (!items.length) items.push(t.tbc);
    else if (stillOpen) items.push(`- (${t.tbc}: ${open.filter((s) => categories.includes(s.def.category)).map((s) => s.def.label[a.language]).join(", ")})`);
    lines.push("", `${t[key] as string}:`, ...items);
  }

  lines.push("", `${t.unresolved}:`);
  if (!open.length) lines.push(t.none);
  for (const s of open) {
    const phrases = [...new Set([...s.findings.filter((f) => f.status === "unclear").map((f) => f.evidence.quote), ...s.vague.map((v) => v.evidence.quote)])];
    lines.push(`- ${s.def.label[a.language]}: ${t.tbc}${phrases.length ? ` (${t.wrote}: ${phrases.map((p) => `“${p}”`).join(", ")})` : ""}`);
  }
  return lines.join("\n");
}

export interface ChecklistItem {
  id: string; group: "confirmed" | "clarify"; title: string; description: string;
  status: "confirmed" | "unclear" | "missing" | "clarified" | "unreviewed" | "manual"; related: string;
}

const DELIVERABLE: Category[] = ["deliverables", "pages", "features", "technical"];

export function buildChecklist(a: Analysis, r: ReviewInput, states: FieldState[]): ChecklistItem[] {
  const t = TXT[a.language];
  const items: ChecklistItem[] = [];
  for (const s of states) {
    if (s.status === "na") continue;
    const label = s.def.label[a.language];
    if (DELIVERABLE.includes(s.def.category)) {
      if (s.clarification) items.push({ id: `c-${s.def.id}`, group: "confirmed", title: label, description: `${s.clarification} ${t.clar}`, status: "clarified", related: label });
      else for (const f of s.findings.filter((x) => x.status === "confirmed" && !x.flags.includes("exclusion")))
        items.push({ id: `f-${f.id}`, group: "confirmed", title: f.statement, description: `${t.wrote}: “${f.evidence.quote}”`, status: "confirmed", related: label });
    }
    if (UNRESOLVED.includes(s.status))
      items.push({ id: `q-${s.def.id}`, group: "clarify", title: label, description: s.def.why[a.language], status: s.status as ChecklistItem["status"], related: label });
  }
  return items;
}
