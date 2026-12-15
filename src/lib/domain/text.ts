/** Small, language-aware (EN/ID) text heuristics. Deliberately conservative: a hit can only downgrade. */

const NEGATORS = /(?<![\p{L}])(no|not|without|don't|doesn't|do not|does not|never|exclude|excluding|tanpa|tidak|tak|bukan|jangan|gak|ga|nggak|enggak|nggk)(?![\p{L}])/giu;
const NOT_NEGATION = /(no later than|not later than|no more than|not more than|no less than|not less than|not only|no problem|no worries|no rush|don't forget|do not forget|tidak lebih dari|tidak kurang dari|jangan lupa|tidak hanya)/giu;
const CONDITION = /(?<![\p{L}])(if|unless|provided that|only when|depending on|jika|kalau|apabila|bila|asalkan|tergantung)(?![\p{L}])/iu;
const HEDGE = /(?<![\p{L}])(maybe|might|perhaps|possibly|probably|or something|not sure|if possible|ideally|mungkin|sepertinya|kayaknya|kira-kira|kalau bisa|kalo bisa|belum pasti|belum tahu)(?![\p{L}])/iu;
const ALTERNATIVE = /(?<![\p{L}])(or|atau)(?![\p{L}])/iu;
const CLAUSE_BREAK = /[.!?](?=\s|$)|[;\n]|(?<![\p{L}])(but|however|tapi|tetapi|namun|melainkan)(?![\p{L}])/giu;

const norm = (s: string) => s.replace(/[’‘]/g, "'");

/** Sentence-like segment of `source` containing [start, end). */
export function sentenceAround(source: string, start: number, end: number): string {
  let from = 0;
  const before = source.slice(0, start);
  for (const m of before.matchAll(/[.!?](?=\s)|\n/g)) from = m.index + 1;
  const after = source.slice(end).search(/[.!?](?=\s|$)|\n/);
  return source.slice(from, after < 0 ? source.length : end + after);
}

function hasNegator(s: string): boolean {
  NEGATORS.lastIndex = 0;
  return NEGATORS.test(norm(s).replace(NOT_NEGATION, " "));
}
export const statementHasNegation = hasNegator;

/** True when the quoted span is inside the scope of a negator ("no payment gateway or login"). */
export function spanIsNegated(source: string, start: number, end: number): boolean {
  let from = 0;
  CLAUSE_BREAK.lastIndex = 0;
  for (const m of source.slice(0, start).matchAll(CLAUSE_BREAK)) from = m.index + m[0].length;
  const lead = norm(source.slice(from, start)).replace(NOT_NEGATION, " ");
  const quote = norm(source.slice(start, end)).replace(NOT_NEGATION, " ");
  if (hasNegator(quote)) return true;
  const hits = [...lead.matchAll(NEGATORS)];
  if (!hits.length) return false;
  const last = hits[hits.length - 1];
  const between = lead.slice(last.index + last[0].length);
  if (between.length > 60) return false;
  // "No login, just pages and a form": the words after the comma start a new, positive clause.
  const afterComma = between.includes(",") ? between.slice(between.lastIndexOf(",") + 1) + quote : "";
  if (/^\s*(just|only|but|please|we|i|hanya|cuma|cukup|saja|saya|kami|tolong)(?![\p{L}])/iu.test(afterComma)) return false;
  // A comma ends the negation unless it is part of a list ("no login, cart, or payments").
  if (between.includes(",")) return /(?<![\p{L}])(or|nor|and|atau|maupun|dan)(?![\p{L}])/iu.test(between + quote);
  return true;
}

export const hasCondition = (s: string) => CONDITION.test(norm(s));
export const hasHedge = (s: string) => HEDGE.test(norm(s));
export const hasAlternative = (s: string) => ALTERNATIVE.test(s);

const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20,
  dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
  sebelas: 11, "dua belas": 12, "lima belas": 15, "dua puluh": 20,
};

export function numbersIn(s: string): Set<number> {
  const out = new Set<number>();
  const lower = s.toLowerCase();
  for (const m of lower.matchAll(/\d+(?:[.,]\d{3})*/g)) out.add(Number(m[0].replace(/[.,]/g, "")));
  for (const [word, n] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, "u").test(lower)) out.add(n);
  }
  return out;
}

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, januari: 1, february: 2, feb: 2, februari: 2, march: 3, mar: 3, maret: 3,
  april: 4, apr: 4, may: 5, mei: 5, june: 6, jun: 6, juni: 6, july: 7, jul: 7, juli: 7,
  august: 8, aug: 8, agustus: 8, september: 9, sep: 9, october: 10, oct: 10, oktober: 10,
  november: 11, nov: 11, december: 12, dec: 12, desember: 12,
};

export interface DateMention {
  /** Normalised as "m-d" for month-name / ISO dates, or the raw numeric form otherwise. */
  value: string;
  start: number;
  end: number;
}

/** Calendar dates with their offsets, in both "10 Jan" and "Jan 10" forms plus ISO. */
export function dateMentionsIn(s: string): DateMention[] {
  const out: DateMention[] = [];
  const names = Object.keys(MONTHS).join("|");
  const lower = s.toLowerCase();
  const seen = new Set<string>();
  const push = (value: string, start: number, end: number) => {
    const key = `${start}:${end}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ value, start, end });
  };
  for (const m of lower.matchAll(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(${names})(?![\\p{L}])`, "gu")))
    push(`${MONTHS[m[2]]}-${Number(m[1])}`, m.index, m.index + m[0].length);
  for (const m of lower.matchAll(new RegExp(`(?<![\\p{L}])(${names})\\s+(\\d{1,2})(?!\\d)`, "gu")))
    push(`${MONTHS[m[1]]}-${Number(m[2])}`, m.index, m.index + m[0].length);
  for (const m of s.matchAll(/\d{4}-(\d{2})-(\d{2})/g))
    push(`${Number(m[1])}-${Number(m[2])}`, m.index, m.index + m[0].length);
  return out.sort((a, b) => a.start - b.start);
}

/** Calendar dates written with a month name or ISO form, normalised to "m-d". */
export function datesIn(s: string): string[] {
  return dateMentionsIn(s).map((d) => d.value);
}

export type DateRole = "start" | "end" | "unknown";

const START_MARKER = /(?<![\p{L}])(start(?:s|ed|ing)?|begin(?:s|ning)?|from|mulai|dimulai|sejak)(?![\p{L}])/giu;
const END_MARKER = /(?<![\p{L}])(finish(?:es|ed|ing)?|end(?:s|ing)?|until|till|by|due|selesai|berakhir|sampai|hingga)(?![\p{L}])|(?<![\p{L}])paling\s+lambat(?![\p{L}])/giu;

function lastMarker(text: string, re: RegExp): number {
  let last = -1;
  re.lastIndex = 0;
  for (const m of text.matchAll(re)) last = m.index + m[0].length;
  return last;
}

/**
 * Start vs end role of a date phrase. "start Jan 10" / "mulai 10 Jan" is a start date,
 * "finish Feb 20" / "selesai 20 Feb" is an end date. Takes the marker closest before the date.
 */
export function dateRoleNear(source: string, start: number, end: number): DateRole {
  if (dateMentionsIn(source.slice(start, end)).length === 0) return "unknown";
  // Look back to the start of the current sentence/line and a little after the date.
  const before = source.slice(0, start);
  let from = 0;
  for (const m of before.matchAll(/[.!?\n]/g)) from = m.index + 1;
  const windowStart = Math.max(from, start - 48);
  const lead = source.slice(windowStart, start);
  const trail = source.slice(end, Math.min(source.length, end + 12)).split(/[.!?\n]/)[0];
  const context = lead + source.slice(start, end) + trail;
  const dateOffset = lead.length;
  const startPos = lastMarker(context.slice(0, dateOffset), START_MARKER);
  const endPos = lastMarker(context.slice(0, dateOffset), END_MARKER);
  if (startPos < 0 && endPos < 0) {
    // Marker directly after the date ("Jan 10 start", "10 Jan mulai") is uncommon; check trail.
    const trailStart = lastMarker(trail, START_MARKER);
    const trailEnd = lastMarker(trail, END_MARKER);
    if (trailStart >= 0 && trailStart >= trailEnd) return "start";
    if (trailEnd >= 0) return "end";
    return "unknown";
  }
  if (startPos >= 0 && startPos >= endPos) return "start";
  return endPos >= 0 ? "end" : "unknown";
}

/** Role from a standalone quote/phrase (used when offsets are unavailable). */
export function dateRoleIn(s: string): DateRole {
  const mentions = dateMentionsIn(s);
  if (mentions.length !== 1) return "unknown";
  const mention = mentions[0];
  const around = s.slice(0, mention.start);
  const startPos = lastMarker(around, START_MARKER);
  const endPos = lastMarker(around, END_MARKER);
  if (startPos < 0 && endPos < 0) return "unknown";
  return startPos >= endPos ? "start" : "end";
}

/** Features a model is prone to invent. A statement naming one must be backed by the source sentence. */
const CONCEPTS: RegExp[] = [
  /log[\s-]?in|sign[\s-]?(in|up)|masuk akun|daftar akun|autentikasi|authenticat|regist(er|ration|rasi)|\baccounts?\b|\bakun\b/i,
  /payment|checkout|pembayaran|\bbayar|midtrans|xendit|stripe|paypal/i,
  /dashboard|dasbor|admin/i,
  /\bcms\b|content management|manajemen konten/i,
  /\bchat|obrolan/i,
  /\bcart\b|keranjang|e-?commerce|online (store|shop)|toko (online|daring)/i,
  /dark mode|mode gelap/i,
  /notification|notifikasi/i,
  /\bblog\b/i,
  /\bseo\b/i,
  /multi-?lingual|bilingual|dua bahasa|multi ?bahasa/i,
  /whats ?app/i,
  /mobile app|android|\bios\b|aplikasi (mobile|seluler|ponsel)/i,
  /analytics|analitik/i,
];

export function inventedConcept(statement: string, sourceContext: string): boolean {
  return CONCEPTS.some((c) => c.test(statement) && !c.test(sourceContext));
}

export const INTEGRATION_TERMS = /integrat|integrasi|\bapi\b|payment gateway|midtrans|xendit|stripe|paypal|whats ?app|google (maps|calendar|sheets)|\berp\b|\bcrm\b|third[- ]party|pihak ketiga/gi;
