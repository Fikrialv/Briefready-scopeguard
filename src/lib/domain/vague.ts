import type { Lang, Span, VagueTerm } from "./types";

interface Rule { re: RegExp; fieldId: "style" | "deadline" | "budget"; }

const b = (p: string) => new RegExp(`(?<![\\p{L}-])(?:${p})(?![\\p{L}-])`, "giu");

const RULES: Rule[] = [
  { re: b("modern|kekinian|professional|profesional|high[ -]quality|berkualitas|user[ -]friendly|mudah digunakan|intuitive|intuitif|elegant|elegan|clean|sleek|keren|cool|bagus|menarik|nice|simple|simpel|sederhana|minimalist|minimalis"), fieldId: "style" },
  { re: b("asap|as soon as possible|quickly|soon|secepatnya|segera|secepat mungkin|urgent|buru-buru"), fieldId: "deadline" },
  { re: b("affordable|cheap|murah|terjangkau|reasonable price"), fieldId: "budget" },
];

const COPY: Record<Rule["fieldId"], Record<Lang, [string, string, string]>> = {
  style: {
    en: ["This describes quality or taste without a measurable reference.", "Which concrete style or quality standard is meant.", "Can you share references or examples of what “{t}” means to you?"],
    id: ["Kata ini menggambarkan kualitas atau selera tanpa acuan terukur.", "Standar gaya atau kualitas konkret yang dimaksud.", "Bisakah Anda beri contoh atau referensi yang menurut Anda “{t}”?"],
  },
  deadline: {
    en: ["Urgency wording does not give a date.", "The actual target date.", "By what date do you need this?"],
    id: ["Kata bernada mendesak tidak menunjukkan tanggal.", "Tanggal target yang sebenarnya.", "Kapan tanggal paling lambat Anda membutuhkannya?"],
  },
  budget: {
    en: ["Price wording does not give an amount.", "The actual budget range.", "What budget range do you have in mind?"],
    id: ["Kata soal harga tidak menunjukkan nominal.", "Kisaran anggaran yang sebenarnya.", "Berapa kisaran anggaran yang Anda siapkan?"],
  },
};

const overlaps = (a: Span, c: Span) => a.start < c.end && c.start < a.end;

/** Word-list backstop for terms the model neither flagged nor explicitly dismissed. */
export function ruleVagueTerms(source: string, lang: Lang, covered: Span[]): Omit<VagueTerm, "id">[] {
  const out: Omit<VagueTerm, "id">[] = [];
  const seen = new Set<string>();
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (const m of source.matchAll(rule.re)) {
      const span: Span = { quote: m[0], start: m.index, end: m.index + m[0].length };
      const key = m[0].toLowerCase();
      if (seen.has(key) || covered.some((c) => overlaps(c, span))) continue;
      seen.add(key);
      const [why, unresolved, question] = COPY[rule.fieldId][lang];
      out.push({ fieldId: rule.fieldId, evidence: span, why, unresolved, question: question.replace("{t}", m[0]), detectedBy: "rule" });
    }
  }
  return out;
}

export function containsVagueTerm(s: string): boolean {
  return RULES.some((r) => { r.re.lastIndex = 0; return r.re.test(s); });
}
