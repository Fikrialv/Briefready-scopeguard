import { UNRESOLVED, type FieldState } from "./state";
import type { Lang, Profile } from "./types";

export const RISK_VERSION = "risk-rules-1.0";

type L = Record<Lang, string>;
export interface Risk { ruleId: string; severity: "high" | "medium"; fieldIds: string[]; title: L; explanation: L; impact: L; question: L; }

const open = (s?: FieldState) => !!s && s.status !== "na" && UNRESOLVED.includes(s.status);

interface Rule extends Omit<Risk, "fieldIds"> { affected: (get: (id: string) => FieldState | undefined, all: FieldState[], p: Profile) => FieldState[]; }

const openOf = (ids: string[]) => (get: (id: string) => FieldState | undefined) =>
  ids.map(get).filter((s): s is FieldState => open(s));

const RULES: Rule[] = [
  { ruleId: "RISK-01", severity: "high",
    affected: (get, _all, p) => openOf(p === "uiux" ? ["screens", "flows"] : p === "web" ? ["pages", "features"] : ["deliverables", "features"])(get),
    title: { en: "Page or feature scope unresolved", id: "Cakupan halaman atau fitur belum jelas" },
    explanation: { en: "A quote given now would rest on an assumed scope.", id: "Penawaran yang diberikan sekarang bertumpu pada cakupan asumsi." },
    impact: { en: "Extra work may be expected at the original price.", id: "Pekerjaan tambahan bisa diharapkan dengan harga awal." },
    question: { en: "Which pages and features are included?", id: "Halaman dan fitur apa saja yang termasuk?" } },
  { ruleId: "RISK-02", severity: "high", affected: openOf(["deadline"]),
    title: { en: "Deadline unresolved or conflicting", id: "Tenggat belum jelas atau bertentangan" },
    explanation: { en: "There is no single agreed target date.", id: "Belum ada satu tanggal target yang disepakati." },
    impact: { en: "The schedule may be judged against a date you never saw.", id: "Jadwal bisa dinilai dengan tanggal yang tidak pernah Anda ketahui." },
    question: { en: "What is the target completion date?", id: "Kapan tanggal target selesainya?" } },
  { ruleId: "RISK-03", severity: "high", affected: openOf(["contentOwner"]),
    title: { en: "Content ownership unresolved", id: "Penyedia konten belum jelas" },
    explanation: { en: "Nobody is clearly responsible for text and assets.", id: "Belum jelas siapa yang bertanggung jawab atas teks dan aset." },
    impact: { en: "Delivery may stall or you may end up writing content unpaid.", id: "Pengerjaan bisa tertunda atau Anda menulis konten tanpa dibayar." },
    question: { en: "Who provides the content, and when?", id: "Siapa yang menyediakan konten, dan kapan?" } },
  { ruleId: "RISK-04", severity: "medium", affected: openOf(["revisions"]),
    title: { en: "Revision boundaries unresolved", id: "Batas revisi belum jelas" },
    explanation: { en: "The number of revision rounds is not settled.", id: "Jumlah putaran revisi belum ditentukan." },
    impact: { en: "Revisions may continue without a stopping point.", id: "Revisi bisa berlanjut tanpa titik henti." },
    question: { en: "How many revision rounds are included?", id: "Berapa putaran revisi yang termasuk?" } },
  { ruleId: "RISK-05", severity: "high", affected: openOf(["acceptance"]),
    title: { en: "Acceptance criteria unresolved", id: "Kriteria penerimaan belum jelas" },
    explanation: { en: "“Done” is not defined.", id: "Definisi “selesai” belum ada." },
    impact: { en: "Approval and payment may be disputed.", id: "Persetujuan dan pembayaran bisa diperdebatkan." },
    question: { en: "What must be met for approval?", id: "Apa syarat untuk disetujui?" } },
  { ruleId: "RISK-06", severity: "high",
    affected: (get) => (get("integrations") && get("integrations")!.status !== "na" && open(get("apiAccess")) ? [get("apiAccess")!] : []),
    title: { en: "Integration requested but API access unresolved", id: "Integrasi diminta tetapi akses API belum jelas" },
    explanation: { en: "The integration depends on access you do not have yet.", id: "Integrasi bergantung pada akses yang belum Anda miliki." },
    impact: { en: "The integration may be infeasible or much slower than quoted.", id: "Integrasi bisa tidak layak atau jauh lebih lama dari perkiraan." },
    question: { en: "Is an API available, and who provides access?", id: "Apakah API tersedia, dan siapa yang memberi akses?" } },
  { ruleId: "RISK-07", severity: "high",
    affected: (_g, all) => all.filter((s) => open(s) && (s.conflict || s.findings.some((f) => f.flags.includes("condition")))),
    title: { en: "Conflicting or conditional requirements", id: "Kebutuhan bertentangan atau bersyarat" },
    explanation: { en: "Statements disagree or depend on an open condition.", id: "Ada pernyataan yang berbeda atau bergantung pada syarat yang belum pasti." },
    impact: { en: "Each side may follow a different version.", id: "Tiap pihak bisa mengikuti versi yang berbeda." },
    question: { en: "Which takes precedence?", id: "Mana yang diutamakan?" } },
  { ruleId: "RISK-08", severity: "medium",
    // Context rule: only when the client expressed a visual wish, or the work is design itself.
    affected: (get, _a, p) => { const s = get("style"); return s && open(s) && (p === "uiux" || s.vague.length || s.findings.length) ? [s] : []; },
    title: { en: "Visual references unresolved", id: "Referensi visual belum ada" },
    explanation: { en: "Style wishes have no reference to check against.", id: "Keinginan gaya belum punya acuan." },
    impact: { en: "Designs may be rejected on taste.", id: "Desain bisa ditolak karena selera." },
    question: { en: "What references describe the intended style?", id: "Referensi apa yang menggambarkan gaya yang dimaksud?" } },
];

export function risks(states: FieldState[], profile: Profile, hasContent: boolean): Risk[] {
  if (!hasContent) return [];
  const get = (id: string) => states.find((s) => s.def.id === id);
  return RULES.flatMap(({ affected, ...rule }) => {
    const hit = affected(get, states, profile);
    return hit.length ? [{ ...rule, fieldIds: hit.map((s) => s.def.id) }] : [];
  });
}
